/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
require('./helpers/rendererEnv');
const { test, expect } = require('@playwright/test');
const {
  applyAnalysis,
  applyMove,
  applyUndo,
  canMove,
  createRows,
  getFilesToOrganize,
  getMovedPath,
  getNextFile,
  getReadMode,
  getRemoteAiHost,
  getTagsToSave,
  getTargetLabel,
  getUndoIds,
  isAnalysed,
  isUndoFailed,
  isValidTarget,
  MAX_READ_SIZE,
  retryFailed,
  toTagTitles,
} = require('-/services/fileOrganizing');
const { getTaggedPath } = require('-/utils/taggedPath');

const file = (name, props) => ({
  name,
  path: '/src/' + name,
  isFile: true,
  size: 1,
  lmdt: 1,
  ...props,
});
const target = { locationId: 'l1', path: '/dst', label: 'Docs' };
const makeRow = (props) => ({ ...createRows([file('a.txt')])[0], ...props });

test.describe('rows of the files to organize', () => {
  test('text and unknown types come before images, folders are left out', () => {
    const rows = createRows([
      file('b.JPG'),
      file('z.xyz'),
      file('sub', { isFile: false }),
      file('file10.txt'),
      file('a.png'),
      file('file2.pdf'),
    ]);
    expect(rows.map((row) => row.entry.name)).toEqual([
      'file2.pdf',
      'file10.txt',
      'z.xyz',
      'a.png',
      'b.JPG',
    ]);
    expect(rows[0]).toMatchObject({
      id: '/src/file2.pdf',
      status: 'waiting',
      checked: false,
    });
  });

  test('only the selected files are organized, all without a selection', () => {
    const [a, b] = [file('a.txt'), file('b.txt')];
    const folder = file('sub', { isFile: false });
    const entries = [a, folder, b];
    const all = { files: [a, b], onlySelected: false };
    expect(getFilesToOrganize(entries, [])).toEqual(all);
    expect(getFilesToOrganize(entries, undefined)).toEqual(all);
    // the selection has its own copies of the entries
    expect(getFilesToOrganize(entries, [{ ...b }, folder])).toEqual({
      files: [b],
      onlySelected: true,
    });
    // folders and files of other folders cannot be organized here
    const other = file('b.txt', { path: '/other/b.txt' });
    expect(getFilesToOrganize(entries, [folder, other])).toEqual(all);
  });

  test('only a confident suggestion is preselected', () => {
    const row = makeRow({ status: 'analysing' });
    const result = { status: 'suggested', summary: 's', tags: ['t'], target };
    expect(applyAnalysis(row, { ...result, confidence: 'high' })).toMatchObject(
      { ...result, checked: true },
    );
    ['medium', 'low'].forEach((confidence) => {
      expect(applyAnalysis(row, { ...result, confidence }).checked).toBe(false);
    });
    expect(applyAnalysis(row, { status: 'noMatch' }).checked).toBe(false);
  });

  test('an answer does not replace the folder the user chose meanwhile', () => {
    const row = makeRow({ status: 'suggested', target, checked: true });
    expect(
      applyAnalysis(row, {
        status: 'suggested',
        summary: 's',
        tags: ['t'],
        confidence: 'low',
        target: { ...target, path: '/other' },
      }),
    ).toEqual({ ...row, summary: 's', tags: ['t'] });
    expect(applyAnalysis(row, { status: 'failed' })).toEqual(row);
  });

  test('results of a move and of an undo', () => {
    const row = makeRow({ status: 'moving', target, checked: true });
    const moved = applyMove(row, 'moved');
    expect(moved).toMatchObject({
      status: 'moved',
      moved: true,
      checked: false,
    });
    expect(canMove(moved)).toBe(false);

    const conflict = applyMove(row, 'exists');
    expect(conflict).toMatchObject({ status: 'exists', checked: false });
    expect(conflict.moved).toBeFalsy();
    expect(canMove(conflict)).toBe(true);

    // the file is still in the target folder and cannot be moved from there
    const stuck = applyUndo({ ...moved, status: 'moving' }, 'exists');
    expect(stuck).toMatchObject({ status: 'exists', moved: true });
    expect(canMove(stuck)).toBe(false);

    const back = applyUndo({ ...moved, status: 'moving' }, 'moved');
    expect(back).toMatchObject({
      status: 'suggested',
      moved: false,
      checked: false,
    });
    expect(canMove(back)).toBe(true);
  });

  test('a failed undo is told apart from a failed move', () => {
    const row = makeRow({ status: 'moving', target });
    const moved = applyMove(row, 'moved');
    expect(isUndoFailed(moved)).toBe(false);
    expect(isUndoFailed({ ...moved, status: 'moving' })).toBe(false);
    ['exists', 'missingFolder', 'failed'].forEach((outcome) => {
      expect(isUndoFailed(applyMove(row, outcome))).toBe(false);
      expect(isUndoFailed(applyUndo(moved, outcome))).toBe(true);
    });
    expect(isUndoFailed(applyUndo(moved, 'moved'))).toBe(false);
  });

  test('a file which could not be moved back stays in the undo list', () => {
    const [a, b, c] = createRows(['a', 'b', 'c'].map((name) => file(name)));
    const rows = [
      applyUndo(applyMove(a, 'moved'), 'exists'),
      applyMove(b, 'moved'),
      applyMove(c, 'moved'),
    ];
    // b was moved before and its undo was not tried
    expect(getUndoIds(rows, [a.id, b.id], [c.id])).toEqual([a.id, c.id]);
    // nothing was moved, so there is no other last move
    expect(getUndoIds(rows, [a.id, b.id], [])).toEqual([a.id, b.id]);
  });

  test('without a target or while it is moved a file cannot be moved', () => {
    expect(canMove(makeRow({ status: 'noMatch' }))).toBe(false);
    expect(canMove(makeRow({ status: 'moving', target }))).toBe(false);
  });

  test('a new start repeats failed analyses, but not failed moves', () => {
    const rows = [
      makeRow({ status: 'failed' }),
      makeRow({ status: 'failed', target }),
      makeRow({ status: 'noMatch' }),
    ];
    const next = retryFailed(rows);
    expect(next.map((row) => row.status)).toEqual([
      'waiting',
      'failed',
      'noMatch',
    ]);
    // unchanged rows are not rendered again
    expect(next[1]).toBe(rows[1]);
    expect(next.map(isAnalysed)).toEqual([false, true, true]);
    expect(isAnalysed(makeRow({ status: 'analysing' }))).toBe(false);
  });

  test('the next file of the preview is the next one which is not moved', () => {
    const rows = createRows(['a', 'b', 'c', 'd'].map((name) => file(name)));
    rows[1] = { ...rows[1], moved: true };
    expect(getNextFile(rows, '/src/a')).toBe(rows[2]);
    expect(getNextFile(rows, '/src/c')).toBe(rows[3]);
    expect(getNextFile(rows, '/src/d')).toBeUndefined();
    expect(getNextFile(rows, '/src/unknown')).toBeUndefined();
  });
});

