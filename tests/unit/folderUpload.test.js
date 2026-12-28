import { describe, expect, test } from '@playwright/test';

import {
  isExistingFile,
  joinObjectKey,
  uploadFolderFiles,
} from '-/utils/folderUpload';

const file = (relPath, size = 10) => ({
  path: `/local/${relPath}`,
  relPath,
  size,
});

/** In-memory bucket. `hooks` lets a test fail or delay single steps */
function setup(files, existing = {}, hooks = {}) {
  const bucket = { ...existing };
  const progress = [];
  const controller = new AbortController();
  const run = () =>
    uploadFolderFiles({
      files,
      targetDir: 'docs/photos',
      readFile: async (path) => {
        await hooks.read?.(path);
        return new TextEncoder().encode(hooks.content?.[path] ?? path);
      },
      fileExists: async (key) => key in bucket,
      saveFile: async (key, content, onProgress) => {
        await hooks.save?.(key, onProgress);
        bucket[key] = new TextDecoder().decode(content);
        return { name: key.split('/').pop(), path: key, isFile: true };
      },
      onProgress: (percent) => progress.push(percent),
      controller,
    });
  return { bucket, progress, controller, run };
}

describe('joinObjectKey', () => {
  test('builds keys without leading, trailing and double slashes', () => {
    expect(joinObjectKey('', 'photos', 'a.txt')).toBe('photos/a.txt');
    expect(joinObjectKey('/', 'photos', '')).toBe('photos');
    expect(joinObjectKey('/docs/', 'photos', 'x/a.txt')).toBe(
      'docs/photos/x/a.txt',
    );
  });
});

describe('isExistingFile', () => {
  test('a file, also one encrypted with another key, exists', () => {
    expect(isExistingFile({ isFile: true })).toBe(true);
    expect(isExistingFile(true)).toBe(true);
  });

  test('a mere match of the prefix is not an existing file', () => {
    // S3 reports "report.pdf" as a folder if only "report.pdf.sig" exists
    expect(isExistingFile({ isFile: false })).toBe(false);
    expect(isExistingFile(false)).toBe(false);
    expect(isExistingFile(undefined)).toBe(false);
  });
});

describe('uploadFolderFiles', () => {
  test('keeps the folder structure', async () => {
    const { bucket, run } = setup([file('a.txt'), file('x/y/b.txt')]);
    const result = await run();
    expect(bucket).toEqual({
      'docs/photos/a.txt': '/local/a.txt',
      'docs/photos/x/y/b.txt': '/local/x/y/b.txt',
    });
    expect(result.uploaded.map((e) => e.path).sort()).toEqual([
      'docs/photos/a.txt',
      'docs/photos/x/y/b.txt',
    ]);
    expect(result).toMatchObject({ skipped: [], failed: [], cancelled: 0 });
  });

  test('never overwrites an existing file', async () => {
    const { bucket, run } = setup([file('a.txt'), file('b.txt')], {
      'docs/photos/a.txt': 'remote version',
    });
    const result = await run();
    expect(bucket['docs/photos/a.txt']).toBe('remote version');
    expect(result.skipped).toEqual(['a.txt']);
    expect(result.uploaded).toHaveLength(1);
  });

  test('reports failed files and continues with the others', async () => {
    const { run } = setup(
      ['a.txt', 'unreadable.txt', 'rejected.txt', 'b.txt'].map((n) => file(n)),
      {},
      {
        read: (path) => {
          if (path.endsWith('unreadable.txt')) throw new Error('EACCES');
        },
        save: (key) => {
          if (key.endsWith('rejected.txt')) throw new Error('AccessDenied');
        },
      },
    );
    const result = await run();
    expect(result.failed.sort()).toEqual(['rejected.txt', 'unreadable.txt']);
    expect(result.uploaded).toHaveLength(2);
  });

  test('a save without a result is a failure', async () => {
    const result = await uploadFolderFiles({
      files: [file('a.txt')],
      targetDir: 'photos',
      readFile: async () => new Uint8Array(1),
      fileExists: async () => false,
      saveFile: async () => undefined,
      controller: new AbortController(),
    });
    expect(result.failed).toEqual(['a.txt']);
  });

  test('loads only a few files at the same time', async () => {
    let active = 0;
    let max = 0;
    const { run } = setup(
      Array.from({ length: 40 }, (_, i) => file(`${i}.txt`)),
      {},
      {
        read: async () => {
          active += 1;
          max = Math.max(max, active);
          await new Promise((r) => setTimeout(r, 1));
        },
        save: async () => {
          active -= 1;
        },
      },
    );
    expect((await run()).uploaded).toHaveLength(40);
    expect(max).toBeLessThanOrEqual(4);
  });

  test('reports growing progress by size and leaves 100% to the caller', async () => {
    const { progress, run } = setup(
      [file('big.bin', 900), file('small.txt', 100)],
      {},
      {
        save: (key, onProgress) => {
          if (key.endsWith('big.bin')) onProgress(450, () => {});
        },
      },
    );
    await run();
    expect(progress).toContain(45);
    expect(progress.at(-1)).toBe(99);
    expect(progress).toEqual([...new Set(progress)].sort((a, b) => a - b));
  });

  test('cancelling stops running uploads and starts no new ones', async () => {
    const files = Array.from({ length: 20 }, (_, i) => file(`${i}.txt`));
    let saves = 0;
    const s = setup(
      files,
      {},
      {
        save: (key, onProgress) =>
          new Promise((_, reject) => {
            saves += 1;
            onProgress(1, () => reject(new Error('aborted')));
            setTimeout(() => s.controller.abort(), 5);
          }),
      },
    );
    const result = await s.run();
    expect(saves).toBeLessThanOrEqual(4);
    expect(s.bucket).toEqual({});
    expect(result).toMatchObject({ uploaded: [], failed: [], cancelled: 20 });
  });

  test('adds uploaded sidecar metadata to the entry of its file', async () => {
    const meta = { id: '1', tags: [{ title: 'beach' }] };
    const { run } = setup(
      [
        file('x/.ts/a.jpg.json'),
        file('x/a.jpg'),
        file('b.jpg'),
        file('.ts/b.jpg.json'),
      ],
      {},
      {
        content: {
          '/local/x/.ts/a.jpg.json': '\uFEFF' + JSON.stringify(meta),
          '/local/.ts/b.jpg.json': 'broken {',
        },
      },
    );
    const { uploaded, failed } = await run();
    const entry = (path) => uploaded.find((e) => e.path === path);
    expect(entry('docs/photos/x/a.jpg').meta).toEqual(meta);
    expect(entry('docs/photos/b.jpg').meta).toBeUndefined();
    expect(failed).toEqual([]);
  });
});
