/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

/** Lists and reads files and folders of an S3 location for downloading */
import AppConfig from '-/AppConfig';
import { TS } from '-/tagspaces.namespace';
import type { CommonLocation } from '-/utils/CommonLocation';
import {
  FolderEntry,
  FolderListing,
  FolderUploadOptions,
  isRevisionsFolder,
  isSidecarOf,
  listFolder,
} from '-/utils/folderListing';
import { joinObjectKey } from '-/utils/folderUpload';

/** A folder on the device of the user, however the platform gives access to it */
export type DownloadFolder = {
  /** shown to the user, in a browser it is only the name */
  path: string;
  /** Rejects if there is something else with this name */
  fileExists: (relPath: string) => Promise<boolean>;
  /** Never overwrites: resolves with false if the file already exists */
  saveFile: (relPath: string, content: Uint8Array) => Promise<boolean>;
  createFolder: (relPath: string) => Promise<unknown>;
};

const WINDOWS_DEVICES = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

/**
 * S3 allows everything in the names. Windows would not reject the ones checked
 * here, but save to another file.
 */
export function isSafeFileName(
  name: string,
  isWindows: boolean = AppConfig.isWin,
): boolean {
  if (!name || name === '.' || name === '..' || /[/\0]/.test(name)) {
    return false;
  }
  return (
    !isWindows ||
    !(/[\\:*?"<>|]|[. ]$/.test(name) || WINDOWS_DEVICES.test(name))
  );
}

/**
 * `getFileContentPromise` does not reject on S3, it resolves with an empty text
 * or undefined. Saving that would leave an empty file instead of the content.
 */
export async function readCloudFile(
  location: Pick<CommonLocation, 'encryptionKey' | 'getFileContentPromise'>,
  key: string,
): Promise<Uint8Array> {
  let content = await location.getFileContentPromise(key, 'arraybuffer');
  if (!(content instanceof Uint8Array) && location.encryptionKey) {
    // it can be stored before the encryption was turned on
    content = await location.getFileContentPromise(key, 'arraybuffer', false);
  }
  if (!(content instanceof Uint8Array)) {
    throw new Error('Reading ' + key + ' failed');
  }
  return content;
}

const getParentKey = (key: string) =>
  key.includes('/') ? key.slice(0, key.lastIndexOf('/')) : '';

/** The same name for file systems ignoring the case */
const normalizeName = (name: string) => name.normalize('NFC').toLowerCase();

/** Lists entries that are in the same folder */
async function listSiblings(
  location: CommonLocation,
  /** the keys by the name of the entry in the target */
  entries: Map<string, { key: string; isFile: boolean; size?: number }>,
  parentKey: string,
  options: FolderUploadOptions,
): Promise<FolderListing> {
  const sizes = new Map<string, number>();
  const unusable: string[] = [];
  const fileNames = [...entries]
    .filter(([, entry]) => entry.isFile)
    .map(([name]) => name);

  function toPath(relPath: string): string {
    const [name, ...rest] = relPath.split('/');
    const entry = entries.get(name);
    return joinObjectKey(entry ? entry.key : parentKey + '/' + name, ...rest);
  }

  async function listKeys(relPath: string): Promise<FolderEntry[]> {
    const dirKey = toPath(relPath);
    const prefix = dirKey ? dirKey + '/' : '';
    const limit: { maxLoops: number; IsTruncated?: boolean } = {
      maxLoops: Number.MAX_SAFE_INTEGER,
    };
    const children: TS.FileSystemEntry[] = await location.listDirectoryPromise(
      dirKey,
      [],
      [],
      limit,
    );
    if (limit.IsTruncated) {
      throw new Error('The list of ' + dirKey + ' is not complete');
    }
    const result: FolderEntry[] = [];
    children.forEach((child) => {
      const name = child.path.slice(
        prefix.length,
        child.isFile ? undefined : -1,
      );
      if (!child.path.startsWith(prefix) || !isSafeFileName(name)) {
        unusable.push(child.path);
        return;
      }
      sizes.set(relPath + '/' + name, child.size);
      result.push({ name, isDirectory: !child.isFile });
    });
    return result;
  }

  const listing = await listFolder(
    '',
    {
      toPath,
      list: async (relPath) => {
        if (relPath) {
          const children = await listKeys(relPath);
          // the folder of the files has metadata of others too
          return relPath === AppConfig.metaFolder && !entries.has(relPath)
            ? children.filter(
                (child) =>
                  isRevisionsFolder(child) ||
                  fileNames.some((name) => isSidecarOf(child.name, name)),
              )
            : children;
        }
        const selected = [...entries].map(([name, { isFile }]) => ({
          name,
          isDirectory: !isFile,
        }));
        return fileNames.length > 0 &&
          options.includeMeta &&
          !entries.has(AppConfig.metaFolder)
          ? [...selected, { name: AppConfig.metaFolder, isDirectory: true }]
          : selected;
      },
      getSize: async (relPath) =>
        sizes.get(relPath) ?? entries.get(relPath)?.size ?? 0,
      readText: async (relPath) =>
        new TextDecoder().decode(
          await readCloudFile(location, toPath(relPath)),
        ),
    },
    options,
  );
  listing.unreadable.push(...unusable);
  return listing;
}

/**
 * Lists all files to download for the given files and folders. Every entry is
 * placed directly in the target. A file brings its sidecar files with it.
 */
export async function listCloudEntries(
  location: CommonLocation,
  entries: TS.FileSystemEntry[],
  options: FolderUploadOptions,
): Promise<FolderListing> {
  const result: FolderListing = {
    name: '',
    files: [],
    emptyDirs: [],
    unreadable: [],
  };
  const usedNames = new Set<string>();
  const groups = new Map<string, Parameters<typeof listSiblings>[1]>();
  entries.forEach(({ path, isFile, size }) => {
    const key = joinObjectKey(path);
    const name = key
      ? key.slice(key.lastIndexOf('/') + 1)
      : (location.name || 'S3').replace(/[/\\:*?"<>|\0]/g, '_');
    // found by a search in different folders
    if (!isSafeFileName(name) || usedNames.has(normalizeName(name))) {
      result.unreadable.push(path);
      return;
    }
    usedNames.add(normalizeName(name));
    const parentKey = getParentKey(key);
    if (!groups.has(parentKey)) {
      groups.set(parentKey, new Map());
    }
    groups.get(parentKey).set(name, { key, isFile, size });
  });
  for (const [parentKey, group] of groups) {
    const listing = await listSiblings(location, group, parentKey, options);
    result.files.push(...listing.files);
    result.emptyDirs.push(...listing.emptyDirs);
    result.unreadable.push(...listing.unreadable);
  }
  return result;
}