test.describe('what is read of a file', () => {
  [
    ['a.txt', 'text'],
    ['a.MD', 'text'],
    ['a.html', 'html'],
    ['a.PDF', 'pdf'],
    ['a.jpg', 'image'],
    ['a.zip', 'name'],
    ['noextension', 'name'],
  ].forEach(([name, mode]) => {
    test(`${name}: ${mode}`, () => {
      expect(getReadMode(file(name), true)).toBe(mode);
      // larger files are judged by name
      expect(getReadMode(file(name, { size: MAX_READ_SIZE }), true)).toBe(mode);
      expect(getReadMode(file(name, { size: MAX_READ_SIZE + 1 }), true)).toBe(
        'name',
      );
    });
  });

  test('images only with a model for them', () => {
    expect(getReadMode(file('a.png'), false)).toBe('name');
    expect(getReadMode(file('a.txt'), false)).toBe('text');
  });

  test('the limit is 10 MB', () => {
    expect(MAX_READ_SIZE).toBe(10 * 1024 * 1024);
  });
});

test.describe('targets', () => {
  [
    // [name, root, current folder, valid folders, invalid folders]
    [
      'local',
      '/Users/me/docs',
      '/Users/me/docs/in',
      ['/Users/me/docs', '/Users/me/docs/in/sub/'],
      ['/Users/me/docs/in', '/Users/me/docs/in/', '/Users/me/docs2', '/'],
    ],
    [
      'Windows',
      'C:\\docs\\',
      'C:\\docs\\in',
      ['C:\\docs', 'C:\\docs\\out', 'C:/docs/out'],
      ['C:\\docs\\in\\', 'C:/docs/in', 'C:\\other', 'D:\\docs\\out'],
    ],
    [
      'S3 with a folder',
      'my-folder/',
      'my-folder/in/',
      ['/my-folder/sub', 'my-folder/sub/', 'my-folder'],
      ['/my-folder/in', 'my-folder/in/', 'my-folder2/sub', ''],
    ],
    ['S3 root', '', 'in/', ['', '/sub', 'sub/'], ['/in', 'in/']],
    ['S3 root opened', '', '', ['sub/'], ['', '/']],
  ].forEach(([name, root, source, valid, invalid]) => {
    test(`inside of the location, but not the current folder (${name})`, () => {
      valid.forEach((dir) => {
        expect(isValidTarget(dir, root, source), dir).toBe(true);
      });
      invalid.forEach((dir) => {
        expect(isValidTarget(dir, root, source), dir).toBe(false);
      });
    });
  });

  test('label of the folder', () => {
    expect(getTargetLabel('Docs', '/a/docs', '/a/docs/Tax/2026/')).toBe(
      'Docs / Tax / 2026',
    );
    expect(getTargetLabel('Docs', 'C:\\docs', 'C:\\docs\\Tax')).toBe(
      'Docs / Tax',
    );
    expect(getTargetLabel('Docs', '/a/docs', '/a/docs')).toBe('Docs');
    expect(getTargetLabel('S3', 'my-folder/', '/my-folder/Tax')).toBe(
      'S3 / Tax',
    );
    expect(getTargetLabel('S3', '', 'Tax/')).toBe('S3 / Tax');
  });

  test('path of a moved file', () => {
    expect(getMovedPath('/src/a.txt', '/dst/', '/')).toBe('/dst/a.txt');
    expect(getMovedPath('C:\\src\\a.txt', 'C:\\dst', '\\')).toBe(
      'C:\\dst\\a.txt',
    );
    expect(getMovedPath('in/a.txt', '', '/')).toBe('/a.txt');
  });
});

