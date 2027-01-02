import { expect, test } from '@playwright/test';

import { runUploadJobs, UPLOAD_CONCURRENCY } from '-/utils/uploadJobs';

const fileJob = (name) => ({
  src: '/local/' + name,
  dst: 'docs/' + name,
  type: 'file',
});
const metaJob = {
  src: '/local/.ts/a.txt.json',
  dst: 'docs/.ts/a.txt.json',
  type: 'meta',
};
const thumbJob = {
  src: '/local/.ts/a.txt.jpg',
  dst: 'docs/.ts/a.txt.jpg',
  type: 'thumb',
  originalPathForThumb: '/local/a.txt',
};

/** @param disk - the content of the files, an error is thrown by reading */
function setup(disk, overrides = {}) {
  const bucket = {};
  const failed = {};
  const run = (jobs) =>
    runUploadJobs(jobs, {
      readFile: async (path) => {
        if (disk[path] instanceof Error) throw disk[path];
        return disk[path];
      },
      uploadFile: async (job, content) => {
        bucket[job.dst] = content;
        return { path: job.dst };
      },
      createThumbnail: async (path) => 'thumbnail of ' + path,
      onFailed: (job, error) => {
        failed[job.dst] = error.message;
      },
      ...overrides,
    });
  return { bucket, failed, run };
}

test.describe('runUploadJobs', () => {
  test('reports a file which can not be read and uploads the others', async () => {
    const { bucket, failed, run } = setup({
      '/local/big.mp4': new Error('File size is greater than 2 GiB'),
      '/local/a.txt': 'a',
    });
    const entries = await run([fileJob('big.mp4'), fileJob('a.txt')]);
    expect(failed).toEqual({
      'docs/big.mp4': 'File size is greater than 2 GiB',
    });
    expect(bucket).toEqual({ 'docs/a.txt': 'a' });
    expect(entries).toEqual([{ path: 'docs/a.txt' }]);
  });

  test('reports a file which does not exist anymore', async () => {
    const { bucket, failed, run } = setup({});
    expect(await run([fileJob('deleted.txt')])).toEqual([]);
    expect(Object.keys(failed)).toEqual(['docs/deleted.txt']);
    expect(bucket).toEqual({});
  });

  test('reports a failed upload', async () => {
    const { failed, run } = setup(
      { '/local/a.txt': 'a' },
      {
        uploadFile: async () => {
          throw new Error('AccessDenied');
        },
      },
    );
    expect(await run([fileJob('a.txt')])).toEqual([]);
    expect(failed).toEqual({ 'docs/a.txt': 'AccessDenied' });
  });

  test('uploads an empty file', async () => {
    const { bucket, failed, run } = setup({
      '/local/empty.txt': new Uint8Array(0),
    });
    await run([fileJob('empty.txt')]);
    expect(bucket).toEqual({ 'docs/empty.txt': new Uint8Array(0) });
    expect(failed).toEqual({});
  });

  test('leaves out the files skipped by the upload', async () => {
    const { failed, run } = setup(
      { '/local/a.txt': 'a' },
      { uploadFile: async () => undefined },
    );
    expect(await run([fileJob('a.txt')])).toEqual([]);
    expect(failed).toEqual({});
  });

  [metaJob, thumbJob].forEach((job) => {
    test(`skips a missing ${job.type} file without an error`, async () => {
      const { bucket, failed, run } = setup({});
      expect(await run([job])).toEqual([]);
      expect(failed).toEqual({});
      expect(bucket).toEqual({});
    });
  });

  test('reports metadata which can not be read', async () => {
    const { failed, run } = setup({ [metaJob.src]: new Error('EACCES') });
    await run([metaJob]);
    expect(failed).toEqual({ [metaJob.dst]: 'EACCES' });
  });

  test('creates a thumbnail if the existing one can not be read', async () => {
    const { bucket, failed, run } = setup({
      [thumbJob.src]: new Error('EACCES'),
    });
    await run([thumbJob]);
    expect(bucket).toEqual({ [thumbJob.dst]: 'thumbnail of /local/a.txt' });
    expect(failed).toEqual({});
  });

  // every running job holds the whole file in memory
  test('reads only a few files at the same time', async () => {
    let inMemory = 0;
    let peak = 0;
    const { run } = setup(
      {},
      {
        readFile: async () => {
          inMemory += 1;
          peak = Math.max(peak, inMemory);
          return 'content';
        },
        uploadFile: async (job) => {
          await new Promise((resolve) => setTimeout(resolve, 2));
          inMemory -= 1;
          return { path: job.dst };
        },
      },
    );
    const jobs = Array.from({ length: 20 }, (_, i) => fileJob(i + '.txt'));
    expect(await run(jobs)).toHaveLength(20);
    expect(peak).toBe(UPLOAD_CONCURRENCY);
  });
});
