import { describe, expect, test } from '@playwright/test';

import {
  buildAppWindowUrl,
  isExternalUrlAllowed,
  isHttpUrl,
} from '../../src/main/url-utils';

describe('isExternalUrlAllowed', () => {
  for (const url of [
    'https://www.tagspaces.org/a?b=c#d',
    'http://localhost:8080',
    'HTTPS://EXAMPLE.COM',
    'mailto:someone@example.com',
    'tel:+4912345',
  ]) {
    test(`allows ${url}`, () => {
      expect(isExternalUrlAllowed(url)).toBe(true);
    });
  }

  for (const url of [
    // What a scheme-less `//host/share/x.exe` link resolves to on a file:// page
    'file://attacker.example/share/x.exe',
    'file:///System/Applications/Calculator.app',
    'ms-msdt:/id',
    'search-ms:query=x',
    'smb://attacker.example/share',
    'javascript:alert(1)',
    'data:text/html,x',
    'java\nscript:alert(1)',
    'ts://?tslid=1',
    'about:blank',
    'not a url',
    '',
    undefined,
    null,
    { toString: () => 'https://example.com' },
  ]) {
    test(`refuses ${JSON.stringify(url)}`, () => {
      expect(isExternalUrlAllowed(url)).toBe(false);
    });
  }
});

describe('isHttpUrl', () => {
  test('allows http and https', () => {
    expect(isHttpUrl('https://tile.openstreetmap.org/1/2/3.png')).toBe(true);
    expect(isHttpUrl('http://localhost/1/2/3.png')).toBe(true);
  });

  test('refuses file, other schemes and junk', () => {
    expect(isHttpUrl('file:///etc/passwd')).toBe(false);
    expect(isHttpUrl('mailto:a@example.com')).toBe(false);
    expect(isHttpUrl('/etc/passwd')).toBe(false);
    expect(isHttpUrl(undefined)).toBe(false);
  });
});

describe('buildAppWindowUrl', () => {
  const appUrl = 'file:///Applications/TagSpaces.app/dist/renderer/index.html';

  test('returns the app page when no url is requested', () => {
    expect(buildAppWindowUrl(appUrl)).toBe(appUrl);
    expect(buildAppWindowUrl(appUrl, '')).toBe(appUrl);
  });

  test('keeps the query and hash of an app link', () => {
    expect(
      buildAppWindowUrl(appUrl, `${appUrl}?tslid=1&tsepath=a%20b%26c.md#top`),
    ).toBe(`${appUrl}?tslid=1&tsepath=a%20b%26c.md#top`);
  });

  test('never loads another origin', () => {
    expect(buildAppWindowUrl(appUrl, 'https://attacker.example/x?tslid=1')).toBe(
      `${appUrl}?tslid=1`,
    );
  });

  test('never loads another local document', () => {
    expect(buildAppWindowUrl(appUrl, 'file:///tmp/evil.html')).toBe(appUrl);
    expect(buildAppWindowUrl(appUrl, `${appUrl}/../evil.html`)).toBe(appUrl);
  });

  test('drops the payload of data: and javascript: urls', () => {
    expect(buildAppWindowUrl(appUrl, 'data:text/html,<b>x</b>')).toBe(appUrl);
    expect(buildAppWindowUrl(appUrl, 'javascript:alert(1)')).toBe(appUrl);
  });

  test('falls back to the app page for junk', () => {
    expect(buildAppWindowUrl(appUrl, 'not a url')).toBe(appUrl);
    expect(buildAppWindowUrl(appUrl, 42)).toBe(appUrl);
    expect(buildAppWindowUrl(appUrl, { href: 'https://x.example' })).toBe(
      appUrl,
    );
  });

  test('works when the install path has spaces', () => {
    // resolveHtmlPath leaves spaces raw, window.location.href encodes them
    const raw = 'file:///C:/Program Files/TagSpaces/index.html';
    expect(
      buildAppWindowUrl(
        raw,
        'file:///C:/Program%20Files/TagSpaces/index.html?tslid=1',
      ),
    ).toBe(`${raw}?tslid=1`);
  });

  test('works with the dev server', () => {
    const dev = 'http://localhost:1212/index.html';
    expect(buildAppWindowUrl(dev, `${dev}?cmdopen=%2Ftmp%2Fa.md`)).toBe(
      `${dev}?cmdopen=%2Ftmp%2Fa.md`,
    );
  });
});
