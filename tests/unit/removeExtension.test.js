import { afterEach, beforeEach, describe, expect, test } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';

import {
  removeExternalExtension,
  resolveExternalExtensionDir,
} from '../../src/main/extension-utils';

const root = path.resolve('/profile/tsplugins');

describe('resolveExternalExtensionDir', () => {
  const dirOf = (...parts) => path.join(root, ...parts);

  test('resolves an extension id to its folder', () => {
    expect(resolveExternalExtensionDir(root, '@tagspaces/extensions/foo')).toBe(
      dirOf('@tagspaces', 'extensions', 'foo'),
    );
    expect(
      resolveExternalExtensionDir(root, '@tagspacespro/extensions/foo'),
    ).toBe(dirOf('@tagspacespro', 'extensions', 'foo'));
  });

  test('ignores the build folder suffix', () => {
    for (const suffix of ['/build', '/dist', '/build/web']) {
      expect(
        resolveExternalExtensionDir(root, `@tagspaces/extensions/foo${suffix}`),
      ).toBe(dirOf('@tagspaces', 'extensions', 'foo'));
    }
  });

  test('does not mistake a name starting with "build" for the suffix', () => {
    expect(
      resolveExternalExtensionDir(root, '@tagspaces/extensions/builder-tools'),
    ).toBe(dirOf('@tagspaces', 'extensions', 'builder-tools'));
  });

  for (const id of [
    '../../../../Documents',
    '../../../../Documents/build',
    '..\\..\\Documents',
    '@tagspaces/extensions/..',
    '@tagspaces/extensions/../../../Documents',
    '@tagspaces\\extensions\\..\\..\\..\\Documents',
    '@tagspaces/extensions/foo/../../..',
    // would delete every installed extension
    '@tagspaces/extensions',
    '@tagspaces/extensions/',
    '@tagspaces/extensions//build',
    '@tagspaces/extensions/.',
    // Windows strips trailing dots and spaces from a path segment
    '@tagspaces/extensions/ ',
    '@tagspaces/extensions/ ..',
    '@tagspaces',
    '/build',
    '.',
    '',
    '/etc',
    'C:\\Windows',
    'timeline',
    '@other/extensions/foo',
    '@tagspaces/extensions/foo\0',
    undefined,
    null,
    42,
  ]) {
    test(`refuses ${JSON.stringify(id)}`, () => {
      expect(() => resolveExternalExtensionDir(root, id)).toThrow(
        /Invalid extension id/,
      );
    });
  }
});

describe('removeExternalExtension', () => {
  let tmp;
  let plugins;
  const write = (...parts) => {
    const file = path.join(tmp, ...parts);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'x');
    return file;
  };

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-remove-ext-'));
    plugins = path.join(tmp, 'profile', 'tsplugins');
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  test('deletes only the given extension', async () => {
    const ext = ['profile', 'tsplugins', '@tagspaces', 'extensions'];
    const removed = write(...ext, 'builder-tools', 'build', 'index.html');
    const kept = write(...ext, 'other', 'index.html');

    await removeExternalExtension(
      plugins,
      '@tagspaces/extensions/builder-tools/build',
    );

    expect(fs.existsSync(path.dirname(path.dirname(removed)))).toBe(false);
    expect(fs.existsSync(kept)).toBe(true);
  });

  test('leaves files outside the plugins folder alone', async () => {
    const doc = write('Documents', 'thesis.txt');
    const ext = write(
      'profile',
      'tsplugins',
      '@tagspaces',
      'extensions',
      'foo',
      'index.html',
    );

    await expect(
      removeExternalExtension(plugins, '../../Documents'),
    ).rejects.toThrow(/Invalid extension id/);

    expect(fs.existsSync(doc)).toBe(true);
    expect(fs.existsSync(ext)).toBe(true);
  });

  test('reports a failed delete instead of swallowing it', async () => {
    await expect(
      removeExternalExtension(plugins, '@tagspaces/extensions/missing'),
    ).rejects.toThrow(/ENOENT/);
  });
});
