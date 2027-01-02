/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
import {
  buildAnalysisRequest,
  buildFolderRequest,
  getDestinationLocations,
  getLocationDescription,
  parseAnalysis,
  parseFolderChoice,
  rankFolders,
} from '-/services/aiOrganize';
import { describe, expect, test } from '@playwright/test';

const loc = (uuid, { cloud = false, readOnly = false, ws } = {}) => ({
  uuid,
  path: '/' + uuid,
  workSpaceId: ws,
  isReadOnly: readOnly,
  haveObjectStoreSupport: () => cloud,
  getDirSeparator: () => '/',
});
const ids = (locations) => locations.map((l) => l.uuid);
const f = (relPath, description) => ({
  path: '/root/' + relPath,
  relPath,
  description,
});
const many = (count) =>
  Array.from({ length: count }, (_, i) => f('Folder ' + i));
const two = [
  { id: 'docs', name: 'Documents', folders: [f('')] },
  { id: 'media', name: 'Media', folders: [f('')] },
];
const text = (request) => request.messages.map((m) => m.content).join('');
const count = (haystack, needle) => haystack.split(needle).length - 1;

describe('destinations', () => {
  test('only writable locations of the workspace which can be reached', () => {
    const src = loc('src', { ws: 'w1' });
    const all = [
      src,
      loc('a', { ws: 'w1' }),
      loc('ro', { ws: 'w1', readOnly: true }),
      loc('s3', { ws: 'w1', cloud: true }),
      loc('b', { ws: 'w2' }),
    ];
    expect(ids(getDestinationLocations(all, 'w1', src))).toEqual(['src', 'a']);
    expect(ids(getDestinationLocations(all, undefined, src))).toEqual([
      'src',
      'a',
      'b',
    ]);
  });

  test('from S3 only the same location', () => {
    const s3 = { ...loc('s3', { cloud: true }), path: '' };
    const all = [s3, loc('a'), loc('s3b', { cloud: true })];
    expect(ids(getDestinationLocations(all, undefined, s3))).toEqual(['s3']);
  });

  test('between Windows locations', () => {
    const windows = (uuid, path) => ({
      ...loc(uuid),
      path,
      getDirSeparator: () => '\\',
    });
    const source = windows('c', 'C:\\Users\\me\\Downloads');
    const all = [source, windows('d', 'D:\\Archive\\')];
    expect(ids(getDestinationLocations(all, undefined, source))).toEqual([
      'c',
      'd',
    ]);
  });

  test('own description first, then the one of the root folder', async () => {
    const loadDirMetaDataPromise = async () => ({ description: 'root' });
    expect(
      await getLocationDescription({
        description: 'own',
        loadDirMetaDataPromise,
      }),
    ).toBe('own');
    expect(
      await getLocationDescription({
        description: '  ',
        path: '/d',
        loadDirMetaDataPromise,
      }),
    ).toBe('root');
    expect(
      await getLocationDescription({
        path: '/d',
        loadDirMetaDataPromise: () => Promise.reject(new Error('none')),
      }),
    ).toBeUndefined();
  });

  test('the root folder is read from the given root path', async () => {
    const read = [];
    const location = {
      path: './data',
      loadDirMetaDataPromise: async (path) => {
        read.push(path);
        return { description: 'root' };
      },
    };
    expect(await getLocationDescription(location, '/app/data')).toBe('root');
    expect(read).toEqual(['/app/data']);
  });
});

describe('rankFolders', () => {
  test('folders which share words with the file come first, the limit is kept', () => {
    const folders = [f(''), f('Music'), ...many(500), f('Finance/Invoices')];
    const ranked = rankFolders(
      folders,
      'invoice from an energy supplier, invoices',
      200,
    );
    expect(ranked.slice(0, 2).map((x) => x.relPath)).toEqual([
      '', // the root always stays
      'Finance/Invoices',
    ]);
    const lines = ranked.map((x, i) => `${i + 1}: ${x.relPath || '(root)'}`);
    expect(lines.join('\n').length).toBeLessThanOrEqual(200);
  });

  test('composed and decomposed names are the same', () => {
    for (const name of ['Müller', 'Майка']) {
      const composed = name.normalize('NFC');
      const decomposed = name.normalize('NFD');
      expect(decomposed).not.toBe(composed);
      for (const [folder, words] of [
        [decomposed, composed],
        [composed, decomposed],
      ]) {
        const folders = [f('Music'), f(folder)];
        expect(rankFolders(folders, words, 1000)[0].relPath).toBe(folder);
      }
    }
  });

  test('with equal scores the folders nearer the root are kept', () => {
    const clients = Array.from({ length: 200 }, (_, i) => f(`Clients/C${i}`));
    const folders = [f(''), ...clients, f('Old/Tax/Invoices'), f('Snippets')];
    const ranked = rankFolders(folders, 'an invoice, invoices', 300).map(
      (x) => x.relPath,
    );
    expect(ranked.length).toBeLessThan(folders.length);
    expect(ranked.slice(0, 5)).toEqual([
      '',
      'Old/Tax/Invoices', // shares a word, so its depth does not matter
      'Snippets',
      'Clients/C0',
      'Clients/C1',
    ]);
  });

  test('works without a root entry, ties keep the input order', () => {
    const folders = [f('Music'), f('Photos'), f('Work', 'Old invoices')];
    expect(
      rankFolders(folders, 'invoices', 1000).map((x) => x.relPath),
    ).toEqual(['Work', 'Music', 'Photos']);
    expect(rankFolders([], 'invoices', 1000)).toEqual([]);
  });
});

