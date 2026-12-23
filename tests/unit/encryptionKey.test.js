const { test, expect } = require('@playwright/test');
const objectStore = require('@tagspaces/tagspaces-common-aws3/io-objectstore');
const { isValidEncryptionKey } = require('-/utils/encryptionKey');
const { startFakeS3 } = require('./helpers/fakeS3');

const validKey = 'k'.repeat(32);
const invalidKeys = {
  '31 characters': 'k'.repeat(31),
  '33 characters': 'k'.repeat(33),
  '32 characters of 2 bytes': 'ü'.repeat(32),
};
const keyError = 'Encryption key must be exactly 32 bytes';

test.describe('isValidEncryptionKey', () => {
  test('accepts no key and a key of exactly 32 bytes', () => {
    expect(isValidEncryptionKey(undefined)).toBe(true);
    expect(isValidEncryptionKey('')).toBe(true);
    expect(isValidEncryptionKey(validKey)).toBe(true);
    expect(isValidEncryptionKey('ü'.repeat(16))).toBe(true);
  });

  Object.entries(invalidKeys).forEach(([name, key]) => {
    test(`rejects a key of ${name}`, () => {
      expect(isValidEncryptionKey(key)).toBe(false);
    });
  });
});

test.describe('S3 writes with an encryption key', () => {
  let s3;

  test.beforeEach(async () => {
    s3 = await startFakeS3();
    s3.store.set('a/old.txt', 'old');
  });

  test.afterEach(async () => {
    await s3.close();
  });

  function param(path, encryptionKey) {
    return {
      path,
      bucketName: s3.location.bucketName,
      location: s3.location,
      encryptionKey,
    };
  }

  const file = new Blob(['secret']);
  const writes = {
    saveTextFilePromise: (key) =>
      objectStore.saveTextFilePromise(param('a/new.txt', key), 'secret', true),
    saveBinaryFilePromise: (key) =>
      objectStore.saveBinaryFilePromise(
        param('a/new.bin', key),
        new Uint8Array([1]),
        true,
      ),
    uploadFileByMultiPart: (key) =>
      objectStore.uploadFileByMultiPart(
        param('a/new.bin', key),
        file,
        true,
        () => {},
      ),
    createDirectoryPromise: (key) =>
      objectStore.createDirectoryPromise(param('a/dir', key)),
    copyFilePromise: (key) =>
      objectStore.copyFilePromise(param('a/old.txt', key), 'a/new.txt'),
    renameFilePromise: (key) =>
      objectStore.renameFilePromise(param('a/old.txt', key), 'a/new.txt'),
    copyDirectoryPromise: (key) =>
      objectStore.copyDirectoryPromise(param('a', key), 'b'),
    moveDirectoryPromise: (key) =>
      objectStore.moveDirectoryPromise(param('a', key), 'b'),
  };

  Object.entries(writes).forEach(([name, write]) => {
    Object.entries(invalidKeys).forEach(([keyName, key]) => {
      test(`${name} rejects a key of ${keyName} and writes nothing`, async () => {
        await expect(write(key)).rejects.toThrow(keyError);
        expect(s3.log.filter((op) => !/^(HEAD|GET|LIST) /.test(op))).toEqual(
          [],
        );
        expect([...s3.store.keys()]).toEqual(['a/old.txt']);
      });
    });
  });

  ['saveTextFilePromise', 'saveBinaryFilePromise', 'uploadFileByMultiPart']
    .map((name) => [name, writes[name]])
    .forEach(([name, write]) => {
      test(`${name} sends the customer key with the content`, async () => {
        await write(validKey);
        const contentRequests = s3.requests.filter(({ op }) =>
          op.startsWith('PUT '),
        );
        expect(contentRequests.length).toBeGreaterThan(0);
        contentRequests.forEach(({ headers }) => {
          expect(
            headers['x-amz-server-side-encryption-customer-algorithm'],
          ).toBe('AES256');
          expect(headers['x-amz-server-side-encryption-customer-key']).toBe(
            Buffer.from(validKey).toString('base64'),
          );
        });
      });
    });

  test('uploadFileByMultiPart creates the upload with the customer key', async () => {
    await writes.uploadFileByMultiPart(validKey);
    const create = s3.requests.find(({ op }) => op.startsWith('POST '));
    expect(
      create.headers['x-amz-server-side-encryption-customer-algorithm'],
    ).toBe('AES256');
  });

  Object.entries(invalidKeys).forEach(([keyName, key]) => {
    test(`existing plain files stay readable with a key of ${keyName}`, async () => {
      expect(
        await objectStore.loadTextFilePromise(param('a/old.txt', key)),
      ).toBe('old');
      const { headers } = s3.requests.find(({ op }) => op === 'GET a/old.txt');
      expect(
        headers['x-amz-server-side-encryption-customer-key'],
      ).toBeUndefined();
    });
  });
});
