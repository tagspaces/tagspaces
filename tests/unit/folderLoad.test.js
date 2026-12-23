const { test, expect } = require('@playwright/test');
const objectStore = require('@tagspaces/tagspaces-common-aws3/io-objectstore');
const { loadFolder, loadS3MetaFile } = require('-/utils/folderLoad');
const { startFakeS3 } = require('./helpers/fakeS3');

const file = { name: 'a.txt', path: 'dir/a.txt', isFile: true };

function deferred() {
  const result = {};
  result.promise = new Promise((resolve, reject) => {
    Object.assign(result, { resolve, reject });
  });
  return result;
}

/** A location that records its calls; every answer can be overwritten */
function stubLocation(answers = {}) {
  const calls = [];
  const answer = (name, value) => () => {
    calls.push(name);
    return name in answers ? answers[name]() : Promise.resolve(value);
  };
  return {
    calls,
    listDirectoryPromise: answer('list', [file]),
    loadDirMetaFile: answer('meta', { id: '1' }),
    listMetaDirectoryPromise: answer('metaListing', [{ path: 'tsm.json' }]),
    checkDirExist: answer('exist', true),
  };
}

test.describe('loadFolder', () => {
  test('starts the listing, tsm.json and .ts listing without waiting for each other', async () => {
    const never = () => new Promise(() => {});
    const location = stubLocation({
      list: never,
      meta: never,
      metaListing: never,
    });

    loadFolder(location, 'dir');

    expect(location.calls.sort()).toEqual(['list', 'meta', 'metaListing']);
  });

  test('does not call checkDirExist when the listing has entries', async () => {
    const location = stubLocation();

    const result = await loadFolder(location, 'dir');

    expect(result).toMatchObject({
      exists: true,
      entries: [file],
      meta: { id: '1' },
    });
    expect(location.calls).not.toContain('exist');
  });

  [true, false].forEach((exists) => {
    test(`empty listing: exists follows checkDirExist (${exists})`, async () => {
      const location = stubLocation({
        list: () => Promise.resolve([]),
        exist: () => Promise.resolve(exists),
      });
      expect(await loadFolder(location, 'dir')).toMatchObject({
        exists,
        entries: [],
      });
    });
  });

  test('resolves before metaListing settles', async () => {
    const metaListing = deferred();
    const location = stubLocation({ metaListing: () => metaListing.promise });

    const result = await loadFolder(location, 'dir');
    metaListing.resolve([{ path: 'tst.jpg' }]);

    expect(await result.metaListing).toEqual([{ path: 'tst.jpg' }]);
  });

  test('a failing tsm.json read gives meta undefined and keeps the entries', async () => {
    const location = stubLocation({
      meta: () => Promise.reject(new Error('AccessDenied')),
    });
    const result = await loadFolder(location, 'dir');
    expect(result.meta).toBeUndefined();
    expect(result.entries).toEqual([file]);
  });

  test('a failing .ts listing is unknown, not empty', async () => {
    const location = stubLocation({
      metaListing: () => Promise.reject(new Error('SlowDown')),
    });
    const result = await loadFolder(location, 'dir');
    expect(await result.metaListing).toBeUndefined();
  });

  test('a failing listing rejects', async () => {
    const location = stubLocation({
      list: () => Promise.reject(new Error('AccessDenied')),
    });
    await expect(loadFolder(location, 'dir')).rejects.toThrow('AccessDenied');
  });

  test('does not read the metadata of a .ts folder', async () => {
    const location = stubLocation();
    await loadFolder(location, 'dir/.ts', {}, false);
    expect(location.calls).toEqual(['list']);
  });
});

test.describe('loadFolder on S3', () => {
  const encryptionKey = 'k'.repeat(32);
  let s3;

  test.beforeEach(async () => {
    s3 = await startFakeS3();
    s3.store.set('a/file.txt', 'x');
    s3.store.set('a/.ts/tsm.json', '{"id":"1","color":"red"}');
  });

  test.afterEach(() => s3.close());

  /** What CommonLocation does for S3; the class itself needs the app bundle */
  function createLocation(key) {
    const param = (path) => ({
      path,
      bucketName: s3.location.bucketName,
      location: s3.location,
    });
    return {
      listDirectoryPromise: (path, ...args) =>
        objectStore.listDirectoryPromise(param(path), ...args),
      listMetaDirectoryPromise: (path) =>
        objectStore.listMetaDirectoryPromise(param(path)),
      loadDirMetaFile: async (path) => {
        const content = await loadS3MetaFile(
          objectStore,
          param(path + '/.ts/tsm.json'),
          key,
        );
        return content && JSON.parse(content);
      },
    };
  }

  test('opening a folder with entries sends exactly three requests', async () => {
    const result = await loadFolder(createLocation(), 'a', {});
    await result.metaListing;

    expect(result.exists).toBe(true);
    expect(result.meta).toMatchObject({ id: '1', color: 'red' });
    expect(result.entries.map((e) => e.name)).toContain('file.txt');
    expect([...s3.log].sort()).toEqual([
      'GET a/.ts/tsm.json',
      'LIST a/',
      'LIST a/.ts/',
    ]);
  });

  test('metadata stored without encryption is read in an encrypted location', async () => {
    s3.failWhen((op) =>
      op === 'GET a/.ts/tsm.json' &&
      s3.requests.at(-1).headers[
        'x-amz-server-side-encryption-customer-algorithm'
      ]
        ? 400
        : undefined,
    );
    const { meta } = await loadFolder(createLocation(encryptionKey), 'a');
    expect(meta).toMatchObject({ id: '1' });
  });

  test('a folder without tsm.json has no metadata', async () => {
    s3.store.delete('a/.ts/tsm.json');
    const { exists, meta } = await loadFolder(createLocation(), 'a');
    expect(exists).toBe(true);
    expect(meta).toBeUndefined();
  });
});
