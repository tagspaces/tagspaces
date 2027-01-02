import { describe, expect, test } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { getSubFolderInfos } from '../../src/main/subFolders';

const isWin = process.platform === 'win32';

describe('which folders have subfolders', () => {
  let root;
  const abs = (relPath) => path.join(root, relPath);
  const mkdir = (relPath) => fs.mkdirSync(abs(relPath), { recursive: true });
  const write = (relPath) => {
    mkdir(path.dirname(relPath));
    fs.writeFileSync(abs(relPath), '');
  };
  const check = async (...names) => getSubFolderInfos(names.map(abs));

  test.beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-sub-folders-'));
  });
  test.afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('tells visible, only hidden and no subfolders apart, in order', async () => {
    mkdir('empty');
    write('files/a.txt');
    write('files/.dotfile');
    write('files/._junk');
    mkdir('hidden/.ts');
    mkdir('hidden/.git');
    mkdir('both/.ts');
    mkdir('both/sub');
    expect(await check('both', 'empty', 'files', 'hidden')).toEqual([
      'visible',
      'none',
      'none',
      'hidden',
    ]);
    expect(await check()).toEqual([]);
  });

  test('checks more folders than at the same time', async () => {
    const names = Array.from({ length: 50 }, (_, i) => 'f' + i);
    names.forEach((name, i) => mkdir(i % 2 ? name + '/sub' : name));
    expect(await check(...names)).toEqual(
      names.map((_, i) => (i % 2 ? 'visible' : 'none')),
    );
  });

  test('every link counts as a folder, and is not followed', async () => {
    test.skip(isWin, 'links need extra rights');
    write('target/a.txt');
    mkdir('toFolder');
    fs.symlinkSync(abs('target'), abs('toFolder/link'));
    mkdir('toFile');
    fs.symlinkSync(abs('target/a.txt'), abs('toFile/link'));
    mkdir('broken');
    fs.symlinkSync(abs('gone'), abs('broken/link'));
    mkdir('hidden');
    fs.symlinkSync(abs('target'), abs('hidden/.link'));

    // on Windows, following a link to a network share signs in on its server
    const followed = [];
    const original = {};
    ['stat', 'realpath', 'readlink', 'access', 'open'].forEach((name) => {
      original[name] = fs.promises[name];
      fs.promises[name] = (...args) => {
        followed.push(name + ' ' + args[0]);
        return original[name].apply(fs.promises, args);
      };
    });
    try {
      expect(await check('toFolder', 'toFile', 'broken', 'hidden')).toEqual([
        'visible',
        'visible',
        'visible',
        'hidden',
      ]);
    } finally {
      Object.assign(fs.promises, original);
    }
    expect(followed).toEqual([]);
  });

  test('a listed folder can be a link itself', async () => {
    test.skip(isWin, 'links need extra rights');
    mkdir('target/sub');
    mkdir('empty');
    fs.symlinkSync(abs('target'), abs('link'));
    fs.symlinkSync(abs('empty'), abs('emptyLink'));
    expect(await check('link', 'emptyLink')).toEqual(['visible', 'none']);
  });

  test('a folder which cannot be read is unknown, the others are not affected', async () => {
    mkdir('a/sub');
    write('file.txt');
    expect(await check('gone', 'a', 'file.txt')).toEqual([
      'unknown',
      'visible',
      'unknown',
    ]);
  });
});
