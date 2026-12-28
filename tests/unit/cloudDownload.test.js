import { describe, expect, test } from '@playwright/test';

import {
  isSafeFileName,
  listCloudEntries,
  readCloudFile,
} from '-/utils/cloudDownload';

const ALL = { includeMeta: true, includeAiChat: true };
const NOTHING = { includeMeta: false, includeAiChat: false };

/** Behaves like an S3 location: lists by prefix and does not reject on errors */
function bucket(objects, { broken = [], truncated = false } = {}) {
  return {
    name: 'my bucket',
    listDirectoryPromise: async (dir, _mode, _ignore, resultsLimit) => {
      if (broken.includes(dir)) {
        throw new Error('AccessDenied');
      }
      if (truncated || !(resultsLimit.maxLoops > 1000)) {
        resultsLimit.IsTruncated = true;
      }
      const prefix = dir ? dir + '/' : '';
      const result = new Map();
      Object.entries(objects).forEach(([key, content]) => {
        if (!key.startsWith(prefix) || key === prefix) return;
        const [name, ...rest] = key.slice(prefix.length).split('/');
        const isFile = rest.length === 0;
        const path = prefix + name + (isFile ? '' : '/');
        result.set(path, { name, path, isFile, size: content.length });
      });
      return [...result.values()];
    },
    getFileContentPromise: async (key) =>
      key in objects && !broken.includes(key)
        ? new TextEncoder().encode(objects[key])
        : '',
  };
}
const fileEntry = (path) => ({ path, isFile: true, name: 'ignored' });
const folderEntry = (path) => ({ path, isFile: false, name: 'ignored' });
const relPaths = (listing) => listing.files.map((f) => f.relPath).sort();

const PHOTOS = {
  'docs/photos/': '',
  'docs/photos/a.txt': 'hello',
  'docs/photos/sub/b.txt': 'b',
  'docs/photos/empty/': '',
  'docs/photos/.ts/a.txt.json': '{}',
  'docs/photos/.ts/gone.txt.json': '{}',
  'docs/photos/.ts/tsm.json': '{}',
  'docs/photos/.ts/tsi.json': '[]',
  'docs/photos/.ts/ai/tsc.json': '{}',
  'docs/photos-old/c.txt': 'not in the folder',
  'docs/other.txt': 'other',
  'docs/.ts/other.txt.json': '{"id":"0b5e8a52-0f3c-4c8e-9f55-111111111111"}',
  'docs/.ts/other.txt.jpg': 'thumb',
  'docs/.ts/second.txt.json': '{"id":"0b5e8a52-0f3c-4c8e-9f55-222222222222"}',
  'docs/.ts/tsm.json': '{}',
  'docs/.ts/ai/tsc.json': '{}',
  'docs/.ts/0b5e8a52-0f3c-4c8e-9f55-111111111111/1.txt': 'revision',
  'docs/.ts/0b5e8a52-0f3c-4c8e-9f55-222222222222/1.txt': 'revision',
};

