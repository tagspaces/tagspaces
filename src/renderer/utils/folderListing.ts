/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

/**
 * Decides which files of a folder are uploaded or downloaded. Used by the main process of the
 * desktop app and by the web version, so it can not import anything depending
 * on Node.js or on the renderer. How a folder is read is up to `FolderReader`.
 */
import AppConfig from '@tagspaces/tagspaces-common/AppConfig';

export type FolderListing = {
  /** name of the listed folder */
  name: string;
  /**
   * `relPath` is relative to the folder and always uses forward slashes,
   * `path` is what the source of the folder needs for reading the file
   */
  files: { path: string; relPath: string; size: number }[];
  /** relative paths of folders with nothing to transfer in them */
  emptyDirs: string[];
  /** paths that could not be read, never leave them out silently */
  unreadable: string[];
};

export type FolderUploadOptions = {
  /** the .ts folders, without the leftovers of deleted files */
  includeMeta: boolean;
  /** the AI chats, they are in .ts/ai but do not depend on `includeMeta` */
  includeAiChat: boolean;
};

export type FolderEntry = { name: string; isDirectory: boolean };

/**
 * Reads the listed folder. The paths are relative to it and use forward
 * slashes, the one of the folder itself is empty. Everything has to reject if
 * it can not be read: an empty result would hide that files are missing.
 */
export type FolderReader = {
  list: (relPath: string) => Promise<FolderEntry[]>;
  /** rejects if it is not a regular file */
  getSize: (relPath: string) => Promise<number>;
  readText: (relPath: string) => Promise<string>;
  /** the path used in the listing */
  toPath: (relPath: string) => string;
};

/** Rebuilt by TagSpaces from the content of the location they are in */
const INDEX_FILES = [AppConfig.folderIndexFile, AppConfig.folderFullTextFile];

/** `AppConfig.aiFolder` is only set in the renderer */
const AI_CHAT_FOLDER = 'ai';

/** Files in .ts named after the file they belong to, e.g. `a.pdf.json` */
const SIDECAR_EXTENSIONS = [
  AppConfig.metaFileExt,
  AppConfig.thumbFileExt,
  AppConfig.contentFileExt,
];

/** The folders with revisions are named after the id in the metadata */
const ID_PATTERN = /^[0-9a-f]{8}(-?[0-9a-f]{4}){3}-?[0-9a-f]{12}$/i;

const isMacJunk = (name: string) =>
  name === '.DS_Store' || name.startsWith('._');

/** The same file can be written differently in the name of its metadata */
const normalizeName = (name: string) => name.normalize('NFC').toLowerCase();

function decodeName(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/** With the dot, empty for names like `.env` */
function getExtension(name: string): string {
  const index = name.lastIndexOf('.');
  return index > 0 ? name.slice(index) : '';
}

/** @param name - of a file in the .ts folder next to the file */
export function isSidecarOf(name: string, fileName: string): boolean {
  return SIDECAR_EXTENSIONS.some(
    (ext) =>
      normalizeName(name) === normalizeName(fileName + ext) ||
      normalizeName(decodeName(name)) === normalizeName(fileName + ext),
  );
}

/** The earlier versions of a file, in the .ts folder next to it */
export function isRevisionsFolder(entry: FolderEntry): boolean {
  return entry.isDirectory && ID_PATTERN.test(entry.name);
}

/** @returns the name of the file described by a file in .ts, if it has one */
function getSidecarOwner(name: string): string | undefined {
  const ext = getExtension(name);
  const owner = name.slice(0, name.length - ext.length);
  // without an extension it can be anything, e.g. tsm.json of the folder itself
  return SIDECAR_EXTENSIONS.includes(ext.toLowerCase()) && getExtension(owner)
    ? owner
    : undefined;
}

/**
 * Finds the entries of a .ts folder left over from files that are deleted,
 * renamed or moved without TagSpaces. Whatever is not surely a leftover is not
 * in the result.
 * @param ownerNames - names in the folder containing the .ts folder
 */
async function findLeftovers(
  reader: FolderReader,
  metaDir: string,
  entries: FolderEntry[],
  ownerNames: string[],
): Promise<Set<string>> {
  const owners = new Set(ownerNames.map(normalizeName));
  const leftovers = new Set<string>();
  for (const { name } of entries) {
    const owner = getSidecarOwner(name);
    if (
      owner &&
      !owners.has(normalizeName(owner)) &&
      !owners.has(normalizeName(decodeName(owner)))
    ) {
      leftovers.add(name);
    }
  }

  const revisions = entries.filter(isRevisionsFolder);
  if (revisions.length > 0) {
    const usedIds = new Set<string>();
    for (const { name } of entries) {
      if (
        !name.endsWith(AppConfig.metaFileExt) ||
        INDEX_FILES.includes(name) ||
        leftovers.has(name)
      ) {
        continue;
      }
      try {
        const content = await reader.readText(metaDir + '/' + name);
        usedIds.add(JSON.parse(content.replace(/^\uFEFF/, ''))?.id);
      } catch (e) {
        // one of the revisions can belong to it
        console.warn('Reading the id in ' + name + ' failed', e);
        return leftovers;
      }
    }
    revisions
      .filter((entry) => !usedIds.has(entry.name))
      .forEach((entry) => leftovers.add(entry.name));
  }
  return leftovers;
}

/** Lists all files to transfer in a folder and its subfolders */
export async function listFolder(
  name: string,
  reader: FolderReader,
  { includeMeta, includeAiChat }: FolderUploadOptions,
): Promise<FolderListing> {
  const listing: FolderListing = {
    name,
    files: [],
    emptyDirs: [],
    unreadable: [],
  };

  /**
   * Resolves with false if there is nothing to transfer in the folder
   * @param parentNames - names in the folder containing this one
   */
  async function walk(
    dir: string,
    dirName: string,
    parentNames?: string[],
  ): Promise<boolean> {
    let entries: FolderEntry[];
    try {
      entries = await reader.list(dir);
    } catch (e) {
      console.error('Listing ' + reader.toPath(dir) + ' failed', e);
      listing.unreadable.push(reader.toPath(dir));
      return true;
    }
    const names = entries.map((entry) => entry.name);
    const inMetaFolder = dirName === AppConfig.metaFolder;
    const leftovers =
      inMetaFolder && includeMeta && parentNames
        ? await findLeftovers(reader, dir, entries, parentNames)
        : new Set<string>();
    const isIncludedMeta = (entry: FolderEntry) =>
      entry.isDirectory && entry.name === AI_CHAT_FOLDER
        ? includeAiChat
        : includeMeta &&
          !INDEX_FILES.includes(entry.name) &&
          !leftovers.has(entry.name);
    let hasContent = false;
    for (const entry of entries) {
      if (isMacJunk(entry.name) || (inMetaFolder && !isIncludedMeta(entry))) {
        continue;
      }
      const relPath = dir ? dir + '/' + entry.name : entry.name;
      if (entry.isDirectory) {
        if (await walk(relPath, entry.name, names)) {
          hasContent = true;
        } else if (!relPath.split('/').includes(AppConfig.metaFolder)) {
          // empty metadata folders are not needed
          listing.emptyDirs.push(relPath);
          hasContent = true;
        }
        continue;
      }
      hasContent = true;
      const path = reader.toPath(relPath);
      try {
        const size = await reader.getSize(relPath);
        listing.files.push({ path, relPath, size });
      } catch (e) {
        console.error('Reading ' + path + ' failed', e);
        listing.unreadable.push(path);
      }
    }
    return hasContent;
  }

  if (!(await walk('', name))) {
    listing.emptyDirs.push('');
  }
  return listing;
}
