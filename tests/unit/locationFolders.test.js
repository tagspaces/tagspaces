/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
require('./helpers/rendererEnv');
const { test, expect } = require('@playwright/test');
const { loadFolders } = require('-/services/locationFolders');

const dir = (path, description) => ({
  path,
  name: path.split(/[\\/]/).filter(Boolean).pop(),
  isFile: false,
  ...(description && { meta: { description } }),
});
const file = (path) => ({ ...dir(path), isFile: true });
const relPaths = (folders) => folders.map((f) => f.relPath);

// the folders which cannot be listed are reported on the console
const { warn } = console;
test.beforeAll(() => {
  console.warn = () => {};
});
test.afterAll(() => {
  console.warn = warn;
});

/** A location whose folders are given as { folderPath: [entries] } */
function listed(tree, path = '/loc', descriptions = {}) {
  const calls = { list: [], meta: [], running: 0, maxRunning: 0 };
  return {
    calls,
    path,
    ignorePatternPaths: ['**/node_modules'],
    listDirectoryPromise: async (folderPath, mode, ignore) => {
      calls.list.push([folderPath, mode, ignore]);
      calls.maxRunning = Math.max(calls.maxRunning, ++calls.running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      calls.running--;
      const entries =
        typeof tree === 'function' ? tree(folderPath) : tree[folderPath];
      if (!entries) throw new Error('cannot read ' + folderPath);
      return entries;
    },
    loadDirMetaDataPromise: async (folderPath) => {
      calls.meta.push(folderPath);
      if (!(folderPath in descriptions)) throw new Error('no meta');
      return { description: descriptions[folderPath] };
    },
  };
}

test('the folders of an index with their descriptions', async () => {
  const location = listed({});
  const index = [
    dir('/loc/A', 'Invoices'),
    dir('/loc/A/B'),
    file('/loc/a.txt'),
  ];
  expect(await loadFolders(location, '/loc', index, '/elsewhere')).toEqual([
    { path: '/loc', relPath: '' },
    { path: '/loc/A', relPath: 'A', description: 'Invoices' },
    { path: '/loc/A/B', relPath: 'A/B' },
  ]);
  expect(location.calls.list).toEqual([]);
});

test('Windows paths', async () => {
  const folders = await loadFolders(
    {},
    'C:\\loc',
    [dir('C:\\loc\\A\\B')],
    'C:\\loc\\A',
  );
  expect(folders).toEqual([
    { path: 'C:\\loc', relPath: '' },
    { path: 'C:\\loc\\A\\B', relPath: 'A/B' },
  ]);
});

test('S3 paths with and without a location path', async () => {
  expect(
    relPaths(await loadFolders({}, 'my-folder/', [dir('/my-folder/sub')], 'x')),
  ).toEqual(['', 'sub']);
  expect(relPaths(await loadFolders({}, '', [dir('/sub')], 'x'))).toEqual([
    '',
    'sub',
  ]);
});

test('index entries outside of the location and hidden folders', async () => {
  const index = [
    dir('/location2/x'),
    dir('/LOC/y'),
    dir('/loc/.ts'),
    dir('/loc/.git/objects'),
    dir('/loc/v1.0'),
  ];
  expect(relPaths(await loadFolders({}, '/loc', index, 'x'))).toEqual([
    '',
    'v1.0',
  ]);
});

test('the excluded folder is left out, not its subfolders', async () => {
  const index = [dir('/loc/A'), dir('/loc/A/B')];
  for (const excluded of ['/loc/A', '/loc/A/']) {
    expect(relPaths(await loadFolders({}, '/loc', index, excluded))).toEqual([
      '',
      'A/B',
    ]);
  }
  expect(relPaths(await loadFolders({}, '/loc', index, '/loc/'))).toEqual([
    'A',
    'A/B',
  ]);
  expect(relPaths(await loadFolders({}, '', [dir('/sub')], ''))).toEqual([
    'sub',
  ]);
});

test('without an index the folders are listed', async () => {
  for (const index of [undefined, []]) {
    const location = listed(
      {
        '/loc': [
          dir('/loc/A'),
          dir('/loc/.ts'),
          dir('/loc/.git'),
          dir('/loc/locked'),
          file('/loc/a.txt'),
        ],
        '/loc/A': [dir('/loc/A/B')],
        '/loc/A/B': [],
      },
      '/loc',
      { '/loc/A': 'Invoices', '/loc/A/B': 'not loaded' },
    );
    expect(await loadFolders(location, '/loc', index, 'x')).toEqual([
      { path: '/loc', relPath: '' },
      { path: '/loc/A', relPath: 'A', description: 'Invoices' },
      { path: '/loc/locked', relPath: 'locked' },
      { path: '/loc/A/B', relPath: 'A/B' },
    ]);
    expect(location.calls.list[0]).toEqual(['/loc', [], ['**/node_modules']]);
    expect(location.calls.meta).toEqual(['/loc/A', '/loc/locked']);
  }
});

test('the excluded folder is listed, but not returned', async () => {
  const location = listed({
    '/loc': [dir('/loc/A')],
    '/loc/A': [dir('/loc/A/B')],
    '/loc/A/B': [],
  });
  expect(
    relPaths(await loadFolders(location, '/loc', undefined, '/loc/A/')),
  ).toEqual(['', 'A/B']);
});

test('the listing stops at a depth of 5', async () => {
  const location = listed((path) => [dir(path + '/d')]);
  const folders = await loadFolders(location, '/loc', undefined, 'x');
  expect(folders).toHaveLength(6);
  expect(folders[5].relPath).toBe('d/d/d/d/d');
  expect(location.calls.list).toHaveLength(5);
});

test('at most 1000 folders, 4 listed at a time', async () => {
  const location = listed((path) =>
    Array.from({ length: 40 }, (_, i) => dir(path + '/d' + i)),
  );
  const folders = await loadFolders(location, '/loc', undefined, 'x');
  expect(folders).toHaveLength(1000);
  expect(location.calls.maxRunning).toBe(4);
  // no further listing after enough folders were found
  expect(location.calls.list.length).toBeLessThan(30);
});

test('a location which cannot be listed has only its root', async () => {
  expect(await loadFolders(listed({}), '/loc', undefined, 'x')).toEqual([
    { path: '/loc', relPath: '' },
  ]);
  expect(await loadFolders(listed({}), '/loc', undefined, '/loc')).toEqual([]);
});

test('a relative location path: the given root path counts', async () => {
  const expected = [
    { path: '/app/data', relPath: '' },
    { path: '/app/data/A', relPath: 'A' },
  ];
  const index = [dir('/app/data/A')];
  expect(
    await loadFolders(listed({}, './data'), '/app/data', index, 'x'),
  ).toEqual(expected);

  const location = listed(
    { '/app/data': [dir('/app/data/A')], '/app/data/A': [] },
    './data',
  );
  expect(await loadFolders(location, '/app/data', undefined, 'x')).toEqual(
    expected,
  );
  expect(location.calls.list[0][0]).toBe('/app/data');
});
