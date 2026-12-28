/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

import { TS } from '-/tagspaces.namespace';
import { FolderListing } from '-/utils/folderListing';
import { runConcurrent } from '-/utils/runConcurrent';
import { getMetaFileLocationForFile } from '@tagspaces/tagspaces-common/paths';
import { loadJSONString } from '@tagspaces/tagspaces-common/utils-io';

/** Every running transfer holds the whole file in memory */
const TRANSFER_CONCURRENCY = 4;

export type TransferFile = FolderListing['files'][number];

export type FileTransferResult = {
  transferred: TS.FileSystemEntry[];
  /** relative paths of files that already exist in the target */
  skipped: string[];
  /** relative paths of files that are not transferred because of an error */
  failed: string[];
  /** number of files not transferred because the user cancelled */
  cancelled: number;
};

type FileTransferParams = {
  files: TransferFile[];
  /** @param relPath - with forward slashes */
  toTargetPath: (relPath: string) => string;
  /** @param path - from the listing */
  readFile: (path: string) => Promise<Uint8Array>;
  fileExists: (targetPath: string) => Promise<boolean>;
  /** resolves with false if the file was created by somebody else meanwhile */
  saveFile: (
    targetPath: string,
    content: Uint8Array,
    onProgress: (loaded: number, abort?: () => void) => void,
  ) => Promise<TS.FileSystemEntry | false>;
  /** 0 to 99: only the caller knows when everything is done */
  onProgress?: (percent: number) => void;
  controller: AbortController;
};

/**
 * Copies files to another place and keeps their structure. Existing files are
 * never overwritten. Never rejects: the result tells what happened with every
 * file, show it to the user.
 */
export async function transferFiles({
  files,
  toTargetPath,
  readFile,
  fileExists,
  saveFile,
  onProgress,
  controller,
}: FileTransferParams): Promise<FileTransferResult> {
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

  const running = new Map<number, () => void>();
  const abortRunning = () => running.forEach((abort) => abort());
  signal.addEventListener('abort', abortRunning);

  const sidecars = new Map<string, Uint8Array>();

  const transferOne = async (file: TransferFile, index: number) => {
    const targetPath = toTargetPath(file.relPath);
    if (await fileExists(targetPath)) {
      return undefined;
    }
    const content = await readFile(file.path);
    if (signal.aborted) {
      throw new Error('Transfer cancelled');
    }
    const entry = await saveFile(targetPath, content, (bytes, abort) => {
      if (abort) {
        running.set(index, abort);
        if (signal.aborted) {
          abort();
        }
      }
      setLoaded(index, bytes);
    });
    if (entry === false) {
      return undefined;
    }
    if (!entry) {
      throw new Error('Saving ' + targetPath + ' failed');
    }
    if (targetPath.endsWith('.json')) {
      sidecars.set(targetPath, content);
    }
    return { entry };
  };

  const settled = await runConcurrent(
    files,
    transferOne,
    TRANSFER_CONCURRENCY,
    (_file, index) => {
      running.delete(index);
      if (!signal.aborted) {
        setLoaded(index, files[index].size);
      }
    },
    signal,
  );
  signal.removeEventListener('abort', abortRunning);

  const result: FileTransferResult = {
    transferred: [],
    skipped: [],
    failed: [],
    cancelled: 0,
  };
  files.forEach((file, index) => {
    const r = settled[index];
    if (r?.status === 'fulfilled') {
      if (r.value) {
        // the search index gets these entries, without the metadata the tags of
        // the files are not found until the index is rebuilt
        const sidecar = sidecars.get(
          toTargetPath(getMetaFileLocationForFile(file.relPath, '/')),
        );
        const meta =
          sidecar && loadJSONString(new TextDecoder('utf-8').decode(sidecar));
        const { entry } = r.value;
        result.transferred.push(meta ? { ...entry, meta } : entry);
      } else {
        result.skipped.push(file.relPath);
      }
    } else if (signal.aborted) {
      result.cancelled += 1;
    } else {
      console.error('Transferring ' + file.path + ' failed', r?.reason);
      result.failed.push(file.relPath);
    }
  });
  return result;
}
