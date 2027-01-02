/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2017-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 *
 */

import { TS } from '-/tagspaces.namespace';
import { cleanTrailingDirSeparator } from '@tagspaces/tagspaces-common/paths';

/** A folder in the folder tree of a location */
export interface SubFolder extends TS.FileSystemEntry {
  /** undefined: not loaded yet, empty: the folder has no subfolders */
  children?: SubFolder[];
}

/**
 * Which subfolders a folder has: `hidden` if all of them have a dot in front of
 * the name, `unknown` if the folder could not be checked
 */
export type SubFolderInfo = 'visible' | 'hidden' | 'none' | 'unknown';

/** By the id of the folder, the ones not in it are not checked yet */
export type SubFolderInfos = Record<string, SubFolderInfo>;

/** The paths of S3 folders end with a slash, but not everywhere */
export function getFolderId(path: string | undefined): string {
  return path ? cleanTrailingDirSeparator(path) : '';
}

/** A folder whose subfolders are not loaded can have some */
export function canExpand(folder: SubFolder): boolean {
  return folder.children === undefined || folder.children.length > 0;
}

export function findFolder(
  folders: SubFolder[] | undefined,
  id: string,
): SubFolder | undefined {
  for (let i = 0; i < (folders?.length ?? 0); i += 1) {
    const folder = folders[i];
    const found =
      getFolderId(folder.path) === id
        ? folder
        : findFolder(folder.children, id);
    if (found) {
      return found;
    }
  }
  return undefined;
}

function isHidden(folder: SubFolder): boolean {
  return folder.name.split('/').pop().startsWith('.');
}

export function getSubFolderInfo(children: SubFolder[]): SubFolderInfo {
  if (children.length === 0) {
    return 'none';
  }
  return children.every(isHidden) ? 'hidden' : 'visible';
}

/**
 * Hides folders with a dot in front of the name on all levels. If there is
 * nothing to show below a folder, `infos` tell whether it can be expanded: its
 * subfolders may not be loaded yet, or there are new ones.
 */
export function getVisibleFolders(
  folders: SubFolder[],
  showHiddenEntries: boolean,
  infos: SubFolderInfos = {},
): SubFolder[] {
  const getChildren = (folder: SubFolder): SubFolder[] | undefined => {
    const children =
      folder.children &&
      getVisibleFolders(folder.children, showHiddenEntries, infos);
    const info = infos[getFolderId(folder.path)];
    if (children?.length > 0 || info === undefined) {
      return children;
    }
    const hasNothingToShow =
      info === 'none' || (info === 'hidden' && !showHiddenEntries);
    return hasNothingToShow ? [] : undefined;
  };
  return folders
    .filter((folder) => showHiddenEntries || !isHidden(folder))
    .map((folder) => ({ ...folder, children: getChildren(folder) }));
}

/** Adds what is already loaded below the folders to newly listed ones */
export function keepLoaded(
  folders: SubFolder[],
  loaded: SubFolder[] | undefined,
): SubFolder[] {
  return folders.map((folder) => ({
    ...folder,
    children:
      folder.children ??
      loaded?.find((old) => getFolderId(old.path) === getFolderId(folder.path))
        ?.children,
  }));
}

/**
 * Sets the subfolders of a folder in the tree. What is already loaded below
 * them is kept, so a folder can be loaded again while its subfolders are
 * expanded. Returns the same array if the folder is not in the tree.
 */
export function setSubFolders(
  folders: SubFolder[],
  id: string,
  children: SubFolder[],
): SubFolder[] {
  let changed = false;
  const updated = folders.map((folder) => {
    if (getFolderId(folder.path) === id) {
      changed = true;
      return {
        ...folder,
        children: keepLoaded(children, folder.children),
      };
    }
    if (!folder.children) {
      return folder;
    }
    const subFolders = setSubFolders(folder.children, id, children);
    if (subFolders === folder.children) {
      return folder;
    }
    changed = true;
    return { ...folder, children: subFolders };
  });
  return changed ? updated : folders;
}

/** Is the entry directly in the folder, for paths of all platforms and S3 */
export function isDirectlyIn(entryPath: string, folderPath: string): boolean {
  const normalize = (path: string) =>
    path.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '');
  const entry = normalize(entryPath);
  const separator = entry.lastIndexOf('/');
  return entry.slice(0, Math.max(separator, 0)) === normalize(folderPath);
}
