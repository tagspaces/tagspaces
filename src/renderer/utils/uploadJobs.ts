/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2027-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

import { TS } from '-/tagspaces.namespace';
import { runConcurrent } from '-/utils/runConcurrent';

/** Every running job holds the whole file in memory */
export const UPLOAD_CONCURRENCY = 4;

export type UploadJob = {
  src: string;
  dst: string;
  type: 'meta' | 'thumb' | 'file';
  originalPathForThumb?: string;
};

type UploadJobsParams = {
  /** resolves with undefined if there is no such file */
  readFile: (path: string) => Promise<any>;
  /** resolves with undefined if the file is skipped */
  uploadFile: (
    job: UploadJob,
    content: any,
  ) => Promise<TS.FileSystemEntry | undefined>;
  /** resolves with undefined if the file type has no thumbnails */
  createThumbnail: (path: string) => Promise<any>;
  /** called for every file which is not uploaded because of an error */
  onFailed: (job: UploadJob, error: any) => void;
};

/**
 * Uploads files from the disk, a few at a time. Never rejects: show the user
 * what is passed to `onFailed`.
 * @returns the uploaded files
 */
export async function runUploadJobs(
  jobs: UploadJob[],
  { readFile, uploadFile, createThumbnail, onFailed }: UploadJobsParams,
): Promise<TS.FileSystemEntry[]> {
  const readContent = (job: UploadJob) =>
    readFile(job.src).catch((error) => {
      if (job.type === 'thumb' && job.originalPathForThumb) {
        return createThumbnail(job.originalPathForThumb);
      }
      throw error;
    });

  const settled = await runConcurrent(
    jobs,
    async (job) => {
      const content = await readContent(job);
      if (content === undefined) {
        if (job.type === 'file') {
          throw new Error('File not found');
        }
        // not every file has metadata or a thumbnail
        return undefined;
      }
      return uploadFile(job, content);
    },
    UPLOAD_CONCURRENCY,
    (job, _index, result) => {
      if (result.status === 'rejected') {
        onFailed(job, result.reason);
      }
    },
  );
  return settled.flatMap((result) =>
    result.status === 'fulfilled' && result.value ? [result.value] : [],
  );
}
