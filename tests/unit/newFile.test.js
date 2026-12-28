import { describe, expect, test } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { isExistingFile, saveNewFile } from '../../src/main/newFile';

const bytes = (text) => new TextEncoder().encode(text);

describe('saving new files', () => {
  let root;
  const read = (relPath) => fs.readFileSync(path.join(root, relPath), 'utf8');

  test.beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-new-file-'));
  });
  test.afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('creates the file with its folders', async () => {
    expect(await isExistingFile(root, 'x/y/a.txt')).toBe(false);
    expect(await saveNewFile(root, 'x/y/a.txt', bytes('hello'))).toBe(true);
    expect(read('x/y/a.txt')).toBe('hello');
    expect(await isExistingFile(root, 'x/y/a.txt')).toBe(true);
  });

  test('saves an empty file', async () => {
    expect(await saveNewFile(root, 'a.txt', bytes(''))).toBe(true);
    expect(read('a.txt')).toBe('');
  });

  test('never overwrites a file, also not if saved at the same time', async () => {
    fs.writeFileSync(path.join(root, 'a.txt'), 'mine');
    expect(await saveNewFile(root, 'a.txt', bytes('new'))).toBe(false);
    expect(read('a.txt')).toBe('mine');

    const results = await Promise.all(
      ['1', '2', '3'].map((text) => saveNewFile(root, 'b.txt', bytes(text))),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(read('b.txt')).toHaveLength(1);
  });

  test('rejects if there is a folder with this name', async () => {
    fs.mkdirSync(path.join(root, 'a'));
    await expect(isExistingFile(root, 'a')).rejects.toThrow();
    await expect(saveNewFile(root, 'a', bytes('x'))).rejects.toThrow();
    expect(fs.statSync(path.join(root, 'a')).isDirectory()).toBe(true);
  });

  test('a file differing only in upper and lower case is not the same', async () => {
    fs.writeFileSync(path.join(root, 'Report.txt'), 'mine');
    const isCaseSensitive = !fs.existsSync(path.join(root, 'report.txt'));
    if (isCaseSensitive) {
      expect(await saveNewFile(root, 'report.txt', bytes('x'))).toBe(true);
    } else {
      await expect(isExistingFile(root, 'report.txt')).rejects.toThrow();
      await expect(
        saveNewFile(root, 'report.txt', bytes('x')),
      ).rejects.toThrow();
    }
    expect(read('Report.txt')).toBe('mine');
  });

  test('refuses to leave the folder', async () => {
    const outside = path.basename(root) + '-outside.txt';
    for (const relPath of ['../' + outside, 'x/../../' + outside, '', '.']) {
      await expect(saveNewFile(root, relPath, bytes('x'))).rejects.toThrow();
      await expect(isExistingFile(root, relPath)).rejects.toThrow();
    }
    expect(fs.existsSync(path.join(root, '..', outside))).toBe(false);
  });

  test('does not leave a part of a file behind', async () => {
    // not possible to write, but only after the file is created
    await expect(saveNewFile(root, 'a.txt', { wrong: 1 })).rejects.toThrow();
    expect(fs.readdirSync(root)).toEqual([]);
  });

  test('tells about a new metadata folder, so it can be hidden', async () => {
    const created = [];
    const onMetaFolder = async (dir) => created.push(dir);
    await saveNewFile(root, 'x/.ts/a.json', bytes('{}'), onMetaFolder);
    await saveNewFile(root, 'x/.ts/b.json', bytes('{}'), onMetaFolder);
    await saveNewFile(root, 'x/a', bytes('a'), onMetaFolder);
    expect(created).toEqual([path.join(root, 'x', '.ts')]);
  });
});
