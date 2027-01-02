require('./helpers/rendererEnv');
const { test, expect } = require('@playwright/test');
const objectStore = require('@tagspaces/tagspaces-common-aws3/io-objectstore');
const { locationType } = require('@tagspaces/tagspaces-common/misc');
const { CommonLocation } = require('-/utils/CommonLocation');
const { getErrorReason, isModifiedExternally } = require('-/utils/saveErrors');
const { startFakeS3 } = require('./helpers/fakeS3');

// The S3 module reports a failed save as `false`. Taken for a saved file, the
// changes of the user are lost without a message.
test.describe('Saving to S3', () => {
  let s3;
  let location;

  test.beforeEach(async () => {
    s3 = await startFakeS3();
    location = new CommonLocation({
      ...s3.location,
      type: locationType.TYPE_CLOUD,
      name: 's3',
    });
    s3.store.set('docs/a.txt', 'old');
  });

  test.afterEach(async () => {
    await s3.close();
  });

  ['saveTextFilePromise', 'saveFilePromise'].forEach((save) => {
    test(`${save} rejects if S3 refuses the file`, async () => {
      s3.failWhen((op) => (op === 'PUT docs/a.txt' ? 403 : undefined));

      await expect(
        location[save]({ path: 'docs/a.txt' }, 'new', true),
      ).rejects.toThrow('docs/a.txt');
      expect(s3.store.get('docs/a.txt')).toBe('old');
    });

    test(`${save} tells the reason if the S3 module reports it`, async () => {
      location.ioAPI = {
        [save]: () => Promise.reject(new Error('Access Denied')),
      };

      await expect(
        location[save]({ path: 'docs/a.txt' }, 'new', true),
      ).rejects.toThrow('Cannot save docs/a.txt: Access Denied');
    });

    test(`${save} keeps the error about an external change`, async () => {
      const error = await location[save](
        { path: 'docs/a.txt', lmdt: 1 },
        'new',
        true,
      ).catch((e) => e);

      expect(isModifiedExternally(error)).toBe(true);
      expect(s3.store.get('docs/a.txt')).toBe('old');
    });

    test(`${save} returns the saved file`, async () => {
      const entry = await location[save]({ path: 'docs/a.txt' }, 'new', true);

      expect(entry).toEqual(
        expect.objectContaining({ path: 'docs/a.txt', isFile: true }),
      );
      expect(s3.store.get('docs/a.txt')).toBe('new');
    });
  });
});

test('a folder is created on S3 even if its metadata is refused', async () => {
  const s3 = await startFakeS3();
  try {
    s3.failWhen((op) => (op === 'PUT docs/.ts/tsm.json' ? 403 : undefined));

    expect(
      await objectStore.createDirectoryPromise({
        path: 'docs',
        bucketName: s3.location.bucketName,
        location: s3.location,
      }),
    ).toBe('docs/');
    expect([...s3.store.keys()]).toEqual(['docs/']);
  } finally {
    await s3.close();
  }
});

test.describe('Errors of a failed save', () => {
  const ipc = "Error invoking remote method 'saveTextFilePromise': Error: ";

  test('an external change is recognized on all platforms', () => {
    const text = 'File was modified externally';
    expect(isModifiedExternally(new Error(text))).toBe(true);
    expect(isModifiedExternally(new Error(ipc + text))).toBe(true);
    expect(isModifiedExternally(text)).toBe(true);
    expect(isModifiedExternally(new Error('Access Denied'))).toBe(false);
    expect(isModifiedExternally(undefined)).toBe(false);
  });

  test('the reason has no technical prefix and is never empty', () => {
    expect(getErrorReason(new Error(ipc + 'EACCES: permission denied'))).toBe(
      'EACCES: permission denied',
    );
    expect(
      getErrorReason(
        new Error(
          "Error invoking remote method 'getFileContentPromise': RangeError [ERR_FS_FILE_TOO_LARGE]: File size (3) is greater than 2 GiB",
        ),
      ),
    ).toBe('File size (3) is greater than 2 GiB');
    expect(getErrorReason('failed')).toBe('failed');
    const unnamed = new Error('');
    unnamed.name = 'AccessDenied';
    expect(getErrorReason(unnamed)).toBe('AccessDenied');
    expect(getErrorReason(undefined)).toBe('');
  });
});
