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
import { FolderListing, FolderUploadOptions } from '-/utils/folderListing';
import { runConcurrent } from '-/utils/runConcurrent';
import { loadJSONString } from '@tagspaces/tagspaces-common/utils-io';
import { getMetaFileLocationForFile } from '@tagspaces/tagspaces-common/paths';

/** Every running upload holds the whole file in memory */
const UPLOAD_CONCURRENCY = 4;

/** A folder on the device of the user, however the platform gives access to it */
export type UploadFolder = {
  /** shown to the user, in a browser it is only the name */
  path: string;
  list: (options: FolderUploadOptions) => Promise<FolderListing>;
  /** @param path - from the listing */
  readFile: (path: string) => Promise<Uint8Array>;
};

export type FolderUploadFile = FolderListing['files'][number];

export type FolderUploadResult = {
  uploaded: TS.FileSystemEntry[];
  /** relative paths of files that already exist in the target folder */
  skipped: string[];
  /** relative paths of files that are not uploaded because of an error */
  failed: string[];
  /** number of files not uploaded because the user cancelled */
  cancelled: number;
};

type FolderUploadParams = {
  files: FolderUploadFile[];
  /** object key of the folder that gets the files */
  targetDir: string;
  readFile: UploadFolder['readFile'];
  fileExists: (key: string) => Promise<boolean>;
  saveFile: (
    key: string,
    content: Uint8Array,
    onProgress: (loaded: number, abort?: () => void) => void,
  ) => Promise<TS.FileSystemEntry>;
  /** 0 to 99: only the caller knows when everything is done */
  onProgress?: (percent: number) => void;
  controller: AbortController;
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
 * Uploads the files of a folder and keeps its structure. Existing files are
 * never overwritten. Never rejects: the result tells what happened with every
 * file, show it to the user.
 */
export async function uploadFolderFiles({
  files,
  targetDir,
  readFile,
  fileExists,
  saveFile,
  onProgress,
  controller,
}: FolderUploadParams): Promise<FolderUploadResult> {
  const { signal } = controller;
  const total = files.reduce((sum, f) => sum + f.size, 0);
  const loaded: number[] = new Array(files.length).fill(0);
  let loadedSum = 0;
  let lastPercent = 0;
  const setLoaded = (index: number, bytes: number) => {
    const value = Math.min(bytes, files[index].size);
    loadedSum += value - loaded[index];
    loaded[index] = value;
    const percent =
      total > 0 ? Math.min(99, Math.floor((loadedSum / total) * 100)) : 0;
    if (percent > lastPercent) {
      lastPercent = percent;
      onProgress?.(percent);
    }
  };

  const runningUploads = new Map<number, () => void>();
  const abortRunning = () => runningUploads.forEach((abort) => abort());
  signal.addEventListener('abort', abortRunning);

  const sidecars = new Map<string, Uint8Array>();

  const uploadOne = async (file: FolderUploadFile, index: number) => {
    const key = joinObjectKey(targetDir, file.relPath);
    if (await fileExists(key)) {
      return undefined;
    }
    const content = await readFile(file.path);
    if (signal.aborted) {
      throw new Error('Upload cancelled');
    }
    const entry = await saveFile(key, content, (bytes, abort) => {
      if (abort) {
        runningUploads.set(index, abort);
        if (signal.aborted) {
          abort();
        }
      }
      setLoaded(index, bytes);
    });
    if (!entry) {
      throw new Error('Saving ' + key + ' failed');
    }
    if (key.endsWith('.json')) {
      sidecars.set(key, content);
    }
    return entry;
  };

  const settled = await runConcurrent(
    files,
    uploadOne,
    UPLOAD_CONCURRENCY,
    (_file, index) => {
      runningUploads.delete(index);
      if (!signal.aborted) {
        setLoaded(index, files[index].size);
      }
    },
    signal,
  );
  signal.removeEventListener('abort', abortRunning);

  const result: FolderUploadResult = {
    uploaded: [],
    skipped: [],
    failed: [],
    cancelled: 0,
  };
  files.forEach((file, index) => {
    const r = settled[index];
    if (r?.status === 'fulfilled') {
      if (r.value) {
        result.uploaded.push(r.value);
      } else {
        result.skipped.push(file.relPath);
      }
    } else if (signal.aborted) {
      result.cancelled += 1;
    } else {
      console.error('Uploading ' + file.path + ' failed', r?.reason);
      result.failed.push(file.relPath);
    }
  });

  // the search index gets these entries, without the metadata the tags of the
  // uploaded files are not found until the index is rebuilt
  result.uploaded = result.uploaded.map((entry) => {
    const sidecar = sidecars.get(getMetaFileLocationForFile(entry.path, '/'));
    const meta =
      sidecar && loadJSONString(new TextDecoder('utf-8').decode(sidecar));
    return meta ? { ...entry, meta } : entry;
  });
  return result;
}