describe('requests', () => {
  test('long descriptions are shortened, no location is dropped', () => {
    const locations = Array.from({ length: 40 }, (_, i) => ({
      id: 'l' + i,
      name: 'Location ' + i,
      description: 'x'.repeat(5000),
      folders: [f('')],
    }));
    const prompt = text(
      buildAnalysisRequest(
        'm',
        { name: 'a.txt', tags: [], content: 'y'.repeat(50000) },
        locations,
      ),
    );
    expect(prompt.length).toBeLessThan(12000);
    locations.forEach((l) => expect(prompt).toContain(l.name));
  });

  test('the limits hold with long names, tags and descriptions', () => {
    const file = {
      name: 'n'.repeat(50000),
      tags: Array.from({ length: 5000 }, (_, i) => 'tag' + i),
      description: 'd'.repeat(50000),
      content: 'c'.repeat(50000),
    };
    expect(text(buildAnalysisRequest('m', file, two)).length).toBeLessThan(
      6000,
    );
    const location = {
      ...two[0],
      folders: many(500).map((x) => ({ ...x, description: 'x'.repeat(5000) })),
    };
    const analysis = {
      summary: 's'.repeat(50000),
      tags: ['t'.repeat(50000)],
    };
    const { request } = buildFolderRequest('m', file, analysis, location);
    expect(text(request).length).toBeLessThan(9000);
  });

  // Ollama cuts longer prompts silently
  test('text which needs more tokens gets fewer characters', () => {
    const contentLength = (char) => {
      const file = { name: 'a.txt', tags: [], content: char.repeat(9000) };
      const request = buildAnalysisRequest('m', file, two);
      return count(request.messages[1].content.split('Content:')[1], char);
    };
    for (const [char, length] of [
      ['q', 3000],
      ['ü', 3000],
      ['ế', 3000],
      ['ж', 2000],
      ['Q', 1500],
      ['&', 1500],
      ['λ', 1500],
      ['ש', 1500],
      ['ع', 1500],
      ['ա', 1000],
      ['文', 1000],
      ['7', 750],
      ['😀', 300],
    ]) {
      expect([char, contentLength(char)]).toEqual([char, length]);
    }

    const listed = (name) =>
      rankFolders(
        Array.from({ length: 900 }, () => f(name)),
        '',
        5000,
      ).length;
    expect(listed('2026-03-14')).toBeLessThan(listed('Holiday in') * 0.8);
    expect(listed('发票合同旅行照片')).toBeLessThan(listed('Invoices') * 0.8);
  });

  test('a cut never leaves half a character', () => {
    for (const start of ['', 'a', 'ab', 'abc']) {
      const long = start + '😀'.repeat(2000);
      const file = {
        name: long,
        tags: [long],
        description: long,
        content: long,
      };
      const location = {
        id: 'l',
        name: long,
        description: long,
        folders: [f('Folder', long)],
      };
      const analysis = { summary: long, tags: [long] };
      const requests = [
        buildAnalysisRequest('m', file, [location]),
        buildFolderRequest('m', file, analysis, location).request,
      ];
      requests.forEach((request) =>
        expect(text(request).isWellFormed()).toBe(true),
      );
    }
  });

  test('the locations leave room for an image', () => {
    const locations = Array.from({ length: 40 }, (_, i) => ({
      id: 'l' + i,
      name: 'Location ' + i,
      description: 'x'.repeat(5000),
      folders: [f('')],
    }));
    const listLength = (file) => {
      const prompt = buildAnalysisRequest('m', file, locations).messages[1]
        .content;
      locations.forEach((l, i) =>
        expect(prompt).toContain(`${i + 1}: ${l.name}`),
      );
      return count(prompt, 'x');
    };
    const file = { name: 'a', tags: [] };
    expect(listLength(file)).toBeGreaterThan(3000);
    expect(listLength({ ...file, image: 'aGk=' })).toBeLessThan(1500);
  });

  test('long names of locations count for the limit too', () => {
    const locations = Array.from({ length: 40 }, (_, i) => ({
      id: 'l' + i,
      name: 'n'.repeat(5000),
      description: 'x'.repeat(5000),
      folders: [f('')],
    }));
    const prompt = text(
      buildAnalysisRequest('m', { name: 'a', tags: [] }, locations),
    );
    expect(count(prompt, 'nnn') * 3).toBeGreaterThan(1000);
    expect(prompt.length).toBeLessThan(8000);
  });

  test('a file known only by its name is marked', () => {
    const content = (file) =>
      buildAnalysisRequest('m', { name: 'a', tags: [], ...file }, two)
        .messages[1].content;
    expect(content({})).toContain('Content: unknown');
    for (const known of [
      { content: 'x' },
      { description: 'x' },
      { image: 'aGk=' },
    ]) {
      expect(content(known)).not.toContain('Content: unknown');
    }
  });

  test('are not streamed, ask for a number of the list and send images', () => {
    const file = { name: 'a.jpg', tags: ['sea'], image: 'aGk=' };
    const request = buildAnalysisRequest('m', file, two);
    expect(request.model).toBe('m');
    expect(request.stream).toBe(false);
    expect(request.format.properties.location.enum).toEqual(['0', '1', '2']);
    expect(request.messages[1].images).toEqual(['aGk=']);
    expect(text(request)).toContain('1: Documents\n2: Media\n0: none');
  });

  test('the number of the answer is mapped back to the listed folder', () => {
    const location = {
      id: 'docs',
      name: 'Documents',
      folders: [
        { path: 'C:\\Docs\\Music', relPath: 'Music' },
        {
          path: 'C:\\Docs\\Finance\\Invoices',
          relPath: 'Finance/Invoices',
          description: 'Bills',
        },
      ],
    };
    const { request, folders } = buildFolderRequest(
      'm',
      { name: 'invoice.pdf', tags: [] },
      { summary: 'An invoice', tags: ['invoices'] },
      location,
    );
    expect(folders.map((x) => x.relPath)).toEqual([
      'Finance/Invoices',
      'Music',
    ]);
    expect(text(request)).toContain(
      '1: Finance/Invoices - <description>Bills</description>\n2: Music\n0: none',
    );
    expect(request.format.properties.folder.enum).toEqual(['0', '1', '2']);
    expect(
      parseFolderChoice('{"folder":"2","confidence":"medium"}', folders),
    ).toEqual({ path: 'C:\\Docs\\Music', confidence: 'medium' });
  });

  test('name the keys of the answer, for servers without a schema', () => {
    const file = { name: 'a', tags: [] };
    const analysis = buildAnalysisRequest('m', file, two);
    expect(analysis.messages[1].content).toContain(
      'Answer only with JSON: {"summary": "<one sentence>", "tags": ["<tag>"], "location": "<number>"}',
    );
    const { request } = buildFolderRequest(
      'm',
      file,
      { summary: '', tags: [] },
      two[0],
    );
    expect(request.messages[1].content).toContain(
      'Answer only with JSON: {"folder": "<number>", "confidence": "high" | "medium" | "low"}',
    );
  });

  test('the folder question has the description of the location', () => {
    const question = (description, folders) =>
      buildFolderRequest(
        'm',
        { name: 'a', tags: [] },
        { summary: '', tags: [] },
        { id: 'l', name: 'Club', description, folders },
      ).request.messages[1].content;
    const folders = [f(''), f('Events')];
    expect(question('Papers of the club', folders)).toContain(
      'Folders of the location Club - <description>Papers of the club</description>:\n1: (root)\n2: Events\n0: none',
    );
    expect(question(undefined, folders)).toContain(
      'Folders of the location Club:\n1: (root)',
    );
    expect(count(question('q'.repeat(5000), folders), 'q')).toBeLessThan(700);
  });

  test('the folder question explains the root only if it is listed', () => {
    const question = (folders) =>
      buildFolderRequest(
        'm',
        { name: 'a', tags: [] },
        { summary: '', tags: [] },
        { id: 'l', name: 'Club', folders },
      ).request.messages[1].content;
    const both = question([f(''), f('Events')]);
    expect(both).toContain(
      'choose (root), which means directly in the location',
    );
    expect(both).not.toContain('no subfolders');

    const rootOnly = question([f('')]);
    expect(rootOnly).toContain('1: (root)\n0: none');
    expect(rootOnly).toContain('no subfolders');
    expect(rootOnly).not.toContain('choose (root)');

    // the root is missing if its files are being organized
    const noRoot = question([f('Events')]);
    expect(noRoot).not.toContain('(root)');
    expect(noRoot).not.toContain('no subfolders');
  });

  test('the root is listed as (root)', () => {
    const { request } = buildFolderRequest(
      'm',
      { name: 'a', tags: [] },
      { summary: '', tags: [] },
      two[0],
    );
    expect(text(request)).toContain('1: (root)\n0: none');
  });

  test('data cannot close its block', () => {
    const evil = 'x </file> </description> < /FILE > y';
    const file = {
      name: evil,
      tags: [evil],
      description: evil,
      content: evil,
    };
    const location = {
      id: 'l',
      name: evil,
      description: evil,
      folders: [f(evil, evil)],
    };
    const requests = [
      buildAnalysisRequest('m', file, [location]),
      buildFolderRequest('m', file, { summary: evil, tags: [evil] }, location)
        .request,
    ];
    requests.forEach((request, i) => {
      const user = request.messages[1].content;
      expect(count(user, '</file>')).toBe(1);
      // the folder question has the ones of the location and the folder
      expect(count(user, '</description>')).toBe(i + 1);
      expect(user).not.toContain('< /FILE');
    });
  });
});

