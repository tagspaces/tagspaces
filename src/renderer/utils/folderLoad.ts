/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */
import { TS } from '-/tagspaces.namespace';
import type { CommonLocation } from '-/utils/CommonLocation';

export type FolderLoad = {
  exists: boolean;
  entries: TS.FileSystemEntry[];
  /** content of tsm.json; undefined if there is none or it cannot be read */
  meta?: TS.FileSystemEntryMeta;
  /** content of the .ts folder; undefined if it cannot be listed. Never rejects */
  metaListing: Promise<any[] | undefined>;
};

/**
 * Reads a metadata file from S3. The file can be older than the encryption of
 * the location, so it is also tried without the key.
 * @returns undefined if there is no such file; rejects if it cannot be read
 */
export async function loadS3MetaFile(
  ioAPI: { loadMetaFilePromise: (param: any) => Promise<string | undefined> },
  param: { path: string; bucketName: string; location: any },
  encryptionKey?: string,
): Promise<string | undefined> {
  if (encryptionKey) {
    try {
      return await ioAPI.loadMetaFilePromise({ ...param, encryptionKey });
    } catch (e) {
      console.debug('Not readable with the encryption key: ' + param.path);
    }
  }
  return ioAPI.loadMetaFilePromise(param);
}

/**
 * Loads all that is needed to show a folder. The requests are sent together,
 * because each one is a round trip on S3. Does not wait for `metaListing`,
 * which is only needed for thumbnails and the metadata of the files.
 * Rejects only if the folder itself cannot be listed.
 */
export async function loadFolder(
  location: CommonLocation,
  dirPath: string,
  resultsLimit: { maxLoops?: number; IsTruncated?: boolean } = {},
  loadMeta = true,
): Promise<FolderLoad> {
  const listing = location.listDirectoryPromise(
    dirPath,
    [],
    location.ignorePatternPaths ?? [],
    resultsLimit,
  );
  const folderMeta = loadMeta
    ? location.loadDirMetaFile(dirPath).catch((e) => {
        // unknown metadata must not prevent showing the files
        console.warn('Error loading folder metadata: ' + dirPath, e);
        return undefined;
      })
    : Promise.resolve(undefined);
  const metaListing = loadMeta
    ? location.listMetaDirectoryPromise(dirPath).catch((e) => {
        console.warn('Error listing metadata folder: ' + dirPath, e);
        return undefined;
      })
    : Promise.resolve([]);

  const [entries, meta] = await Promise.all([listing, folderMeta]);
  if (!entries) {
    throw new Error('no result');
  }
  // a missing folder and an empty one are both listed as empty
  const exists = entries.length > 0 || (await location.checkDirExist(dirPath));
  return { exists: !!exists, entries, meta, metaListing };
}
