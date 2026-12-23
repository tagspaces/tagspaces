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

const baseName = (path: string) => path.substring(path.lastIndexOf('/') + 1);

/**
 * Finds the files that need a new thumbnail from two listings already at hand,
 * instead of asking for the dates of every file and thumbnail.
 * @param files of one folder
 * @param metaListing content of its .ts folder
 * @returns files whose thumbnail is missing or older than the file; undefined
 * if the listing has no dates (local folders), so the files must be checked
 */
export function selectStaleThumbs(
  files: TS.FileSystemEntry[],
  metaListing: Array<{ path: string; lmdt?: number }> | undefined,
): TS.FileSystemEntry[] | undefined {
  if (!metaListing || metaListing.some((item) => item.lmdt === undefined)) {
    return undefined;
  }
  const dates = new Map(
    metaListing.map((item) => [baseName(item.path), item.lmdt]),
  );
  return files.filter((file) => {
    const thumbDate = dates.get(baseName(file.path) + AppConfig.thumbFileExt);
    return !(file.lmdt <= thumbDate);
  });
}
