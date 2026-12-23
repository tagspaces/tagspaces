import { expect, test } from '@playwright/test';
import {
  addTagsToMeta,
  editTagInList,
  isFileEntry,
  loadEntryMeta,
  loadStoredMeta,
} from '-/utils/storedMeta';

const fakeLocation = (overrides) => ({
  haveObjectStoreSupport: () => false,
  checkFileExist: async () => true,
  loadTextFilePromise: async () => '{"id":"1"}',
  ...overrides,
});

test.describe('loadStoredMeta', () => {
  test('returns the stored metadata', async () => {
    expect(await loadStoredMeta(fakeLocation(), '/a/.ts/tsm.json')).toEqual({
      id: '1',
    });
  });

  test('returns undefined if there is no file', async () => {
    const location = fakeLocation({ checkFileExist: async () => false });
    expect(await loadStoredMeta(location, '/a/.ts/tsm.json')).toBeUndefined();
  });

  for (const [name, load] of [
    ['cannot be read', () => Promise.reject(new Error('EACCES'))],
    ['has no readable content', async () => undefined],
    ['is damaged', async () => '{"id":"1", "tags":['],
  ]) {
    test('rejects if the file ' + name, async () => {
      const location = fakeLocation({ loadTextFilePromise: load });
      await expect(
        loadStoredMeta(location, '/a/.ts/tsm.json'),
      ).rejects.toThrow();
    });
  }

  test('reads S3 without the key if the file is older than the encryption', async () => {
    const keys = [];
    const location = fakeLocation({
      haveObjectStoreSupport: () => true,
      encryptionKey: 'k',
      ioAPI: {
        loadMetaFilePromise: async (param) => {
          keys.push(param.encryptionKey);
          if (param.encryptionKey) {
            throw new Error('400');
          }
          return '{"id":"s3"}';
        },
      },
    });
    expect(await loadStoredMeta(location, 'a/.ts/tsm.json')).toEqual({
      id: 's3',
    });
    expect(keys).toEqual(['k', undefined]);
  });

  test.describe('if S3 does not say why it refuses the file', () => {
    // a browser reports this for a missing file if the answer has no CORS headers
    const refused = (listing) => {
      const listed = [];
      return {
        listed,
        location: fakeLocation({
          haveObjectStoreSupport: () => true,
          ioAPI: {
            loadMetaFilePromise: async () => {
              throw new TypeError('Failed to fetch');
            },
          },
          listMetaDirectoryPromise: async (path) => {
            listed.push(path);
            return listing();
          },
        }),
      };
    };

    test('returns undefined if the file is not listed', async () => {
      const { listed, location } = refused(() => [{ path: 'a/.ts/tst.jpg' }]);
      expect(await loadStoredMeta(location, '/a/.ts/tsm.json')).toBeUndefined();
      expect(await loadStoredMeta(location, '.ts/tsm.json')).toBeUndefined();
      expect(listed).toEqual(['/a', '']);
    });

    test('rejects if the file is listed', async () => {
      const { location } = refused(() => [{ path: 'a/.ts/tsm.json' }]);
      await expect(loadStoredMeta(location, '/a/.ts/tsm.json')).rejects.toThrow(
        'Failed to fetch',
      );
    });

    test('rejects if the folder cannot be listed either', async () => {
      const { location } = refused(() => {
        throw new Error('403');
      });
      await expect(loadStoredMeta(location, '/a/.ts/tsm.json')).rejects.toThrow(
        'Failed to fetch',
      );
    });
  });
});