test.describe('suggested tags', () => {
  test('titles are safe in a file name', () => {
    expect(
      toTagTitles([
        'Energy Supplier',
        '../etc/passwd',
        'a\\b[c]',
        'snake_case, x',
        'Rechnung für Öl 2026 lang',
        ' ',
        'energy-supplier',
      ]),
    ).toEqual([
      'energy-supplier',
      'etc-passwd',
      'a-b-c',
      'snake-case-x',
      'rechnung-für-öl',
    ]);
  });

  test('only those the file does not have yet', () => {
    expect(getTagsToSave(['invoice', 'tax'], ['Invoice'])).toEqual(['tax']);
    expect(getTagsToSave(undefined, ['a'])).toEqual([]);
  });

  test('path of a tagged file', () => {
    const options = {
      dirSeparator: '/',
      tagDelimiter: ' ',
      prefixTagContainer: '',
      filenameTagPlacedAtEnd: true,
    };
    expect(getTaggedPath('/src/a.txt', [], options)).toBe('/src/a.txt');
    expect(getTaggedPath('/src/a.txt', ['x', 'y'], options)).toBe(
      '/src/a[x y].txt',
    );
    expect(getTaggedPath('/src/a[x].txt', ['x', 'y'], options)).toBe(
      '/src/a[x y].txt',
    );
    expect(getTaggedPath('a.txt', ['x'], options)).toBe('a[x].txt');
    expect(
      getTaggedPath('C:\\src\\a.txt', ['x'], {
        ...options,
        dirSeparator: '\\',
        filenameTagPlacedAtEnd: false,
      }),
    ).toBe('C:\\src\\[x]a.txt');
  });
});

const ai = (url, props) => ({ engine: 'ollama', url, ...props });

test('host of an AI outside of the local network', () => {
  [
    undefined,
    '',
    'localhost',
    ':11434',
    'http://127.0.0.1:11434',
    'http://192.168.1.5:1234/v1',
    'http://nas.local',
  ].forEach((url) => {
    expect(getRemoteAiHost(ai(url)), url).toBeUndefined();
  });
  expect(getRemoteAiHost(undefined)).toBeUndefined();
  expect(getRemoteAiHost(ai('https://api.example.com/v1'))).toBe(
    'api.example.com',
  );
  expect(getRemoteAiHost(ai('ai.example.com:11434'))).toBe('ai.example.com');
});

test('a cloud model of a local Ollama runs on the servers of Ollama', () => {
  const url = 'http://localhost:11434';
  ['gpt-oss:120b-cloud', 'glm-4.6:cloud'].forEach((model) => {
    ['defaultTextModel', 'defaultImageModel'].forEach((key) => {
      expect(getRemoteAiHost(ai(url, { [key]: model })), model).toBe(
        'ollama.com',
      );
    });
    expect(
      getRemoteAiHost(
        ai(url, { engine: 'openai-compatible', defaultTextModel: model }),
      ),
    ).toBeUndefined();
    // the server which gets the files first
    expect(
      getRemoteAiHost(ai('https://ai.example.com', { defaultTextModel: model })),
    ).toBe('ai.example.com');
  });
  ['llama3.2:latest', 'cloud', 'cloud-model:7b', 'mycloud'].forEach((model) => {
    expect(
      getRemoteAiHost(ai(url, { defaultTextModel: model })),
      model,
    ).toBeUndefined();
  });
});
