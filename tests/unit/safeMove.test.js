/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
require('./helpers/rendererEnv');
const { test, expect } = require('@playwright/test');
const { locationType } = require('@tagspaces/tagspaces-common/misc');
const { checkMove, safeMove } = require('-/services/safeMove');
const { CommonLocation } = require('-/utils/CommonLocation');
const { toError } = require('-/utils/toError');
const { startFakeS3 } = require('./helpers/fakeS3');

// checkFileExist reports the failed requests on the console
const { log, warn, error } = console;
test.beforeAll(() => {
  console.log = console.warn = console.error = () => {};
});
test.afterAll(() => {
  Object.assign(console, { log, warn, error });
});

function stub({ s3 = false, sep = '/', ...overrides } = {}) {
  const calls = { dir: [], file: [], list: [], move: [] };
  const answers = {
    dirExist: async () => true,
    fileExist: async () => false,
    list: async () => [],
    move: async () => true,
    ...overrides,
  };
  return {
    calls,
    moveFiles: (...args) => {
      calls.move.push(args);
      return answers.move();
    },
    location: {
      uuid: 'dst',
      haveObjectStoreSupport: () => s3,
      getDirSeparator: () => sep,
      checkDirExist: (path) => {
        calls.dir.push(path);
        return answers.dirExist();
      },
      checkFileExist: (path) => {
        calls.file.push(path);
        return answers.fileExist();
      },
      listDirectoryPromise: (path, mode, ignore, resultsLimit) => {
        calls.list.push(path);
        return answers.list(resultsLimit);
      },
    },
  };
}

const move = (s, filePath = '/src/a.txt', targetDir = '/dst') =>
  safeMove({
    filePath,
    targetDir,
    targetLocation: s.location,
    moveFiles: s.moveFiles,
  });

const check = (s, filePath = '/src/a.txt', targetDir = '/dst') =>
  checkMove({ filePath, targetDir, targetLocation: s.location });

const file = (name) => ({ name, path: 'dst/' + name, isFile: true });
const fail = async () => {
  throw new Error('no access');
};