test.describe('loadEntryMeta', () => {
  const recording = (overrides) => {
    const checked = [];
    return {
      checked,
      location: fakeLocation({
        getDirSeparator: () => '/',
        checkFileExist: async (path) => {
          checked.push(path);
          return true;
        },
        ...overrides,
      }),
    };
  };

  test('reads the metadata of a file and of a folder with its defaults', async () => {
    const { checked, location } = recording();
    expect(await loadEntryMeta(location, '/a/b.txt', true)).toMatchObject({
      id: '1',
      isFile: true,
      tags: [],
    });
    expect(await loadEntryMeta(location, '/a', false)).toMatchObject({
      id: '1',
      isFile: false,
      perspective: 'grid',
      tags: [],
    });
    expect(checked).toEqual(['/a/.ts/b.txt.json', '/a/.ts/tsm.json']);
  });

  test('returns undefined if there is no metadata', async () => {
    const { location } = recording({ checkFileExist: async () => false });
    expect(await loadEntryMeta(location, '/a', false)).toBeUndefined();
  });

  test('rejects if the metadata cannot be read', async () => {
    const { location } = recording({
      loadTextFilePromise: () => Promise.reject(new Error('EACCES')),
    });
    await expect(loadEntryMeta(location, '/a', false)).rejects.toThrow(
      'EACCES',
    );
  });
});

test.describe('isFileEntry', () => {
  // S3 answers with true if the key does not fit and with false if it fails
  const answering = (...answers) => ({
    getPropertiesPromise: async () => answers.shift(),
  });

  test('tells files and folders apart', async () => {
    expect(await isFileEntry(answering({ isFile: true }), 'a')).toBe(true);
    expect(await isFileEntry(answering({ isFile: false }), 'a')).toBe(false);
  });

  test('recognises a file that is older than the encryption', async () => {
    expect(await isFileEntry(answering(true, { isFile: true }), 'a')).toBe(
      true,
    );
  });

  test('rejects if it is unknown', async () => {
    await expect(isFileEntry(answering(false), 'a')).rejects.toThrow('a');
    await expect(isFileEntry(answering(true, true), 'a')).rejects.toThrow('a');
  });
});

test.describe('addTagsToMeta', () => {
  const tag = (title) => ({ title });

  test('the stored metadata wins over an entry that is not loaded yet', () => {
    const stored = { id: '1', description: 'text', tags: [tag('a')] };
    expect(addTagsToMeta({ thumbPath: 't' }, stored, [tag('b')], [])).toEqual({
      ...stored,
      thumbPath: 't',
      tags: [tag('a'), tag('b')],
    });
  });

  test('keeps the id of an entry without stored metadata, or adds one', () => {
    expect(addTagsToMeta({ id: '2' }, undefined, [tag('a')], []).id).toBe('2');
    expect(addTagsToMeta({}, undefined, [tag('a')], []).id).toBeTruthy();
  });

  test('returns undefined if all tags are already there', () => {
    const stored = { id: '1', tags: [tag('a')] };
    expect(
      addTagsToMeta(undefined, stored, [tag('a'), tag('b')], ['b']),
    ).toBeUndefined();
  });
});

test.describe('editTagInList', () => {
  const tag = (title) => ({ title, type: 'sidecar' });
  const tags = [tag('a'), tag('b'), tag('c')];
  const titles = (list) => list.map(({ title }) => title);

  test('renames the tag at its place', () => {
    expect(editTagInList(tags, tag('b'), 'x')).toEqual([
      tag('a'),
      tag('x'),
      tag('c'),
    ]);
  });

  test('moves the tag to its new position', () => {
    const moved = { ...tag('c'), position: 0 };
    expect(titles(editTagInList(tags, moved, 'c'))).toEqual(['c', 'a', 'b']);
  });

  test('adds a missing tag, also if there are none yet', () => {
    expect(titles(editTagInList(tags, tag('x'), 'x'))).toEqual([
      'a',
      'b',
      'c',
      'x',
    ]);
    expect(editTagInList(undefined, tag('x'), 'y')).toEqual([tag('y')]);
  });

  test('keeps only one tag if the new title is already there', () => {
    expect(titles(editTagInList(tags, tag('b'), 'a'))).toEqual(['a', 'c']);
  });
});
