const { test, expect } = require('@playwright/test');
const { createImageUrlLoader } = require('-/utils/useImageUrlLoader');

test.describe('createImageUrlLoader', () => {
  let revoked;
  let shown;
  let loader;
  const show = (url) => shown.push(url);

  test.beforeEach(() => {
    revoked = [];
    shown = [];
    loader = createImageUrlLoader((url) => revoked.push(url));
  });

  test('revokes a blob: URL after the next one is shown', async () => {
    await loader.load(Promise.resolve('blob:1'), show);
    expect(revoked).toEqual([]);
    await loader.load(Promise.resolve('blob:2'), show);
    expect(shown).toEqual(['blob:1', 'blob:2']);
    expect(revoked).toEqual(['blob:1']);
  });

  test('a late result is revoked and not shown', async () => {
    let resolveSlow;
    const slow = loader.load(
      new Promise((resolve) => {
        resolveSlow = resolve;
      }),
      show,
    );
    await loader.load(Promise.resolve('blob:fast'), show);
    resolveSlow('blob:slow');
    await slow;
    expect(shown).toEqual(['blob:fast']);
    expect(revoked).toEqual(['blob:slow']);
  });

  test('dispose revokes the shown URL and one that is still loading', async () => {
    await loader.load(Promise.resolve('blob:1'), show);
    const loading = loader.load(Promise.resolve('blob:2'), show);
    loader.dispose();
    await loading;
    expect(shown).toEqual(['blob:1']);
    expect(revoked).toEqual(['blob:1', 'blob:2']);
  });

  test('other URLs are not revoked, a failed load shows no image', async () => {
    await loader.load(Promise.resolve('https://s3/a.jpg'), show);
    await loader.load(Promise.reject(new Error('offline')), show);
    expect(shown).toEqual(['https://s3/a.jpg', undefined]);
    expect(revoked).toEqual([]);
  });
});