test.describe('safeMove', () => {
  [false, true].forEach((s3) => {
    const kind = s3 ? 'S3' : 'local';

    test(`moves a file with a free name (${kind})`, async () => {
      const s = stub({ s3 });
      expect(await check(s)).toBe('free');
      expect(s.calls.move).toEqual([]);
      expect(await move(s)).toBe('moved');
      expect(s.calls.move).toEqual([[['/src/a.txt'], '/dst', 'dst']]);
    });

    test(`does not replace an existing file (${kind})`, async () => {
      const s = stub({ s3, fileExist: async () => true });
      expect(await move(s)).toBe('exists');
      expect(s.calls.file).toEqual(['/dst/a.txt']);
      expect(s.calls.move).toEqual([]);
    });

    test(`does not move if the check fails (${kind})`, async () => {
      const s = stub({ s3, fileExist: fail });
      expect(await move(s)).toBe('failed');
      expect(s.calls.move).toEqual([]);
    });

    test(`reports a failed move (${kind})`, async () => {
      expect(await move(stub({ s3, move: async () => false }))).toBe('failed');
      expect(await move(stub({ s3, move: fail }))).toBe('failed');
    });
  });

  test('does not create a missing folder', async () => {
    const s = stub({ dirExist: async () => false });
    expect(await move(s)).toBe('missingFolder');
    expect(s.calls.dir).toEqual(['/dst']);
    expect(s.calls.move).toEqual([]);
  });

  test('does not move if the folder cannot be checked', async () => {
    const s = stub({ dirExist: fail });
    expect(await move(s)).toBe('failed');
    expect(s.calls.move).toEqual([]);
  });

  // an S3 folder exists as long as it has entries or a marker object
  test('does not ask for an S3 folder with entries', async () => {
    const s = stub({
      s3: true,
      list: async () => [file('b.txt')],
      dirExist: async () => false,
    });
    expect(await move(s)).toBe('moved');
    expect(s.calls.dir).toEqual([]);
  });

  test('does not create a deleted S3 folder', async () => {
    const s = stub({ s3: true, dirExist: async () => false });
    expect(await move(s)).toBe('missingFolder');
    // with the slash, so that a file with the folder name does not count
    expect(s.calls.dir).toEqual(['/dst/']);
    expect(s.calls.move).toEqual([]);
  });

  // only undo allows it: an S3 folder without a marker is gone after the move
  test('moves back into an emptied S3 folder', async () => {
    const s = stub({ s3: true, dirExist: async () => false });
    const moveBack = () =>
      safeMove({
        filePath: '/dst/a.txt',
        targetDir: '/src',
        targetLocation: s.location,
        moveFiles: s.moveFiles,
        allowMissingFolder: true,
      });
    expect(await moveBack()).toBe('moved');
    s.location.listDirectoryPromise = async () => [file('a.txt')];
    expect(await moveBack()).toBe('exists');
    expect(s.calls.move.length).toBe(1);
  });

  test('never creates a missing local folder, also not on undo', async () => {
    const s = stub({ dirExist: async () => false });
    expect(
      await safeMove({
        filePath: '/dst/a.txt',
        targetDir: '/src',
        targetLocation: s.location,
        moveFiles: s.moveFiles,
        allowMissingFolder: true,
      }),
    ).toBe('missingFolder');
    expect(s.calls.move).toEqual([]);
  });

  test('does not move if S3 cannot check an empty folder', async () => {
    const s = stub({ s3: true, dirExist: fail });
    expect(await move(s)).toBe('failed');
    expect(s.calls.move).toEqual([]);
  });

  ['', '/'].forEach((root) => {
    test(`never misses the S3 root '${root}'`, async () => {
      const s = stub({ s3: true, dirExist: async () => false });
      expect(await move(s, 'src/a.txt', root)).toBe('moved');
      expect(s.calls.dir).toEqual([]);
    });
  });

  // S3 answers checkFileExist with false on every error
  test('finds an S3 file in the listing of the folder', async () => {
    const s = stub({ s3: true, list: async () => [file('a.txt')] });
    expect(await move(s)).toBe('exists');
    expect(s.calls.list).toEqual(['/dst']);
    expect(s.calls.move).toEqual([]);
  });

  test('ignores other names and folders in the S3 listing', async () => {
    const s = stub({
      s3: true,
      list: async () => [
        file('A.txt'),
        file('a.txt.bak'),
        { ...file('a.txt'), isFile: false },
      ],
    });
    expect(await move(s)).toBe('moved');
  });

  test('does not move if S3 cannot list the folder', async () => {
    const s = stub({ s3: true, list: fail });
    expect(await move(s)).toBe('failed');
    expect(s.calls.move).toEqual([]);
  });

  test('does not move after an incomplete S3 listing', async () => {
    const s = stub({
      s3: true,
      list: async (resultsLimit) => {
        resultsLimit.IsTruncated = true;
        return [file('b.txt')];
      },
    });
    expect(await move(s)).toBe('failed');
    expect(s.calls.move).toEqual([]);
  });

  test('builds a Windows target path', async () => {
    const s = stub({ sep: '\\' });
    expect(await move(s, 'C:\\src\\a.txt', 'C:\\dst\\')).toBe('moved');
    expect(s.calls.file).toEqual(['C:\\dst\\a.txt']);
  });
});

