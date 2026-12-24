const { test, expect } = require('@playwright/test');
const { createUrlCache } = require('-/utils/urlCache');

const DAY = 86400;
const MINUTE = 60 * 1000;

test.describe('createUrlCache', () => {
  let now;
  let cache;

  test.beforeEach(() => {
    now = 1000000;
    cache = createUrlCache(() => now);
  });

  test('returns a stored link until 5 minutes before it expires', () => {
    cache.set('a.jpg', 'url', 900);
    now += 9 * MINUTE;
    expect(cache.get('a.jpg', 900)).toBe('url');
    now += 1 * MINUTE;
    expect(cache.get('a.jpg', 900)).toBeUndefined();
  });

  test('a short-lived link does not answer a request for a longer one', () => {
    cache.set('a.jpg', 'short', 900);
    expect(cache.get('a.jpg', DAY)).toBeUndefined();
    cache.set('a.jpg', 'long', DAY);
    expect(cache.get('a.jpg', 900)).toBe('long');
  });

  test('the leading slash of a path makes no difference', () => {
    cache.set('/a/.ts/tst.jpg', 'url', DAY);
    expect(cache.get('a/.ts/tst.jpg', DAY)).toBe('url');
    cache.delete('/a/.ts/tst.jpg');
    expect(cache.get('a/.ts/tst.jpg', DAY)).toBeUndefined();
  });

  test('a link to another version of the file is not returned', () => {
    cache.set('a.jpg', 'v1', DAY, 1);
    expect(cache.get('a.jpg', DAY, 1)).toBe('v1');
    expect(cache.get('a.jpg', DAY, 2)).toBeUndefined();
    // the caller does not know the version
    expect(cache.get('a.jpg', DAY)).toBe('v1');
  });

  test('every change of a file shortens the validity of its next link', () => {
    expect(cache.getSigningSeconds('a.jpg', DAY)).toBe(DAY);
    cache.delete('/a.jpg');
    expect(cache.getSigningSeconds('a.jpg', DAY)).toBe(DAY - 1);
    cache.delete('a.jpg');
    expect(cache.getSigningSeconds('/a.jpg', DAY)).toBe(DAY - 2);
    expect(cache.getSigningSeconds('b.jpg', DAY)).toBe(DAY);
  });

  test('the validity is shortened by less than a minute', () => {
    for (let i = 0; i < 200; i += 1) {
      cache.delete('a.jpg');
      expect(cache.getSigningSeconds('a.jpg', DAY)).toBeGreaterThan(DAY - 60);
      expect(cache.getSigningSeconds('a.jpg', 30)).toBe(30);
    }
  });

  test('inherited object properties are not links', () => {
    expect(cache.get('constructor', 900)).toBeUndefined();
  });
});
