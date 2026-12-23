const { test, expect } = require('@playwright/test');
const objectStore = require('@tagspaces/tagspaces-common-aws3/io-objectstore');
const { startFakeS3 } = require('./helpers/fakeS3');

let s3;

test.afterEach(async () => {
  await s3.close();
});

function param(path) {
  return { path, bucketName: s3.location.bucketName, location: s3.location };
}

function addFolder(path) {
  s3.store.set(`${path}/`, '');
  s3.store.set(`${path}/.ts/`, '');
  s3.store.set(`${path}/.ts/tsm.json`, '{"id":"1"}');
  s3.store.set(`${path}/a.txt`, 'a');
}

test.describe('S3 folder delete and move', () => {
  test('moves a folder on a server that keeps objects in folders', async () => {
    s3 = await startFakeS3({ folderBased: true });
    addFolder('dir');

    await objectStore.moveDirectoryPromise(param('dir'), 'target/dir');

    const keys = [...s3.store.keys()];
    expect(keys.filter((key) => key.startsWith('dir/'))).toEqual([]);
    expect(s3.store.get('target/dir/a.txt')).toBe('a');
    expect(s3.store.get('target/dir/.ts/tsm.json')).toBe('{"id":"1"}');
  });

  test('rejects and keeps the copy if the source cannot be deleted', async () => {
    s3 = await startFakeS3();
    addFolder('dir');
    s3.failWhen((op) => (op === 'POST ' ? 403 : undefined));

    await expect(
      objectStore.moveDirectoryPromise(param('dir'), 'target/dir'),
    ).rejects.toThrow('AccessDenied');
    expect(s3.store.get('dir/a.txt')).toBe('a');
    expect(s3.store.get('target/dir/a.txt')).toBe('a');
  });

  test('rejects if single objects of the folder are not deleted', async () => {
    s3 = await startFakeS3({ undeletable: ['dir/a.txt'] });
    addFolder('dir');

    await expect(
      objectStore.deleteDirectoryPromise(param('dir')),
    ).rejects.toThrow('dir/a.txt');
  });

  test('deletes a folder with more than 1000 objects', async () => {
    s3 = await startFakeS3({ folderBased: true });
    addFolder('dir');
    for (let i = 0; i < 1500; i += 1) {
      s3.store.set(`dir/${i}.txt`, 'x');
    }
    s3.store.set('dir2/keep.txt', 'x');

    await objectStore.deleteDirectoryPromise(param('dir'));

    expect([...s3.store.keys()]).toEqual(['dir2/keep.txt']);
  });
});
