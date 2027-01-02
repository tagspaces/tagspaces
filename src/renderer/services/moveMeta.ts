/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 *
 */

import type { TS } from '-/tagspaces.namespace';
import type { CommonLocation } from '-/utils/CommonLocation';
import { getMoveResults } from '-/utils/moveResults';
import { runConcurrent } from '-/utils/runConcurrent';
import { loadEntryMeta } from '-/utils/storedMeta';
import { toError } from '-/utils/toError';
import {
  getBackupFileDir,
  getMetaContentFileLocation,
  getMetaFileLocationForFile,
  getThumbFileLocationForFile,
} from '@tagspaces/tagspaces-common/paths';

const CONCURRENCY = 16;

interface MoveIO {
  moveFilesPromise: (
    jobs: string[][],
    locationID: string,
    onProgress?: any,
    reflect?: boolean,
    force?: boolean,
  ) => Promise<PromiseSettledResult<any>[]>;
  moveDirectoryPromise: (
    param: { path: string; locationID: string },
    newDirPath: string,
  ) => Promise<any>;
}

/** Rejects if it is not known, on S3 checkDirExist would then answer false */
async function hasRevisions(
  location: CommonLocation,
  dir: string,
): Promise<boolean> {
  return location.haveObjectStoreSupport()
    ? (await location.listDirectoryPromise(dir, [])).length > 0
    : location.checkDirExist(dir);
}

/**
 * Moves the revisions, the sidecar, the thumbnail and the extracted text of
 * files which were already moved. `moved` has their old and new paths.
 * @returns the first error if anything stayed behind. Never rejects.
 */
export async function moveFilesMeta(
  moved: string[][],
  location: CommonLocation,
  { moveFilesPromise, moveDirectoryPromise }: MoveIO,
): Promise<Error | undefined> {
  const sep = location.getDirSeparator();
  try {
    const metas = await runConcurrent(
      moved,
      ([path]) => loadEntryMeta(location, path, true),
      CONCURRENCY,
    );
    const revisions = await runConcurrent(
      moved,
      async ([from, to], i) => {
        const meta = metas[i];
        if (meta.status === 'rejected') {
          throw meta.reason; // it has the id of the revisions
        }
        const id = meta.value?.id;
        const dir = id && getBackupFileDir(from, id, sep);
        if (dir && (await hasRevisions(location, dir))) {
          await moveDirectoryPromise(
            { path: dir, locationID: location.uuid },
            getBackupFileDir(to, id, sep),
          );
        }
      },
      CONCURRENCY,
    );

    const sidecars = moved
      // one which cannot be read is there too
      .filter((_, i) => metas[i].status === 'rejected' || metas[i].value)
      .map((job) => job.map((path) => getMetaFileLocationForFile(path, sep)));
    // Most files have no thumbnail and no text. Filter to only existing ones
    // so we don't fan out thousands of guaranteed-to-fail IPC invokes.
    const others = moved.flatMap((job) => [
      job.map((path) => getThumbFileLocationForFile(path, sep, false)),
      job.map((path) => getMetaContentFileLocation(path, sep)),
    ]);
    const existing = await runConcurrent(
      others,
      ([path]) => location.checkFileExist(path),
      CONCURRENCY,
    );
    const jobs = [
      ...sidecars,
      ...others.filter(
        (_, i) => existing[i].status === 'fulfilled' && existing[i].value,
      ),
    ];
    const results = await moveFilesPromise(
      jobs,
      location.uuid,
      undefined,
      false,
      true,
    );
    return (
      getMoveResults(moved, revisions).error ??
      getMoveResults(jobs, results).error
    );
  } catch (err) {
    return toError(err);
  }
}
