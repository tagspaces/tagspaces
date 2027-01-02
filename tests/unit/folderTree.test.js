/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
require('./helpers/rendererEnv');
const { test, expect } = require('@playwright/test');
const {
  canExpand,
  findFolder,
  getFolderId,
  getSubFolderInfo,
  getVisibleFolders,
  isDirectlyIn,
  setSubFolders,
} = require('-/utils/folderTree');

const dir = (path, children) => ({
  path,
  name: path.split(/[\\/]/).filter(Boolean).pop(),
  isFile: false,
  children,
});

test.describe('folder tree', () => {
  test('only a folder known to be empty cannot be expanded', () => {
    expect(canExpand(dir('/loc/a'))).toBe(true);
    expect(canExpand(dir('/loc/a', [dir('/loc/a/b')]))).toBe(true);
    expect(canExpand(dir('/loc/a', []))).toBe(false);
  });

  test('finds folders on every level, with and without a trailing slash', () => {
    const tree = [dir('a/', [dir('a/b/', [dir('a/b/c/')])]), dir('ab/')];
    expect(findFolder(tree, getFolderId('a/b/c'))?.name).toBe('c');
    expect(findFolder(tree, getFolderId('ab/'))?.name).toBe('ab');
    expect(findFolder(tree, 'x')).toBeUndefined();
    expect(findFolder(undefined, 'a')).toBeUndefined();
  });

  test('sets the subfolders of a nested folder only', () => {
    const other = dir('/loc/other', []);
    const tree = [dir('/loc/a', [dir('/loc/a/b')]), other];
    const updated = setSubFolders(tree, '/loc/a/b', [dir('/loc/a/b/c')]);
    expect(findFolder(updated, '/loc/a/b/c')).toBeDefined();
    expect(updated[1]).toBe(other);
    // the state of React is not changed in place
    expect(findFolder(tree, '/loc/a/b/c')).toBeUndefined();
  });

  test('a folder which is not in the tree changes nothing', () => {
    const tree = [dir('/loc/a', [])];
    expect(setSubFolders(tree, '/loc/gone', [dir('/loc/gone/x')])).toBe(tree);
  });

  test('loading a folder again keeps what is loaded below it', () => {
    const tree = [
      dir('/loc/a', [dir('/loc/a/b', [dir('/loc/a/b/c')]), dir('/loc/a/gone')]),
    ];
    const updated = setSubFolders(tree, '/loc/a', [
      dir('/loc/a/b'),
      dir('/loc/a/new'),
    ]);
    expect(findFolder(updated, '/loc/a/b/c')).toBeDefined();
    expect(findFolder(updated, '/loc/a/new')).toBeDefined();
    expect(findFolder(updated, '/loc/a/gone')).toBeUndefined();
  });

  test('a loaded folder gets its arrow back if there are new subfolders', () => {
    const tree = [dir('/loc/empty', []), dir('/loc/a', [dir('/loc/a/.ts')])];
    const withInfo = (info) =>
      getVisibleFolders(tree, false, { '/loc/empty': info, '/loc/a': info });
    expect(withInfo('none').map(canExpand)).toEqual([false, false]);
    expect(withInfo('hidden').map(canExpand)).toEqual([false, false]);
    expect(withInfo('visible').map(canExpand)).toEqual([true, true]);
  });

  test('knows which subfolders are loaded', () => {
    expect(getSubFolderInfo([])).toBe('none');
    expect(getSubFolderInfo([dir('/loc/.ts')])).toBe('hidden');
    expect(getSubFolderInfo([dir('/loc/.ts'), dir('/loc/a')])).toBe('visible');
  });

  test('hides the folders with a dot in front of the name on all levels', () => {
    const tree = [
      dir('/loc/.git', []),
      dir('/loc/.ts', []),
      dir('/loc/a.b', [dir('/loc/a.b/.ts'), dir('/loc/a.b/c')]),
      dir('/loc/only-hidden', [dir('/loc/only-hidden/.ts')]),
      dir('/loc/not-loaded'),
    ];
    const visible = getVisibleFolders(tree, false);
    expect(visible.map((f) => f.name)).toEqual([
      'a.b',
      'only-hidden',
      'not-loaded',
    ]);
    expect(visible[0].children.map((f) => f.name)).toEqual(['c']);
    // nothing to see in it, so it has no arrow
    expect(canExpand(visible[1])).toBe(false);
    expect(canExpand(visible[2])).toBe(true);
    expect(getVisibleFolders(tree, true)).toEqual(tree);
  });

  test('a folder with nothing to show has no arrow before it is loaded', () => {
    const tree = [
      dir('/loc/visible'),
      dir('/loc/hidden'),
      dir('/loc/none'),
      dir('/loc/unknown'),
      dir('/loc/unchecked'),
      // what is loaded is newer
      dir('/loc/loaded', [dir('/loc/loaded/none')]),
    ];
    const infos = {
      '/loc/visible': 'visible',
      '/loc/hidden': 'hidden',
      '/loc/none': 'none',
      '/loc/unknown': 'unknown',
      '/loc/loaded': 'none',
      '/loc/loaded/none': 'none',
    };
    const withArrow = (folders) =>
      folders.filter(canExpand).map((folder) => folder.name);
    const visible = getVisibleFolders(tree, false, infos);
    expect(withArrow(visible)).toEqual([
      'visible',
      'unknown',
      'unchecked',
      'loaded',
    ]);
    expect(withArrow(visible[5].children)).toEqual([]);
    expect(withArrow(getVisibleFolders(tree, true, infos))).toContain('hidden');
  });

  test('recognizes the direct entries of a folder', () => {
    expect(isDirectlyIn('/loc/a/b', '/loc/a')).toBe(true);
    expect(isDirectlyIn('/loc/a/b/c', '/loc/a')).toBe(false);
    expect(isDirectlyIn('/loc/ab/c', '/loc/a')).toBe(false);
    expect(isDirectlyIn('C:\\loc\\a\\b', 'C:\\loc\\a\\')).toBe(true);
    expect(isDirectlyIn('a/b/', 'a/')).toBe(true);
    // the root of a bucket
    expect(isDirectlyIn('a/', '')).toBe(true);
    expect(isDirectlyIn('a/b/', '')).toBe(false);
  });
});
