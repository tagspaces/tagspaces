const { test, expect } = require('@playwright/test');
require('./helpers/rendererEnv');
const { locationType } = require('@tagspaces/tagspaces-common/misc');
const { CommonLocation } = require('-/utils/CommonLocation');
const { startFakeS3 } = require('./helpers/fakeS3');

// The browser caches images by their link. The signature of a link changes only
// once per second, so the clock stands still here.
const RealDate = Date;
const NOW = RealDate.now();

const IMAGE = 'dir/.ts/tsb.jpg';
const OTHER_IMAGE = 'dir/.ts/tst.jpg';
const DAY = 86400;
const WEEK = 7 * DAY;

let s3;
let location;

test.beforeEach(async () => {
  s3 = await startFakeS3();
  s3.store.set(IMAGE, 'old');
  s3.store.set(OTHER_IMAGE, 'other');
  location = new CommonLocation({
    ...s3.location,
    type: locationType.TYPE_CLOUD,
    name: 's3',
  });
  global.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length > 0 ? args : [NOW]));
    }

    static now() {
      return NOW;
    }
  };
});

test.afterEach(async () => {
  global.Date = RealDate;
  await s3.close();
});

const save = (content) =>
  location.saveBinaryFilePromise(
    { path: IMAGE },
    new TextEncoder().encode(content),
    true,
  );

test.describe('links to S3 files signed within the same second', () => {
  test('are the same as long as the file is not changed', async () => {
    const url = await location.generateURLforPath(IMAGE, DAY);
    expect(url).toContain('Signature=');
    expect(await location.generateURLforPath(IMAGE, DAY)).toBe(url);
  });

  test('are different after the file was deleted', async () => {
    const url = await location.generateURLforPath(IMAGE, DAY);
    await location.deleteFilePromise(IMAGE);

    expect(await location.generateURLforPath(IMAGE, DAY)).not.toBe(url);
  });

  test('are different after every save', async () => {
    const urls = [await location.getFolderBgndPath('dir')];
    await save('new');
    urls.push(await location.getFolderBgndPath('dir'));
    await save('newer');
    urls.push(await location.getFolderBgndPath('dir'));

    expect(new Set(urls).size).toBe(3);
  });

  test('do not change for other files', async () => {
    const url = await location.generateURLforPath(OTHER_IMAGE, DAY);
    await location.deleteFilePromise(IMAGE);

    expect(await location.generateURLforPath(OTHER_IMAGE, DAY)).toBe(url);
  });

  test('stay within the longest validity S3 allows', async () => {
    await save('new');
    const url = await location.generateURLforPath(IMAGE, WEEK);
    const expires = Number(new URL(url).searchParams.get('X-Amz-Expires'));

    expect(expires).toBeLessThanOrEqual(WEEK);
    expect(expires).toBeGreaterThan(WEEK - 60);
  });
});
