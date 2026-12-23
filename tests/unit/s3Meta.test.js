const { test, expect } = require('@playwright/test');
const objectStore = require('@tagspaces/tagspaces-common-aws3/io-objectstore');
const { startFakeS3 } = require('./helpers/fakeS3');

let s3;

test.beforeEach(async () => {
  s3 = await startFakeS3();
});

test.afterEach(async () => {
  await s3.close();
});

function param(path) {
  return { path, bucketName: s3.location.bucketName, location: s3.location };
}

test.describe('S3 metadata reads', () => {
  test('lists all .ts objects beyond 1000', async () => {
    for (let i = 0; i < 600; i += 1) {
      s3.store.set(`big/.ts/${i}.jpg.jpg`, 'x');
      s3.store.set(`big/.ts/${i}.jpg.json`, '{}');
    }
    s3.store.set('big/.ts/tsm.json', '{"id":"1"}');

    const entries = await objectStore.listMetaDirectoryPromise(param('big'));

    expect(entries).toHaveLength(1201);
    expect(entries.map((e) => e.path)).toContain('big/.ts/tsm.json');
  });

  test('lists the .ts objects of the bucket root', async () => {
    s3.store.set('.ts/tsm.json', '{"id":"1"}');

    const entries = await objectStore.listMetaDirectoryPromise(param(''));

    expect(entries.map((e) => e.path)).toEqual(['.ts/tsm.json']);
  });

  test('rejects when the meta listing fails', async () => {
    s3.store.set('a/.ts/tsm.json', '{"id":"1"}');
    s3.failWhen((op) => (op === 'LIST a/.ts/' ? 403 : undefined));

    await expect(
      objectStore.listMetaDirectoryPromise(param('a')),
    ).rejects.toThrow('AccessDenied');
  });

  test('loadMetaFilePromise returns the content of the file', async () => {
    s3.store.set('a/.ts/tsm.json', '{"id":"1"}');

    expect(
      await objectStore.loadMetaFilePromise(param('a/.ts/tsm.json')),
    ).toBe('{"id":"1"}');
  });

  test('loadMetaFilePromise returns undefined only for a missing file', async () => {
    expect(
      await objectStore.loadMetaFilePromise(param('a/.ts/tsm.json')),
    ).toBeUndefined();
  });

  [403, 503].forEach((status) => {
    test(`loadMetaFilePromise rejects on ${status}`, async () => {
      s3.store.set('a/.ts/tsm.json', '{"id":"1"}');
      s3.failWhen((op) => (op === 'GET a/.ts/tsm.json' ? status : undefined));

      await expect(
        objectStore.loadMetaFilePromise(param('a/.ts/tsm.json')),
      ).rejects.toThrow();
    });
  });

  test('listDirectoryPromise with loadMeta still lists files when the meta listing fails', async () => {
    s3.store.set('a/photo.jpg', 'x');
    s3.failWhen((op) => (op === 'LIST a/.ts/' ? 403 : undefined));

    const entries = await objectStore.listDirectoryPromise(param('a'), [
      'loadMeta',
    ]);

    expect(entries.map((e) => e.name)).toEqual(['photo.jpg']);
  });
});
