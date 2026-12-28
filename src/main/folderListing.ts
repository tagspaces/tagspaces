/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

/**
 * Lists a local folder for uploading. Kept out of `mainEvents.ts` (which
 * imports electron) so it can be unit-tested in plain Node.
 */
import AppConfig from '@tagspaces/tagspaces-common/AppConfig';
import fs from 'fs';
import path from 'path';

export type FolderListing = {
  /** name of the listed folder */
  name: string;
  /** `relPath` is relative to the folder and always uses forward slashes */
  files: { path: string; relPath: string; size: number }[];
  /** relative paths of folders with nothing to upload in them */
  emptyDirs: string[];
  /** local paths that could not be read, never leave them out silently */
  unreadable: string[];
};

export type FolderUploadOptions = {
  /** the .ts folders, without the leftovers of deleted files */
  includeMeta: boolean;
  /** the AI chats, they are in .ts/ai but do not depend on `includeMeta` */
  includeAiChat: boolean;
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

/** @returns the name of the file described by a file in .ts, if it has one */
function getSidecarOwner(name: string): string | undefined {
  const ext = path.extname(name);
  const owner = path.basename(name, ext);
  // without an extension it can be anything, e.g. tsm.json of the folder itself
  return SIDECAR_EXTENSIONS.includes(ext.toLowerCase()) && path.extname(owner)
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
  metaDir: string,
  entries: fs.Dirent[],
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

  const revisions = entries.filter(
    (entry) => entry.isDirectory() && ID_PATTERN.test(entry.name),
  );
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
        const content = await fs.promises.readFile(
          path.join(metaDir, name),
          'utf8',
        );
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

/**
 * Lists all files in a folder and its subfolders. `listDirectoryPromise` is not
 * usable for this: it resolves with an empty list for a folder that can not be
 * read, and the user would believe that everything was uploaded.
 *
 * Links to files are followed, those to folders are reported as unreadable:
 * they can lead out of the folder or build a loop.
 */
export async function listFolderForUpload(
  folderPath: string,
  { includeMeta, includeAiChat }: FolderUploadOptions,
): Promise<FolderListing> {
  const root = path.resolve(folderPath);
  const listing: FolderListing = {
    name: path.basename(root),
    files: [],
    emptyDirs: [],
    unreadable: [],
  };

  /**
   * Resolves with false if there is nothing to upload in the folder
   * @param parentNames - names in the folder containing this one
   */
  async function walk(
    dir: string,
    relDir: string,
    parentNames?: string[],
  ): Promise<boolean> {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch (e) {
      console.error('Listing ' + dir + ' for upload failed', e);
      listing.unreadable.push(dir);
      return true;
    }
    const inMetaFolder = path.basename(dir) === AppConfig.metaFolder;
    const leftovers =
      inMetaFolder && includeMeta && parentNames
        ? await findLeftovers(dir, entries, parentNames)
        : new Set<string>();
    const isIncludedMeta = (entry: fs.Dirent) =>
      entry.isDirectory() && entry.name === AI_CHAT_FOLDER
        ? includeAiChat
        : includeMeta &&
          !INDEX_FILES.includes(entry.name) &&
          !leftovers.has(entry.name);
    let hasContent = false;
    for (const entry of entries) {
      const { name } = entry;
      if (isMacJunk(name) || (inMetaFolder && !isIncludedMeta(entry))) {
        continue;
      }
      const entryPath = path.join(dir, name);
      const relPath = relDir ? relDir + '/' + name : name;
      if (entry.isDirectory()) {
        const names = entries.map((e) => e.name);
        if (await walk(entryPath, relPath, names)) {
          hasContent = true;
        } else if (!relPath.split('/').includes(AppConfig.metaFolder)) {
          // empty metadata folders are not needed
          listing.emptyDirs.push(relPath);
          hasContent = true;
        }
        continue;
      }
      hasContent = true;
      try {
        const stats = await fs.promises.stat(entryPath);
        if (!stats.isFile()) {
          throw new Error('not a regular file');
        }
        listing.files.push({ path: entryPath, relPath, size: stats.size });
      } catch (e) {
        console.error('Reading ' + entryPath + ' for upload failed', e);
        listing.unreadable.push(entryPath);
      }
    }
    return hasContent;
  }

  if (!(await walk(root, ''))) {
    listing.emptyDirs.push('');
  }
  return listing;
}
