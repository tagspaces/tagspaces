const { test, expect } = require('@playwright/test');
const objectStore = require('@tagspaces/tagspaces-common-aws3/io-objectstore');
const { startFakeS3 } = require('./helpers/fakeS3');

// `%20` in an object key is part of the name. Every test keeps a sibling whose
// name has a space instead: it must never be read, changed or deleted.
const ENCODED = 'dir/report%20final.txt';
const SPACE = 'dir/report final.txt';

let s3;

test.beforeEach(async () => {
  s3 = await startFakeS3();
  s3.store.set(ENCODED, 'encoded');
  s3.store.set(SPACE, 'space');
});

test.afterEach(async () => {
  await s3.close();
});

function param(path) {
  return { path, bucketName: s3.location.bucketName, location: s3.location };
}

test.describe('S3 files with an encoded sequence in the name', () => {
  test('deletes only the given file', async () => {
    await objectStore.deleteFilePromise(param(ENCODED));

    expect([...s3.store.keys()]).toEqual([SPACE]);
  });

  test('loads the given file', async () => {
    expect(await objectStore.loadTextFilePromise(param(ENCODED))).toBe(
      'encoded',
    );
    expect(await objectStore.loadMetaFilePromise(param(ENCODED))).toBe(
      'encoded',
    );
  });

  test('finds the given file only', async () => {
    s3.store.delete(SPACE);
    expect(await objectStore.isFileExist(param(ENCODED))).toBe(true);
    expect(await objectStore.getPropertiesPromise(param(ENCODED))).toEqual(
      expect.objectContaining({ path: ENCODED, name: 'report%20final.txt' }),
    );

    s3.store.delete(ENCODED);
    s3.store.set(SPACE, 'space');
    expect(await objectStore.isFileExist(param(ENCODED))).toBe(false);
  });

  test('saves text and binary content to the given file', async () => {
    await objectStore.saveTextFilePromise(param(ENCODED), 'new', true);
    expect(s3.store.get(ENCODED)).toBe('new');

    await objectStore.saveBinaryFilePromise(
      param(ENCODED),
      new TextEncoder().encode('binary'),
      true,
    );
    expect(s3.store.get(ENCODED)).toBe('binary');
    expect(s3.store.get(SPACE)).toBe('space');
  });

  test('renames the given file', async () => {
    await objectStore.renameFilePromise(param(ENCODED), 'dir/new%20name.txt');

    expect(Object.fromEntries(s3.store)).toEqual({
      [SPACE]: 'space',
      'dir/new%20name.txt': 'encoded',
    });
  });

  test('copies the given file', async () => {
    await objectStore.copyFilePromise(param(ENCODED), 'copy%20of.txt');

    expect(Object.fromEntries(s3.store)).toEqual({
      [ENCODED]: 'encoded',
      [SPACE]: 'space',
      'copy%20of.txt': 'encoded',
    });
  });

  test('signs the URL of the given file', async () => {
    const url = await objectStore.getURLforPath(param(ENCODED));

    expect(decodeURIComponent(new URL(url).pathname)).toBe(
      `/bucket/${ENCODED}`,
    );
    expect(await (await fetch(url)).text()).toBe('encoded');
  });

  test('keeps working for names with spaces, umlauts and a single %', async () => {
    for (const path of ['dir/a b.txt', 'dir/ä+ü.txt', 'dir/100% done.txt']) {
      await objectStore.saveTextFilePromise(param(path), path, true);
      expect(s3.store.get(path)).toBe(path);
      expect(await objectStore.loadTextFilePromise(param(path))).toBe(path);
      await objectStore.deleteFilePromise(param(path));
      expect(s3.store.has(path)).toBe(false);
    }
  });
});

test.describe('S3 folders with an encoded sequence in the name', () => {
  test.beforeEach(() => {
    s3.store.clear();
    s3.store.set('my%20dir/', '');
    s3.store.set('my%20dir/a.txt', 'encoded');
    s3.store.set('my dir/', '');
    s3.store.set('my dir/a.txt', 'space');
  });

  test('lists the given folder', async () => {
    s3.store.set('my%20dir/only-here.txt', '');

    const entries = await objectStore.listDirectoryPromise(
      param('my%20dir'),
      [],
    );

    expect(entries.map((e) => e.path)).toContain('my%20dir/only-here.txt');
  });

  test('deletes only the given folder', async () => {
    await objectStore.deleteDirectoryPromise(param('my%20dir'));

    expect([...s3.store.keys()].sort()).toEqual(['my dir/', 'my dir/a.txt']);
  });

  test('moves only the given folder', async () => {
    await objectStore.moveDirectoryPromise(param('my%20dir'), 'to%20dir');

    expect(s3.store.get('to%20dir/a.txt')).toBe('encoded');
    expect([...s3.store.keys()].some((k) => k.startsWith('my%20dir'))).toBe(
      false,
    );
    expect(s3.store.get('my dir/a.txt')).toBe('space');
  });

  test('creates the given folder', async () => {
    await objectStore.createDirectoryPromise(param('new%20dir'));

    expect(s3.store.has('new%20dir/')).toBe(true);
    expect(s3.store.has('new dir/')).toBe(false);
  });
});

// S3 reads a plus sign in the source of a copy as a space. Renaming would then
// copy the file with the space and delete the one with the plus sign.
test.describe('S3 files with special characters in the name', () => {
  const PLUS = 'c+d/a+b.txt';
  const PLUS_AS_SPACE = 'c d/a b.txt';

  test.beforeEach(() => {
    s3.store.clear();
    s3.store.set(PLUS, 'plus');
    s3.store.set(PLUS_AS_SPACE, 'space');
  });

  test('copies the file with the plus sign', async () => {
    await objectStore.copyFilePromise(param(PLUS), 'copy+1.txt');

    expect(Object.fromEntries(s3.store)).toEqual({
      [PLUS]: 'plus',
      [PLUS_AS_SPACE]: 'space',
      'copy+1.txt': 'plus',
    });
  });

  test('renames the file with the plus sign', async () => {
    await objectStore.renameFilePromise(param(PLUS), 'c+d/new+name.txt');

    expect(Object.fromEntries(s3.store)).toEqual({
      [PLUS_AS_SPACE]: 'space',
      'c+d/new+name.txt': 'plus',
    });
  });

  test('moves the folder with the plus sign', async () => {
    await objectStore.moveDirectoryPromise(param('c+d'), 'e+f');

    expect(s3.store.get('e+f/a+b.txt')).toBe('plus');
    expect(s3.store.has(PLUS)).toBe(false);
    expect(s3.store.get(PLUS_AS_SPACE)).toBe('space');
  });

  test('copies files with other reserved characters', async () => {
    for (const char of '!"#$&\'()*,:;=?@[]%~ü€') {
      const path = `dir/a${char}b.txt`;
      s3.store.set(path, char);
      await objectStore.copyFilePromise(param(path), 'copy.txt');
      expect(s3.store.get('copy.txt')).toBe(char);
    }
  });
});