describe('listCloudEntries', () => {
  test('lists a folder with its subfolders and their keys', async () => {
    const listing = await listCloudEntries(
      bucket(PHOTOS),
      [folderEntry('docs/photos/')],
      ALL,
    );
    expect(relPaths(listing)).toEqual([
      'photos/.ts/a.txt.json',
      'photos/.ts/ai/tsc.json',
      'photos/.ts/tsm.json',
      'photos/a.txt',
      'photos/sub/b.txt',
    ]);
    expect(listing.files.find((f) => f.relPath === 'photos/a.txt')).toEqual({
      path: 'docs/photos/a.txt',
      relPath: 'photos/a.txt',
      size: 5,
    });
    expect(listing.emptyDirs).toEqual(['photos/empty']);
    expect(listing.unreadable).toEqual([]);
  });

  test('follows the options', async () => {
    const listing = await listCloudEntries(
      bucket(PHOTOS),
      [folderEntry('/docs/photos'), fileEntry('docs/other.txt')],
      NOTHING,
    );
    expect(relPaths(listing)).toEqual([
      'other.txt',
      'photos/a.txt',
      'photos/sub/b.txt',
    ]);
  });

  test('a file brings only its own metadata', async () => {
    const listing = await listCloudEntries(
      bucket(PHOTOS),
      [fileEntry('docs/other.txt')],
      ALL,
    );
    expect(relPaths(listing)).toEqual([
      '.ts/0b5e8a52-0f3c-4c8e-9f55-111111111111/1.txt',
      '.ts/other.txt.jpg',
      '.ts/other.txt.json',
      'other.txt',
    ]);
  });

  test('lists the whole bucket under the name of the location', async () => {
    const objects = { 'a.txt': 'a', 'x/b.txt': 'b' };
    const listing = await listCloudEntries(
      bucket(objects),
      [folderEntry('')],
      ALL,
    );
    expect(relPaths(listing)).toEqual(['my bucket/a.txt', 'my bucket/x/b.txt']);
  });

  test('reports folders which can not be listed completely', async () => {
    const entries = [folderEntry('docs/photos/')];
    const broken = await listCloudEntries(
      bucket(PHOTOS, { broken: ['docs/photos/sub'] }),
      entries,
      ALL,
    );
    expect(broken.unreadable).toEqual(['docs/photos/sub']);
    expect(relPaths(broken)).toContain('photos/a.txt');

    const truncated = await listCloudEntries(
      bucket(PHOTOS, { truncated: true }),
      entries,
      ALL,
    );
    expect(truncated.unreadable).toEqual(['docs/photos']);
  });

  test('reports metadata which can not be listed', async () => {
    const listing = await listCloudEntries(
      bucket(PHOTOS, { broken: ['docs/.ts'] }),
      [fileEntry('docs/other.txt')],
      ALL,
    );
    expect(relPaths(listing)).toEqual(['other.txt']);
    expect(listing.unreadable).toEqual(['docs/.ts']);
  });

  test('reports names which could leave the target folder', async () => {
    const listing = await listCloudEntries(
      bucket({
        'x/a.txt': 'a',
        'x/../../evil.txt': 'e',
        'x//double.txt': 'd',
        'x/./dot.txt': 'd',
      }),
      [folderEntry('x/')],
      ALL,
    );
    expect(relPaths(listing)).toEqual(['x/a.txt']);
    expect(listing.unreadable.sort()).toEqual(['x/../', 'x/./', 'x//']);
  });

  test('reports entries with the same name from different folders', async () => {
    const listing = await listCloudEntries(
      bucket({ 'x/a.txt': '1', 'y/A.txt': '2' }),
      [fileEntry('x/a.txt'), fileEntry('y/A.txt')],
      ALL,
    );
    expect(listing.files.map((f) => f.path)).toEqual(['x/a.txt']);
    expect(listing.unreadable).toEqual(['y/A.txt']);
  });
});

describe('readCloudFile', () => {
  test('reads a file, also an empty one', async () => {
    const location = bucket({ 'a.txt': 'hello', 'empty.txt': '' });
    const content = await readCloudFile(location, 'a.txt');
    expect(new TextDecoder().decode(content)).toBe('hello');
    expect(await readCloudFile(location, 'empty.txt')).toHaveLength(0);
  });

  test('rejects if S3 returns nothing instead of an error', async () => {
    await expect(readCloudFile(bucket({}), 'a.txt')).rejects.toThrow('a.txt');
  });

  test('reads files stored without encryption in an encrypted location', async () => {
    const location = {
      encryptionKey: 'key',
      getFileContentPromise: async (_key, _type, useEncryption = true) =>
        useEncryption ? undefined : new Uint8Array(3),
    };
    expect(await readCloudFile(location, 'a.txt')).toHaveLength(3);
  });
});

describe('isSafeFileName', () => {
  test('refuses names with a special meaning', () => {
    for (const name of ['', '.', '..', 'a/b', 'a\0b']) {
      expect(isSafeFileName(name, false)).toBe(false);
      expect(isSafeFileName(name, true)).toBe(false);
    }
  });

  test('refuses on Windows what it would save somewhere else', () => {
    for (const name of ['a:b.txt', '..\\a', 'con', 'NUL.txt', 'a.', 'a ']) {
      expect(isSafeFileName(name, true)).toBe(false);
      expect(isSafeFileName(name, false)).toBe(true);
    }
  });

  test('allows usual names', () => {
    for (const name of ['a.txt', '.ts', '.env', 'console', 'ä [tag 1].jpg']) {
      expect(isSafeFileName(name, true)).toBe(true);
    }
  });
});