test.describe('safeMove on S3', () => {
  let s3;
  let location;

  test.beforeEach(async () => {
    s3 = await startFakeS3();
    location = new CommonLocation({
      ...s3.location,
      type: locationType.TYPE_CLOUD,
      name: 's3',
    });
  });

  test.afterEach(async () => {
    await s3.close();
  });

  const checkS3 = (targetDir) =>
    checkMove({
      filePath: 'src/a.txt',
      targetDir,
      targetLocation: location,
    });

  [
    ['/my-folder/sub', 'my-folder/sub/a.txt'],
    ['my-folder/sub/', 'my-folder/sub/a.txt'],
    ['', 'a.txt'],
  ].forEach(([targetDir, key]) => {
    test(`finds ${key} in '${targetDir}' if HEAD fails`, async () => {
      s3.store.set(key.replace('a.txt', 'b.txt'), '');
      expect(await checkS3(targetDir)).toBe('free');
      s3.store.set(key, 'old');
      expect(await checkS3(targetDir)).toBe('exists');
      s3.failWhen((op) => (op.startsWith('HEAD') ? 403 : undefined));
      expect(await checkS3(targetDir)).toBe('exists');
    });
  });

  ['/my-folder/sub', 'my-folder/sub/'].forEach((targetDir) => {
    test(`accepts the empty folder '${targetDir}'`, async () => {
      s3.store.set('my-folder/sub/', '');
      expect(await checkS3(targetDir)).toBe('free');
    });

    test(`misses the deleted folder '${targetDir}'`, async () => {
      // a similar name is not the folder
      s3.store.set('my-folder/sub-old/b.txt', '');
      expect(await checkS3(targetDir)).toBe('missingFolder');
    });
  });

  [false, true].forEach((marker) => {
    test(`undo of the only file of a folder, marker: ${marker}`, async () => {
      s3.store.set('inbox/a.txt', 'x');
      s3.store.set('docs/b.txt', 'x');
      if (marker) {
        s3.store.set('inbox/', '');
      }
      const params = {
        targetLocation: location,
        moveFiles: ([path], dir) =>
          location
            .renameFilePromise(path, dir + path.split('/').pop())
            .then(() => true),
      };
      const there = { filePath: 'inbox/a.txt', targetDir: 'docs/', ...params };
      const back = { filePath: 'docs/a.txt', targetDir: 'inbox/', ...params };

      expect(await safeMove(there)).toBe('moved');
      if (!marker) {
        expect(await safeMove(back)).toBe('missingFolder');
      }
      expect(await safeMove({ ...back, allowMissingFolder: true })).toBe(
        'moved',
      );
      expect(s3.store.has('inbox/a.txt')).toBe(true);
      expect(s3.store.has('docs/a.txt')).toBe(false);
    });
  });

  test('accepts an empty bucket root', async () => {
    expect(await checkS3('')).toBe('free');
  });

  test('fails if neither HEAD nor LIST is allowed', async () => {
    s3.store.set('dst/a.txt', 'old');
    s3.failWhen(() => 403);
    expect(await checkS3('dst')).toBe('failed');
  });

  // more than the 6000 entries which are listed by default
  test('lists a large folder completely', async () => {
    for (let i = 0; i < 7000; i++) {
      s3.store.set(`dst/0${i}`, '');
    }
    expect(await checkS3('dst')).toBe('free');
  });
});

// the folder check sends no key, S3 answers its HEAD requests with 400
test.describe('safeMove on encrypted S3', () => {
  const KEY = 'a'.repeat(32);
  const KEY_HEADER = 'x-amz-server-side-encryption-customer-key';
  let s3;
  let location;

  test.beforeEach(async () => {
    s3 = await startFakeS3();
    location = new CommonLocation({
      ...s3.location,
      type: locationType.TYPE_CLOUD,
      name: 's3',
      encryptionKey: KEY,
    });
  });

  test.afterEach(async () => {
    await s3.close();
  });

  /** HEAD of these stored objects fails with 400 unless the key is as given */
  const headNeedsKey = (path, needsKey) =>
    s3.failWhen((op, headers) =>
      op === `HEAD ${path}` && !!headers[KEY_HEADER] !== needsKey
        ? 400
        : undefined,
    );

  const checkS3 = (targetDir) =>
    checkMove({
      filePath: 'src/a.txt',
      targetDir,
      targetLocation: location,
    });

  test('a file with the folder name is not the folder', async () => {
    s3.store.set('docs', 'content');
    headNeedsKey('docs', true);

    expect(await checkS3('/docs')).toBe('missingFolder');
  });

  test('accepts an empty folder', async () => {
    s3.store.set('docs/', '');
    headNeedsKey('docs/', true);

    expect(await checkS3('/docs')).toBe('free');
  });

  test('finds a file which is not encrypted', async () => {
    s3.store.set('dst/a.txt', 'old');
    headNeedsKey('dst/a.txt', false);

    expect(await checkS3('dst')).toBe('exists');
  });
});

test('toError keeps errors and wraps everything else', () => {
  const err = new Error('x');
  expect(toError(err)).toBe(err);
  expect(toError('x')).toBeInstanceOf(Error);
  expect(toError('x').message).toBe('x');
});
