/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
require('./helpers/rendererEnv');
const { test, expect } = require('@playwright/test');
const { locationType } = require('@tagspaces/tagspaces-common/misc');
const { moveFilesMeta } = require('-/services/moveMeta');
const { CommonLocation } = require('-/utils/CommonLocation');
const { runConcurrent } = require('-/utils/runConcurrent');
const { toError } = require('-/utils/toError');
const { startFakeS3 } = require('./helpers/fakeS3');

// the IO modules report every request on the console
const { log, warn, error, debug } = console;
test.beforeAll(() => {
  console.log = console.warn = console.error = console.debug = () => {};
});
test.afterAll(() => {
  Object.assign(console, { log, warn, error, debug });
});

/** Like moveFilesPromise of the platform facade: a failure is an Error */
const moveFilesWith = (rename) => (jobs) =>
  runConcurrent(jobs, (job) => rename(...job).catch(toError), 16);

/** A local location, `files` maps the paths to their content */
function localStub(files, { sep = '/', ...overrides } = {}) {
  const store = new Map(Object.entries(files));
  const isInDir = (dir) => (path) => path.startsWith(dir + sep);
  const location = {
    uuid: 'l1',
    getDirSeparator: () => sep,
    haveObjectStoreSupport: () => false,
    checkFileExist: async (path) => store.has(path),
    checkDirExist: async (dir) => [...store.keys()].some(isInDir(dir)),
    loadTextFilePromise: async (path) => store.get(path),
  };
  const rename = async (from, to) => {
    store.set(to, store.get(from));
    store.delete(from);
  };
  return {
    store,
    moveMeta: (jobs) =>
      moveFilesMeta(jobs, location, {
        moveFilesPromise: moveFilesWith(rename),
        moveDirectoryPromise: async ({ path }, newPath) => {
          const paths = [...store.keys()].filter(isInDir(path));
          if (paths.length === 0) {
            throw new Error('Copy: ' + path + ' failed: ENOENT');
          }
          paths.forEach((p) => rename(p, p.replace(path, newPath)));
        },
        ...overrides,
      }),
  };
}

const JOB = ['/src/a.txt', '/dst/a.txt'];
const SIDECAR = '{"id":"id1","description":"text"}';

test.describe('metadata of moved files', () => {
  test('sidecar, thumbnail, text and revisions follow the file', async () => {
    const s = localStub({
      '/src/.ts/a.txt.json': SIDECAR,
      '/src/.ts/a.txt.jpg': 'thumb',
      '/src/.ts/a.txt.txt': 'text',
      '/src/.ts/id1/1.txt': 'old',
      '/src/.ts/b.txt.json': '{"id":"id2"}',
    });
    expect(await s.moveMeta([JOB])).toBeUndefined();
    expect([...s.store.keys()].sort()).toEqual([
      '/dst/.ts/a.txt.jpg',
      '/dst/.ts/a.txt.json',
      '/dst/.ts/a.txt.txt',
      '/dst/.ts/id1/1.txt',
      '/src/.ts/b.txt.json',
    ]);
  });

  test('Windows paths', async () => {
    const s = localStub(
      {
        'C:\\src\\.ts\\a.txt.json': SIDECAR,
        'C:\\src\\.ts\\id1\\1.txt': 'old',
      },
      { sep: '\\' },
    );
    expect(
      await s.moveMeta([['C:\\src\\a.txt', 'C:\\dst\\a.txt']]),
    ).toBeUndefined();
    expect([...s.store.keys()].sort()).toEqual([
      'C:\\dst\\.ts\\a.txt.json',
      'C:\\dst\\.ts\\id1\\1.txt',
    ]);
  });

  test('waits until the revisions have moved', async () => {
    let finished = false;
    const s = localStub(
      { '/src/.ts/a.txt.json': SIDECAR, '/src/.ts/id1/1.txt': 'old' },
      {
        moveDirectoryPromise: async () => {
          await new Promise((resolve) => {
            setTimeout(resolve, 100);
          });
          finished = true;
        },
      },
    );
    await s.moveMeta([JOB]);
    expect(finished).toBe(true);
  });

  // without it the location which is current at that moment would be used
  test('moves the revisions in the given location', async () => {
    const params = [];
    const s = localStub(
      { '/src/.ts/a.txt.json': SIDECAR, '/src/.ts/id1/1.txt': 'old' },
      { moveDirectoryPromise: async (...args) => params.push(args) },
    );
    await s.moveMeta([JOB]);
    expect(params).toEqual([
      [{ path: '/src/.ts/id1', locationID: 'l1' }, '/dst/.ts/id1'],
    ]);
  });

  test('no metadata and no revisions are not an error', async () => {
    expect(await localStub({}).moveMeta([JOB])).toBeUndefined();
    const s = localStub({ '/src/.ts/a.txt.json': SIDECAR });
    expect(await s.moveMeta([JOB])).toBeUndefined();
    expect([...s.store.keys()]).toEqual(['/dst/.ts/a.txt.json']);
  });

  test('reports revisions which stayed behind, the rest is moved', async () => {
    const s = localStub(
      {
        '/src/.ts/a.txt.json': SIDECAR,
        '/src/.ts/id1/1.txt': 'old',
        '/src/.ts/b.txt.json': '{"id":"id2"}',
      },
      {
        // IPC and S3 can reject with a string
        moveDirectoryPromise: () => Promise.reject('no access'),
      },
    );
    const result = await s.moveMeta([JOB, ['/src/b.txt', '/dst/b.txt']]);
    expect(result).toBeInstanceOf(Error);
    expect(result.message).toBe('no access');
    expect(s.store.has('/dst/.ts/a.txt.json')).toBe(true);
    expect(s.store.has('/dst/.ts/b.txt.json')).toBe(true);
  });

  test('reports a sidecar which stayed behind', async () => {
    const s = localStub(
      { '/src/.ts/a.txt.json': SIDECAR },
      {
        moveFilesPromise: moveFilesWith(() =>
          Promise.reject(new Error('locked')),
        ),
      },
    );
    expect((await s.moveMeta([JOB])).message).toBe('locked');
  });

  test('moves a damaged sidecar, but reports it', async () => {
    const s = localStub({ '/src/.ts/a.txt.json': '{"id":' });
    expect((await s.moveMeta([JOB])).message).toContain('Damaged');
    expect([...s.store.keys()]).toEqual(['/dst/.ts/a.txt.json']);
  });

  test('never rejects', async () => {
    const s = localStub(
      { '/src/.ts/a.txt.json': SIDECAR },
      { moveFilesPromise: () => Promise.reject(new Error('closed')) },
    );
    expect((await s.moveMeta([JOB])).message).toBe('closed');
  });
});

