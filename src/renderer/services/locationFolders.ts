/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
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

/** The folders of a location into which files can be organized */

import type { OrganizeFolder } from '-/services/aiOrganize';
import type { TS } from '-/tagspaces.namespace';
import type { CommonLocation } from '-/utils/CommonLocation';
import { runConcurrent } from '-/utils/runConcurrent';

// Limits of the listing, used without an index
const MAX_DEPTH = 5;
const MAX_FOLDERS = 1000;
const CONCURRENCY = 4;

/** With '/' and without separators at the ends, to compare paths */
export const toComparablePath = (path: string): string =>
  path.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '');

const isHidden = (name: string): boolean => name.startsWith('.');

function toFolder(
  path: string,
  relPath: string,
  description?: string,
): OrganizeFolder {
  return { path, relPath, ...(description && { description }) };
}

function foldersFromIndex(
  rootPath: string,
  index: TS.FileSystemEntry[],
): OrganizeFolder[] {
  const root = toComparablePath(rootPath);
  const prefix = root && root + '/';
  const folders: OrganizeFolder[] = [];
  for (const entry of index) {
    const path = toComparablePath(entry.path);
    if (!entry.isFile && path.startsWith(prefix)) {
      const relPath = path.slice(prefix.length);
      if (relPath && !relPath.split('/').some(isHidden)) {
        folders.push(toFolder(entry.path, relPath, entry.meta?.description));
      }
    }
  }
  return folders;
}

/** Breadth first, a folder which cannot be read has no subfolders */
async function listFolders(
  location: CommonLocation,
  rootPath: string,
): Promise<OrganizeFolder[]> {
  const folders: OrganizeFolder[] = [];
  let parents = [toFolder(rootPath, '')];
  let found = 0;
  const listSubfolders = async (
    parent: OrganizeFolder,
  ): Promise<OrganizeFolder[]> => {
    // one more than needed, as the excluded folder may be among them
    if (found > MAX_FOLDERS) return [];
    const entries = await location.listDirectoryPromise(
      parent.path,
      [],
      location.ignorePatternPaths,
    );
    const subfolders = entries
      .filter((entry) => !entry.isFile && !isHidden(entry.name))
      .map((entry) =>
        toFolder(
          entry.path,
          parent.relPath ? parent.relPath + '/' + entry.name : entry.name,
        ),
      );
    found += subfolders.length;
    return subfolders;
  };
  for (let depth = 1; depth <= MAX_DEPTH && parents.length > 0; depth++) {
    const listings = await runConcurrent(parents, listSubfolders, CONCURRENCY);
    parents = listings.flatMap((listing, i) => {
      if (listing.status === 'fulfilled') return listing.value;
      console.warn('Cannot list ' + parents[i].path, listing.reason);
      return [];
    });
    folders.push(...parents);
  }
  return folders;
}

async function addDescriptions(
  location: CommonLocation,
  folders: OrganizeFolder[],
): Promise<void> {
  await runConcurrent(
    folders,
    async (folder) => {
      const meta = await location.loadDirMetaDataPromise(folder.path);
      if (meta.description) folder.description = meta.description;
    },
    CONCURRENCY,
  );
}

/**
 * The root and the folders of a location without `excludePath`, but with its
 * subfolders. They come from `index` if there is one, else they are listed.
 * `rootPath` is the resolved path of the location (getLocationPath), as
 * `location.path` can be relative.
 */
export async function loadFolders(
  location: CommonLocation,
  rootPath: string,
  index: TS.FileSystemEntry[] | undefined,
  excludePath: string,
): Promise<OrganizeFolder[]> {
  const fromIndex = index?.length > 0;
  const excluded = toComparablePath(excludePath);
  const folders = [
    toFolder(rootPath, ''),
    ...(fromIndex
      ? foldersFromIndex(rootPath, index)
      : await listFolders(location, rootPath)),
  ].filter((folder) => toComparablePath(folder.path) !== excluded);
  if (fromIndex) return folders;
  const result = folders.slice(0, MAX_FOLDERS);
  // only of the first level, to not read a file for every folder
  await addDescriptions(
    location,
    result.filter((f) => f.relPath && !f.relPath.includes('/')),
  );
  return result;
}
