/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */
import AppConfig from '-/AppConfig';
import { TS } from '-/tagspaces.namespace';
import type { CommonLocation } from '-/utils/CommonLocation';
import { loadS3MetaFile } from '-/utils/folderLoad';
import {
  cleanFrontDirSeparator,
  getMetaFileLocationForDir,
  getMetaFileLocationForFile,
} from '@tagspaces/tagspaces-common/paths';
import { getUuid } from '@tagspaces/tagspaces-common/utils-io';

/**
 * Reads a metadata file. Use it before writing to that file: unlike
 * loadJSONFile it does not report a failed read as missing metadata, which
 * would then be overwritten.
 * @returns undefined if there is no such file; rejects if it cannot be read
 */
export async function loadStoredMeta(
  location: CommonLocation,
  metaFilePath: string,
): Promise<TS.FileSystemEntryMeta | undefined> {
  let content: string | undefined;
  if (location.haveObjectStoreSupport()) {
    try {
      content = await loadS3MetaFile(
        location.ioAPI,
        { path: metaFilePath, bucketName: location.bucketName, location },
        location.encryptionKey,
      );
    } catch (e) {
      if (await isMissing(location, metaFilePath)) {
        return undefined;
      }
      throw e;
    }
    if (content === undefined) {
      return undefined;
    }
  } else {
    if (!(await location.checkFileExist(metaFilePath))) {
      return undefined;
    }
    content = await location.loadTextFilePromise(metaFilePath, undefined, true);
  }
  if (typeof content !== 'string') {
    throw new Error('Cannot read ' + metaFilePath);
  }
  // an empty file holds nothing that could be lost
  return content.trim() ? parseMeta(content, metaFilePath) : undefined;
}

/**
 * Like loadStoredMeta, but for the file or folder the metadata belongs to and
 * with default values. Use it instead of loadMetaDataPromise if the metadata is
 * changed and saved again.
 * @returns undefined if there is no metadata; rejects if it cannot be read
 */
export async function loadEntryMeta(
  location: CommonLocation,
  path: string,
  isFile: boolean,
): Promise<TS.FileSystemEntryMeta | undefined> {
  const stored = await loadStoredMeta(
    location,
    isFile
      ? getMetaFileLocationForFile(path, location.getDirSeparator())
      : getMetaFileLocationForDir(path, location.getDirSeparator()),
  );
  return stored && withMetaDefaults(stored, isFile);
}

export function withMetaDefaults(
  meta: TS.FileSystemEntryMeta,
  isFile: boolean,
): TS.FileSystemEntryMeta {
  return {
    isFile,
    color: '',
    ...(!isFile && { perspective: 'grid' as TS.PerspectiveType }),
    tags: [],
    appName: '',
    appVersion: '',
    ...meta,
  };
}

/**
 * @returns true for a file, false for a folder; rejects if it is unknown,
 * because the metadata of both is stored in different places
 */
export async function isFileEntry(
  location: CommonLocation,
  path: string,
): Promise<boolean> {
  let properties = await location.getPropertiesPromise(path);
  if (properties === true) {
    // on S3: the file is older than the encryption of the location
    properties = await location.getPropertiesPromise(path, false);
  }
  if (typeof properties?.isFile !== 'boolean') {
    throw new Error('Cannot read ' + path);
  }
  return properties.isFile;
}

/**
 * In a browser a missing file on S3 looks like a network error if the server
 * sends its answer without CORS headers; the listing shows which one it is.
 */
async function isMissing(
  location: CommonLocation,
  metaFilePath: string,
): Promise<boolean> {
  const dirPath = metaFilePath
    .slice(0, metaFilePath.lastIndexOf(AppConfig.metaFolder + '/'))
    .replace(/\/$/, '');
  try {
    const metaFiles = await location.listMetaDirectoryPromise(dirPath);
    return !metaFiles.some(
      ({ path }) =>
        cleanFrontDirSeparator(path) === cleanFrontDirSeparator(metaFilePath),
    );
  } catch (e) {
    return false;
  }
}

function parseMeta(content: string, path: string): TS.FileSystemEntryMeta {
  try {
    return JSON.parse(content.replace(/^\uFEFF/, ''));
  } catch (e) {
    throw new Error('Damaged metadata file ' + path);
  }
}

/**
 * @param entryMeta metadata of the entry on screen; it is an empty object until
 * the stored metadata is loaded
 * @param stored content of the metadata file, undefined if there is none
 * @param fileNameTags tags in the name of the file
 * @returns the metadata to store or undefined if all tags are already there
 */
export function addTagsToMeta(
  entryMeta: TS.FileSystemEntryMeta | undefined,
  stored: TS.FileSystemEntryMeta | undefined,
  tags: TS.Tag[],
  fileNameTags: string[],
): TS.FileSystemEntryMeta | undefined {
  const meta: TS.FileSystemEntryMeta = stored
    ? {
        ...(entryMeta?.thumbPath && { thumbPath: entryMeta.thumbPath }),
        ...stored,
      }
    : { ...entryMeta, id: entryMeta?.id || getUuid() };
  const existing = [
    ...fileNameTags,
    ...(meta.tags ?? []).map((tag) => tag.title),
  ];
  const newTags = (tags ?? []).filter((tag) => !existing.includes(tag.title));
  return newTags.length > 0
    ? { ...meta, tags: [...(meta.tags ?? []), ...newTags] }
    : undefined;
}

/**
 * Renames a tag and moves it to `tag.position` if that is set. The tag is added
 * if it is not in the list yet.
 */
export function editTagInList(
  tags: TS.Tag[] | undefined,
  tag: TS.Tag,
  newTitle: string,
): TS.Tag[] {
  const newTags = [...(tags ?? [])];
  const index = newTags.findIndex(({ title }) => title === tag.title);
  if (index === -1) {
    newTags.push({ ...tag, title: newTitle });
  } else {
    const [found] = newTags.splice(index, 1);
    newTags.splice(tag.position ?? index, 0, { ...found, title: newTitle });
  }
  // clear duplicates
  return newTags.filter(
    ({ title }, pos) =>
      newTags.findIndex((other) => other.title === title) === pos,
  );
}