test.describe('metadata of moved files on S3', () => {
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

  const moveMeta = (jobs) =>
    moveFilesMeta(jobs, location, {
      moveFilesPromise: moveFilesWith((from, to) =>
        location.renameFilePromise(from, to),
      ),
      moveDirectoryPromise: location.moveDirectoryPromise,
    });

  [
    ['src/a.txt', '/dst/a.txt', 'src/', 'dst/'],
    ['a.txt', 'dst/a.txt', '', 'dst/'],
    ['/dst/a.txt', '/a.txt', 'dst/', ''],
  ].forEach(([from, to, source, target]) => {
    test(`follows from ${from} to ${to}`, async () => {
      s3.store.set(source + '.ts/a.txt.json', SIDECAR);
      s3.store.set(source + '.ts/a.txt.jpg', 'thumb');
      s3.store.set(source + '.ts/id1/1.txt', 'old');
      expect(await moveMeta([[from, to]])).toBeUndefined();
      expect([...s3.store.keys()].sort()).toEqual([
        target + '.ts/a.txt.jpg',
        target + '.ts/a.txt.json',
        target + '.ts/id1/1.txt',
      ]);
    });
  });

  test('no metadata and no revisions are not an error', async () => {
    expect(await moveMeta([['src/a.txt', 'dst/a.txt']])).toBeUndefined();
    s3.store.set('src/.ts/a.txt.json', SIDECAR);
    expect(await moveMeta([['src/a.txt', 'dst/a.txt']])).toBeUndefined();
    expect([...s3.store.keys()]).toEqual(['dst/.ts/a.txt.json']);
  });

  // checkFileExist answers with false on every error
  test('reports a sidecar which cannot be read', async () => {
    s3.store.set('src/.ts/a.txt.json', SIDECAR);
    s3.failWhen((op) =>
      op.endsWith('src/.ts/a.txt.json') || op.startsWith('PUT')
        ? 403
        : undefined,
    );
    expect(await moveMeta([['src/a.txt', 'dst/a.txt']])).toBeInstanceOf(Error);
  });

  test('reports revisions which cannot be listed', async () => {
    s3.store.set('src/.ts/a.txt.json', SIDECAR);
    s3.store.set('src/.ts/id1/1.txt', 'old');
    s3.failWhen((op) => (op.startsWith('LIST') ? 403 : undefined));
    expect(await moveMeta([['src/a.txt', 'dst/a.txt']])).toBeInstanceOf(Error);
    expect(s3.store.has('dst/.ts/a.txt.json')).toBe(true);
  });
});
