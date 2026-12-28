require('./helpers/rendererEnv');
const { test, expect } = require('@playwright/test');
const { locationType } = require('@tagspaces/tagspaces-common/misc');
const { CommonLocation } = require('-/utils/CommonLocation');
const { transferFiles } = require('-/utils/fileTransfer');
const { createExistingCheck } = require('-/utils/folderUpload');
const { startFakeS3 } = require('./helpers/fakeS3');

// An upload promises to keep existing files. S3 answers a HEAD request with an
// error for more reasons than a missing file, these must not lead to a loss.
test.describe('createExistingCheck', () => {
  let s3;
  let location;

  test.beforeEach(async () => {
    s3 = await startFakeS3();
    location = new CommonLocation({ ...s3.location, type: locationType.TYPE_CLOUD, name: 's3' });
    s3.store.set('docs/a.txt', 'old');
    s3.store.set('docs/report.pdf.sig', 'signature');
    s3.store.set('docs/sub/b.txt', 'old');
  });

  test.afterEach(async () => {
    await s3.close();
  });

  const isHead = (op) => op.startsWith('HEAD ');

  test('tells existing files from new ones', async () => {
    const exists = createExistingCheck(location);
    expect(await exists('docs/a.txt')).toBe(true);
    expect(await exists('docs/new.txt')).toBe(false);
    expect(await exists('new/a.txt')).toBe(false);
    // S3 searches by prefix
    expect(await exists('docs/report.pdf')).toBe(false);
  });

  test('finds files in the root, also with a leading slash', async () => {
    s3.store.set('root.txt', 'old');
    s3.failWhen((op) => isHead(op) && 403);
    const exists = createExistingCheck(location);
    expect(await exists('root.txt')).toBe(true);
    expect(await exists('/root.txt')).toBe(true);
    expect(await exists('new.txt')).toBe(false);
  });

  // stored with another encryption key or no right to read the file
  [400, 403].forEach((status) => {
    test(`finds a file the app can not read (${status})`, async () => {
      s3.failWhen((op) => isHead(op) && status);
      const exists = createExistingCheck(location);
      expect(await exists('docs/a.txt')).toBe(true);
    });
  });

  test('new files can be uploaded if the app can not read files', async () => {
    s3.failWhen((op) => isHead(op) && 403);
    expect(await createExistingCheck(location)('docs/new.txt')).toBe(false);
  });

  test('rejects if S3 does not tell, and asks again for the next file', async () => {
    const exists = createExistingCheck(location);
    s3.failWhen(() => 403);
    await expect(exists('docs/a.txt')).rejects.toBeDefined();
    s3.failWhen(() => undefined);
    expect(await exists('docs/a.txt')).toBe(true);
    expect(await exists('docs/new.txt')).toBe(false);
  });

  test('a folder with the name of the file is reported', async () => {
    await expect(createExistingCheck(location)('docs/sub')).rejects.toThrow(
      'folder',
    );
  });

  test('finds folders, their metadata would be overwritten', async () => {
    const exists = createExistingCheck(location);
    expect(await exists('docs/sub/')).toBe(true);
    expect(await exists('docs/new/')).toBe(false);
    s3.failWhen(() => 403);
    await expect(
      createExistingCheck(location)('docs/sub/'),
    ).rejects.toBeDefined();
  });

  test('finds a file added by somebody else during the upload', async () => {
    const exists = createExistingCheck(location);
    expect(await exists('docs/late.txt')).toBe(false);
    s3.store.set('docs/late.txt', 'old');
    expect(await exists('docs/late.txt')).toBe(true);
  });

  test('finds a file which is not on the first pages of a big folder', async () => {
    for (let i = 0; i < 7000; i += 1) {
      s3.store.set(`big/${String(i).padStart(5, '0')}.txt`, '');
    }
    s3.failWhen((op) => isHead(op) && 403);
    const exists = createExistingCheck(location);
    expect(await exists('big/06999.txt')).toBe(true);
  });

  test('lists a folder only once for all its files', async () => {
    const exists = createExistingCheck(location);
    await Promise.all(
      ['a', 'b', 'c', 'd'].map((name) => exists(`docs/${name}.txt`)),
    );
    await exists('docs/e.txt');
    expect(s3.log.filter((op) => op === 'LIST docs/')).toHaveLength(1);
  });

  test('a file that could not be checked is not uploaded but reported', async () => {
    s3.failWhen((op) => !op.startsWith('PUT ') && 403);
    const result = await transferFiles({
      files: [{ path: '/local/a.txt', relPath: 'a.txt', size: 3 }],
      toTargetPath: (relPath) => 'docs/' + relPath,
      readFile: async () => new TextEncoder().encode('new'),
      fileExists: createExistingCheck(location),
      saveFile: (path, content) =>
        location.saveBinaryFilePromise({ path }, content, false),
      controller: new AbortController(),
    });
    expect(result.failed).toEqual(['a.txt']);
    expect(s3.store.get('docs/a.txt')).toBe('old');
  });
});
