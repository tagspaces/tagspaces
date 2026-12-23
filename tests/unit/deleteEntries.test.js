import { describe, expect, test } from '@playwright/test';

import { deleteAll } from '-/utils/deleteEntries';

const file = (name) => ({ name, path: `/loc/${name}`, isFile: true });
const names = (entries) => entries.map((e) => e.name);

describe('deleteAll', () => {
  test('separates deleted entries from those that could not be deleted', async () => {
    const { deleted, failed } = await deleteAll(
      ['a', 'locked', 'b'].map(file),
      async (e) => {
        if (e.name === 'locked') throw new Error('EPERM: not permitted');
        return e.path;
      },
    );
    expect(names(deleted)).toEqual(['a', 'b']);
    expect(names(failed)).toEqual(['locked']);
  });

  test('a delete that resolves without a value was successful', async () => {
    // the folder delete of S3 resolves with undefined
    const { deleted, failed } = await deleteAll([file('a')], async () => {});
    expect(names(deleted)).toEqual(['a']);
    expect(failed).toEqual([]);
  });

  test('a delete that resolves with false failed', async () => {
    const { deleted, failed } = await deleteAll([file('a')], async () => false);
    expect(deleted).toEqual([]);
    expect(names(failed)).toEqual(['a']);
  });

  test('a delete that throws synchronously failed', async () => {
    const { failed } = await deleteAll([file('a')], () => {
      throw new Error('no location');
    });
    expect(names(failed)).toEqual(['a']);
  });

  for (const [platform, error] of [
    ['Node', Object.assign(new Error('gone'), { code: 'ENOENT' })],
    [
      'Electron IPC',
      new Error(
        "Error invoking remote method 'deleteFilePromise': Error: ENOENT: no such file or directory, unlink '/loc/a'",
      ),
    ],
    ['Capacitor', new Error("'deleteFile' failed: '/loc/a' does not exist.")],
  ]) {
    test(`an entry that is already gone counts as deleted (${platform})`, async () => {
      const { deleted, failed } = await deleteAll([file('a')], () =>
        Promise.reject(error),
      );
      expect(names(deleted)).toEqual(['a']);
      expect(failed).toEqual([]);
    });
  }

  test('the name of an entry is not taken for the reason of the failure', async () => {
    const { failed } = await deleteAll([file('does not exist.')], () =>
      Promise.reject(
        new Error("EPERM: not permitted, unlink '/loc/does not exist.'"),
      ),
    );
    expect(failed.length).toBe(1);
  });
});
