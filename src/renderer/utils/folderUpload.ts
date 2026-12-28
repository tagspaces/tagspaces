/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

import AppConfig from '-/AppConfig';
import type { CommonLocation } from '-/utils/CommonLocation';
import { FolderListing, FolderUploadOptions } from '-/utils/folderListing';

/** A folder on the device of the user, however the platform gives access to it */
export type UploadFolder = {
  /** shown to the user, in a browser it is only the name */
  path: string;
  list: (options: FolderUploadOptions) => Promise<FolderListing>;
  /** @param path - from the listing */
  readFile: (path: string) => Promise<Uint8Array>;
};

/** Joins the parts to an S3 key, empty parts are left out */
export function joinObjectKey(...parts: string[]): string {
  return parts
    .map((part) => (part || '').replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
}

/** True for sidecar files, thumbnails and everything else in a .ts folder */
export function isInMetaFolder(path: string): boolean {
  return path.split(/[\\/]/).includes(AppConfig.metaFolder);
}

/**
 * Tells from the result of `getPropertiesPromise` if there is a file on S3.
 * It searches by prefix if there is no such object: for `report.pdf` it finds
 * `report.pdf.sig` and reports a folder. That is not a conflict, the file must
 * not be skipped. `true` stands for a file encrypted with another key.
 */
export function isExistingFile(props: any): boolean {
  return props === true || !!props?.isFile;
}

/**
 * Creates a function telling if there is already a file, or a folder for a key
 * with a trailing slash, on S3. It rejects if S3 does not tell: the file must
 * not be uploaded then, it could overwrite another one.
 *
 * `getPropertiesPromise` alone is not enough, it reports every failed request
 * as a missing file. Its result is confirmed with the list of the folder, which
 * also has the files the app is not able to read. Every folder is listed only
 * once, so create a new function for every upload.
 */
export function createExistingCheck(
  location: Pick<
    CommonLocation,
    'getPropertiesPromise' | 'listDirectoryPromise'
  >,
): (key: string) => Promise<boolean> {
  const listings = new Map<string, Promise<Set<string>>>();

  async function listKeys(dirKey: string): Promise<Set<string>> {
    const limit: { maxLoops: number; IsTruncated?: boolean } = {
      maxLoops: Number.MAX_SAFE_INTEGER,
    };
    const entries = await location.listDirectoryPromise(dirKey, [], [], limit);
    if (limit.IsTruncated) {
      throw new Error('The list of ' + dirKey + ' is not complete');
    }
    return new Set(entries.map((entry) => entry.path));
  }

  function getKeys(dirKey: string): Promise<Set<string>> {
    let listing = listings.get(dirKey);
    if (!listing) {
      listing = listKeys(dirKey);
      listings.set(dirKey, listing);
      // the next file can have more luck
      listing.catch(() => listings.delete(dirKey));
    }
    return listing;
  }

  return async (path) => {
    // the same key as the one the S3 module saves to
    const key = path
      .replace(/\/\/+/g, '/')
      .replace('\\', '/')
      .replace(/^\//, '');
    const isFolder = key.endsWith('/');
    // asked for every file: it can be added by somebody else during the upload
    const props = await location.getPropertiesPromise(key);
    if (isFolder ? props : isExistingFile(props)) {
      return true;
    }
    const name = isFolder ? key.slice(0, -1) : key;
    const keys = await getKeys(
      name.slice(0, Math.max(0, name.lastIndexOf('/'))),
    );
    if (keys.has(key)) {
      return true;
    }
    if (!isFolder && keys.has(key + '/')) {
      throw new Error('There is a folder with this name: ' + key);
    }
    return false;
  };
}
