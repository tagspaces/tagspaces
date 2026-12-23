/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2024-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

import { TS } from '-/tagspaces.namespace';
import { runConcurrent } from '-/utils/runConcurrent';

const DELETE_CONCURRENCY = 5;

export type DeleteResult = {
  /** deleted entries, including those that were already gone */
  deleted: TS.FileSystemEntry[];
  /** entries that still exist: keep them, their metadata and index entry */
  failed: TS.FileSystemEntry[];
};

/**
 * The entry to delete does not exist. Electron and Capacitor pass on only the
 * message of an error, not its code.
 */
function isMissing(error: any): boolean {
  return (
    error?.code === 'ENOENT' ||
    /\bENOENT: |does not exist\.?$/.test(error?.message ?? '')
  );
}

/**
 * Deletes the entries with `deleteOne` and tells which ones are really gone.
 * A delete fails if it rejects or resolves with `false`; other values do not
 * matter, not every platform resolves with one. Never rejects.
 */
export async function deleteAll(
  entries: TS.FileSystemEntry[],
  deleteOne: (entry: TS.FileSystemEntry) => Promise<any>,
): Promise<DeleteResult> {
  const results = await runConcurrent(entries, deleteOne, DELETE_CONCURRENCY);
  const result: DeleteResult = { deleted: [], failed: [] };
  results.forEach((r, i) => {
    const isDeleted =
      r.status === 'fulfilled' ? r.value !== false : isMissing(r.reason);
    if (isDeleted) {
      result.deleted.push(entries[i]);
    } else {
      console.error(
        `Deleting ${entries[i].path} failed`,
        r.status === 'rejected' ? r.reason : '',
      );
      result.failed.push(entries[i]);
    }
  });
  return result;
}
