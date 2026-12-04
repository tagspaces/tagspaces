import { describe, expect, test } from '@playwright/test';

import { requestUrlToFilesystemPath } from '../../src/main/protocol-utils';
import { encodeLocalPathForUrl, mediaUrlToPath } from '-/utils/mediaUrl';

const isWindows = process.platform === 'win32';
const scheme = 'tsfile';

describe('encodeLocalPathForUrl', () => {
  test('escapes % and # and leaves everything else alone', () => {
    expect(encodeLocalPathForUrl('/a/50%off.jpg')).toBe('/a/50%25off.jpg');
    expect(encodeLocalPathForUrl('/a/x#1.jpg')).toBe('/a/x%231.jpg');
    expect(encodeLocalPathForUrl('/a/100%#.jpg')).toBe('/a/100%25%23.jpg');
    expect(encodeLocalPathForUrl('/a b/[t] (1) ü.jpg')).toBe(
      '/a b/[t] (1) ü.jpg',
    );
  });

  test('handles empty input', () => {
    expect(encodeLocalPathForUrl('')).toBe('');
    expect(encodeLocalPathForUrl(undefined)).toBe(undefined);
  });
});

describe('thumbnail URL for names containing %', () => {
  // The exact failure reported: a thumbnail of `50%off.jpg` lives at
  // `.ts/50%off.jpg.jpg`. Embedded raw into a tsfile:// URL, `%of` is a
  // malformed escape and the protocol handler throws instead of serving it.
  const paths = [
    '/Users/me/pics/.ts/50%off.jpg.jpg', // malformed escape
    '/Users/me/pics/.ts/100%.jpg.jpg', // trailing %
    '/Users/me/pics/.ts/100%25.jpg.jpg', // valid escape -> wrong file if raw
    '/Users/me/50% done/.ts/photo.jpg.jpg', // % in a folder name
    '/Users/me/pics/.ts/a#b %20 [x].jpg.jpg', // # and literal %20
  ];

  for (const fsPath of paths) {
    test(`protocol handler resolves ${fsPath}`, () => {
      if (isWindows) return;
      const url = scheme + '://' + encodeLocalPathForUrl(fsPath);
      expect(requestUrlToFilesystemPath(url, scheme)).toBe(fsPath);
      // with the cache-busting suffix getThumbPath appends
      expect(requestUrlToFilesystemPath(url + '?1700000000', scheme)).toBe(
        fsPath,
      );
    });

    test(`mediaUrlToPath round-trips ${fsPath}`, () => {
      expect(mediaUrlToPath(scheme + '://' + encodeLocalPathForUrl(fsPath))).toBe(
        fsPath,
      );
    });
  }

  test('the raw (unescaped) URL is what used to break', () => {
    if (isWindows) return;
    expect(() =>
      requestUrlToFilesystemPath(
        'tsfile:///Users/me/pics/.ts/50%off.jpg.jpg',
        scheme,
      ),
    ).toThrow();
  });
});

describe('mediaUrlToPath', () => {
  test('returns non-tsfile values unchanged', () => {
    expect(mediaUrlToPath('/Users/me/.ts/50%off.jpg.jpg')).toBe(
      '/Users/me/.ts/50%off.jpg.jpg',
    );
    expect(mediaUrlToPath('folder/.ts/a%20b.jpg')).toBe('folder/.ts/a%20b.jpg');
    expect(mediaUrlToPath('https://host/a.jpg?Signature=x%2F')).toBe(
      'https://host/a.jpg?Signature=x%2F',
    );
    expect(mediaUrlToPath(undefined)).toBe(undefined);
  });

  test('Windows drive path drops the slash before the drive letter', () => {
    expect(mediaUrlToPath('tsfile:///C:/Users/me/.ts/50%25.jpg.jpg')).toBe(
      'C:/Users/me/.ts/50%.jpg.jpg',
    );
  });

  test('UNC path restores the leading //', () => {
    expect(mediaUrlToPath('tsfile://server/share/.ts/a.jpg')).toBe(
      '//server/share/.ts/a.jpg',
    );
  });

  test('a stray raw % does not throw', () => {
    expect(mediaUrlToPath('tsfile:///tmp/50%off.jpg')).toBe('/tmp/50%off.jpg');
  });
});
