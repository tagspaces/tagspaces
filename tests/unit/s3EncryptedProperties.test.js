const { test, expect } = require('@playwright/test');
const objectStore = require('@tagspaces/tagspaces-common-aws3/io-objectstore');
const { startFakeS3 } = require('./helpers/fakeS3');

const KEY = 'a'.repeat(32);
const OTHER_KEY = 'b'.repeat(32);
const KEY_HEADER = 'x-amz-server-side-encryption-customer-key';

// A file which cannot be read with the given key was reported as a folder and
// stored like that in the search index.
test.describe('properties of encrypted S3 files', () => {
  let s3;
  let keys;

  test.beforeEach(async () => {
    s3 = await startFakeS3();
    keys = new Map();
    // S3 answers with 400 if a key is missing or not expected, with 403 if it
    // is the wrong one
    s3.failWhen((op, headers) => {
      const [method, path] = op.split(' ');
      if (method !== 'HEAD' || !s3.store.has(path)) {
        return undefined;
      }
      const stored = keys.get(path);
      const sent = headers[KEY_HEADER];
      if (!stored !== !sent) {
        return 400;
      }
      return stored && btoa(stored) !== sent ? 403 : undefined;
    });
  });

  test.afterEach(async () => {
    await s3.close();
  });

  function addObject(path, key) {
    s3.store.set(path, 'content');
    if (key) {
      keys.set(path, key);
    }
  }

  const getProperties = (path, encryptionKey) =>
    objectStore.getPropertiesPromise({
      path,
      bucketName: s3.location.bucketName,
      location: s3.location,
      ...(encryptionKey && { encryptionKey }),
    });

  test('a file is a file with the right key', async () => {
    addObject('a/photo.jpg', KEY);

    expect(await getProperties('a/photo.jpg', KEY)).toEqual(
      expect.objectContaining({ name: 'photo.jpg', isFile: true }),
    );
  });

  [
    { name: 'an encrypted file without a key', stored: KEY, sent: undefined },
    { name: 'an encrypted file with a wrong key', stored: KEY, sent: OTHER_KEY },
    { name: 'a not encrypted file with a key', stored: undefined, sent: KEY },
  ].forEach(({ name, stored, sent }) => {
    test(`${name} is not a folder`, async () => {
      addObject('a/photo.jpg', stored);
      addObject('a/photo.jpg.bak', stored);

      expect(await getProperties('/a/photo.jpg', sent)).toBe(true);
    });
  });

  test('a folder stays a folder if its marker is not readable', async () => {
    addObject('a/album/', KEY);

    for (const path of ['a/album', 'a/album/']) {
      expect(await getProperties(path, OTHER_KEY)).toEqual(
        expect.objectContaining({ name: 'album', isFile: false }),
      );
    }
  });

  test('a missing file is not found', async () => {
    expect(await getProperties('a/missing.jpg', KEY)).toBe(false);
  });
});