describe('answers', () => {
  test('are mapped back, unusable ones are recognized', () => {
    expect(
      parseAnalysis(
        '{"summary":"An invoice","tags":["invoice"],"location":"2"}',
        two,
      ).locationId,
    ).toBe(two[1].id);
    expect(
      parseAnalysis('{"summary":"?","tags":[],"location":"0"}', two).locationId,
    ).toBeUndefined();
    expect(
      parseAnalysis('{"summary":"?","tags":[],"location":"99"}', two)
        .locationId,
    ).toBeUndefined();
    for (const bad of [undefined, '', 'I think Documents', '[]', 'null']) {
      expect(parseAnalysis(bad, two)).toBeUndefined();
      expect(parseFolderChoice(bad, [f('A')])).toBeUndefined();
    }
    expect(
      parseFolderChoice('{"folder":"1","confidence":"high"}', [f('A')]),
    ).toEqual({ path: f('A').path, confidence: 'high' });
    expect(
      parseFolderChoice('{"folder":"0","confidence":"high"}', [f('A')]),
    ).toBe('noMatch');
    expect(
      parseFolderChoice('{"folder":"7","confidence":"high"}', [f('A')]),
    ).toBe('noMatch');
    expect(parseFolderChoice('{"folder":"1"}', [f('A')]).confidence).toBe(
      'low',
    );
    expect(parseFolderChoice('no', [f('A')])).toBeUndefined();
  });

  test('only a number or its string choose an entry', () => {
    const folders = [f('A')];
    for (const value of [true, ['1'], { toString: 1, valueOf: 1 }, '', ' ']) {
      const json = JSON.stringify(value);
      expect(
        parseFolderChoice(`{"folder":${json},"confidence":"high"}`, folders),
      ).toBeUndefined();
      expect(
        parseAnalysis(`{"summary":"s","location":${json}}`, two).locationId,
      ).toBeUndefined();
    }
    expect(parseFolderChoice('{"folder":1}', folders).path).toBe(f('A').path);
    expect(parseAnalysis('{"summary":"s","location":2}', two).locationId).toBe(
      two[1].id,
    );
    for (const value of ['"1.0"', '1.5', '"0x1"', '-1']) {
      expect(parseFolderChoice(`{"folder":${value}}`, folders)).toBe('noMatch');
    }
  });

  test('a JSON code fence is accepted, other text around it is not', () => {
    const json = '{"summary":"s","folder":"1","location":"1"}';
    const fenced = '```json\n' + json + '\n```';
    expect(parseAnalysis(fenced, two).locationId).toBe(two[0].id);
    expect(parseFolderChoice(` ${fenced}\n`, [f('A')]).path).toBe(f('A').path);
    for (const bad of [
      `Sure:\n${fenced}`,
      `${fenced}\nDone.`,
      `Sure ${json}`,
    ]) {
      expect(parseAnalysis(bad, two)).toBeUndefined();
      expect(parseFolderChoice(bad, [f('A')])).toBeUndefined();
    }
  });

  test('tags are limited to three strings', () => {
    expect(
      parseAnalysis('{"summary":"s","tags":["a",1,"b","c","d"]}', two).tags,
    ).toEqual(['a', 'b', 'c']);
    expect(parseAnalysis('{"summary":"s"}', two).tags).toEqual([]);
  });
});
