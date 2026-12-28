import { describe, expect, test } from '@playwright/test';

import {
  getDroppedEntries,
  getDroppedFolder,
  getSelectedFolder,
} from '-/utils/browserFolder';

const ALL = { includeMeta: true, includeAiChat: true };

const CONTENT = {
  'a.txt': 'hello',
  'sub/deep/b.txt': 'b',
  '.ts/a.txt.json': '{}',
  '.ts/gone.txt.json': '{}',
  '.ts/ai/tsc.json': '{}',
};
const EXPECTED = [
  '.ts/a.txt.json',
  '.ts/ai/tsc.json',
  'a.txt',
  'sub/deep/b.txt',
];

const relPaths = (listing) => listing.files.map((f) => f.relPath).sort();
const readText = async (folder, path) =>
  new TextDecoder().decode(await folder.readFile(path));

/** Like in a browser, `readEntries` returns at most 100 entries at once */
function dirEntry(name, children) {
  return {
    name,
    isDirectory: true,
    createReader: () => {
      const rest = [...children];
      return {
        readEntries: (resolve) => resolve(rest.splice(0, 100)),
      };
    },
  };
}
const fileEntry = (name, content = 'x') => ({
  name,
  isDirectory: false,
  file: (resolve) => resolve(new File([content], name)),
});

const droppedFolder = () =>
  getDroppedFolder(
    dirEntry('photos', [
      fileEntry('a.txt', CONTENT['a.txt']),
      dirEntry('sub', [dirEntry('deep', [fileEntry('b.txt', 'b')])]),
      dirEntry('empty', []),
      dirEntry('.ts', [
        fileEntry('a.txt.json', '{}'),
        fileEntry('gone.txt.json', '{}'),
        dirEntry('ai', [fileEntry('tsc.json', '{}')]),
      ]),
    ]),
  );

const selectedFiles = () =>
  Object.entries(CONTENT).map(([relPath, content]) => {
    const file = new File([content], relPath.split('/').pop());
    Object.defineProperty(file, 'webkitRelativePath', {
      value: 'photos/' + relPath,
    });
    return file;
  });

describe('folders in a browser', () => {
  test('lists and reads a dropped folder', async () => {
    const folder = droppedFolder();
    expect(folder.path).toBe('photos');
    const listing = await folder.list(ALL);
    expect(listing.name).toBe('photos');
    expect(relPaths(listing)).toEqual(EXPECTED);
    expect(listing.emptyDirs).toEqual(['empty']);
    const a = listing.files.find((f) => f.relPath === 'a.txt');
    expect(a.size).toBe(5);
    expect(await readText(folder, a.path)).toBe('hello');
  });

  test('lists and reads a selected folder', async () => {
    const folder = getSelectedFolder(selectedFiles());
    expect(folder.path).toBe('photos');
    const listing = await folder.list(ALL);
    expect(relPaths(listing)).toEqual(EXPECTED);
    const b = listing.files.find((f) => f.relPath === 'sub/deep/b.txt');
    expect(await readText(folder, b.path)).toBe('b');
  });

  test('follows the options', async () => {
    for (const folder of [
      droppedFolder(),
      getSelectedFolder(selectedFiles()),
    ]) {
      const listing = await folder.list({
        includeMeta: false,
        includeAiChat: false,
      });
      expect(relPaths(listing)).toEqual(['a.txt', 'sub/deep/b.txt']);
    }
  });

  test('lists more entries than a browser returns at once', async () => {
    const files = Array.from({ length: 250 }, (_, i) => fileEntry(i + '.txt'));
    const listing = await getDroppedFolder(dirEntry('many', files)).list(ALL);
    expect(listing.files).toHaveLength(250);
  });

  test('reports what can not be read', async () => {
    const fail = (_resolve, reject) => reject(new Error('NotFoundError'));
    const locked = {
      name: 'locked',
      isDirectory: true,
      createReader: () => ({ readEntries: fail }),
    };
    const broken = { name: 'broken', isDirectory: false, file: fail };
    const listing = await getDroppedFolder(
      dirEntry('photos', [fileEntry('a.txt'), locked, broken]),
    ).list(ALL);
    expect(relPaths(listing)).toEqual(['a.txt']);
    expect(listing.unreadable).toEqual(['photos/locked', 'photos/broken']);
  });

  test('returns nothing if no folder is selected', () => {
    expect(getSelectedFolder([])).toBeUndefined();
  });

  test('keeps the order of the dropped files', () => {
    const entry = fileEntry('a.txt');
    const items = [
      { kind: 'string' },
      { kind: 'file', webkitGetAsEntry: () => entry },
      { kind: 'file', webkitGetAsEntry: () => null },
      { kind: 'file' },
    ];
    expect(getDroppedEntries(items)).toEqual([entry, null, null]);
    expect(getDroppedEntries(undefined)).toEqual([]);
  });
});
