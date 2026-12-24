import { describe, expect, test } from '@playwright/test';
import path from 'path';
import { pathToFileURL } from 'url';

import { getPathFromArgs } from '../../src/main/startup-args';

const posix = (args, cwd = '/home/me') =>
  getPathFromArgs(['/opt/tagspaces', ...args], cwd, undefined, path.posix);
const win = (args, cwd = 'C:\\Users\\me') =>
  getPathFromArgs(['C:\\TagSpaces.exe', ...args], cwd, undefined, path.win32);

describe('getPathFromArgs', () => {
  test('returns undefined when the app is started without a file', () => {
    expect(posix([])).toBeUndefined();
    expect(win([])).toBeUndefined();
  });

  for (const target of ['/a/b.md', '/a/b.pdf', '/a/folder', '/a/50%25 #1.md']) {
    test(`returns the absolute path ${target}`, () => {
      expect(posix([target])).toBe(target);
    });
  }

  test('returns an absolute Windows path', () => {
    expect(win(['D:\\docs\\a.pdf'])).toBe('D:\\docs\\a.pdf');
    expect(win(['\\\\server\\share\\a.md'])).toBe('\\\\server\\share\\a.md');
  });

  test('ignores command line switches', () => {
    expect(posix(['--no-sandbox'])).toBeUndefined();
    expect(posix(['-d', '--ozone-platform=wayland'])).toBeUndefined();
    expect(posix(['/a/b.md', '--no-sandbox'])).toBe('/a/b.md');
    expect(posix(['--no-sandbox', '/a/b.md'])).toBe('/a/b.md');
  });

  test('resolves relative paths against the working directory', () => {
    expect(posix(['notes.md'])).toBe('/home/me/notes.md');
    expect(posix(['./notes.md'])).toBe('/home/me/notes.md');
    expect(posix(['../you/notes.md'])).toBe('/home/you/notes.md');
    expect(win(['.\\notes.md'])).toBe('C:\\Users\\me\\notes.md');
  });

  test('converts file:// urls, as passed by Linux file managers', () => {
    const filePath = path.resolve('/a/b c.md');
    const { href } = pathToFileURL(filePath);
    expect(href).toContain('b%20c.md');
    expect(getPathFromArgs(['tagspaces', href], '/home/me')).toBe(filePath);
  });

  test('ignores other urls', () => {
    expect(posix(['data:,'])).toBeUndefined();
    expect(posix(['https://example.com/a.md'])).toBeUndefined();
    expect(posix(['file://%zz'])).toBeUndefined();
  });

  test('ignores the arguments used to start the app in development', () => {
    expect(posix(['.'])).toBeUndefined();
    expect(posix(['./dist/main/main.prod.js'])).toBeUndefined();
    expect(
      posix(['--require', '/x/node_modules/electronmon/src/hook.js', '.']),
    ).toBeUndefined();
    expect(posix([''])).toBeUndefined();
  });

  test('ignores the script the app was started with', () => {
    const entry = '/repo/dist/main/main.js';
    const get = (args) =>
      getPathFromArgs(['electron', ...args], '/repo', entry, path.posix);
    expect(get([entry, '--no-sandbox'])).toBeUndefined();
    expect(get(['./dist/main/main.js'])).toBeUndefined();
    expect(get([entry, '/a/main.js'])).toBe('/a/main.js');
  });
});
