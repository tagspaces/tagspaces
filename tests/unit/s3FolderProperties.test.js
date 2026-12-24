const { test, expect } = require('@playwright/test');
const objectStore = require('@tagspaces/tagspaces-common-aws3/io-objectstore');
const { startFakeS3 } = require('./helpers/fakeS3');

// Paths of folders often come without the trailing slash. A folder taken for a
// file gets its metadata stored in `.ts/<name>.json`, where nobody looks for it.
[
  { name: 'S3 server with exact keys', folderBased: false },
  { name: 'S3 server which keeps folders in a file system', folderBased: true },
].forEach(({ name, folderBased }) => {
  test.describe(name, () => {
    let s3;

    test.beforeEach(async () => {
      s3 = await startFakeS3({ folderBased });
    });

    test.afterEach(async () => {
      await s3.close();
    });

    const getProperties = (path) =>
      objectStore.getPropertiesPromise({
        path,
        bucketName: s3.location.bucketName,
        location: s3.location,
      });

    test('a folder created in the app is a folder', async () => {
      await objectStore.createDirectoryPromise({
        path: 'board/column',
        bucketName: s3.location.bucketName,
        location: s3.location,
      });

      for (const path of ['board/column', '/board/column', 'board/column/']) {
        expect(await getProperties(path)).toEqual(
          expect.objectContaining({ name: 'column', isFile: false }),
        );
      }
    });

    test('a folder without a marker object is a folder', async () => {
      s3.store.set('board/column/card.md', 'text');

      expect(await getProperties('board/column')).toEqual(
        expect.objectContaining({ name: 'column', isFile: false }),
      );
    });

    test('files are files, also empty ones and without extension', async () => {
      s3.store.set('board/card.md', 'text');
      s3.store.set('board/LICENSE', '');

      expect(await getProperties('board/card.md')).toEqual(
        expect.objectContaining({ name: 'card.md', isFile: true, size: 4 }),
      );
      expect(await getProperties('board/LICENSE')).toEqual(
        expect.objectContaining({ name: 'LICENSE', isFile: true, size: 0 }),
      );
    });

    test('nothing is found for a missing path', async () => {
      expect(await getProperties('board/missing')).toBe(false);
    });
  });
});
