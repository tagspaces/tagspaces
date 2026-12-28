import { describe, expect, test } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { listFolderForUpload } from '../../src/main/folderListing';

const ALL = { includeMeta: true, includeAiChat: true };
const NOTHING = { includeMeta: false, includeAiChat: false };

describe('listFolderForUpload', () => {
  let tmpDir;
  let root;

  function addFile(relPath, content = 'x') {
    const filePath = path.join(root, relPath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
  }
  const relPaths = (listing) => listing.files.map((f) => f.relPath).sort();

  test.beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-upload-'));
    root = path.join(tmpDir, 'photos');
    fs.mkdirSync(root);
  });
  test.afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('lists nested files with forward slashes, their size and local path', async () => {
    addFile('a.txt', 'hello');
    addFile(path.join('sub', 'deep', 'b.txt'), '');
    const listing = await listFolderForUpload(root, ALL);
    expect(listing.name).toBe('photos');
    expect(relPaths(listing)).toEqual(['a.txt', 'sub/deep/b.txt']);
    const a = listing.files.find((f) => f.relPath === 'a.txt');
    expect(a.size).toBe(5);
    expect(a.path).toBe(path.join(root, 'a.txt'));
    expect(listing.unreadable).toEqual([]);
  });

  test('ignores a trailing separator in the path of the folder', async () => {
    addFile('a.txt');
    const listing = await listFolderForUpload(root + path.sep, ALL);
    expect(listing.name).toBe('photos');
    expect(relPaths(listing)).toEqual(['a.txt']);
  });

  test('includes the metadata, but not the search index', async () => {
    addFile('a.txt');
    addFile('.ts/a.txt.json', '{}');
    addFile('.ts/tsm.json', '{}');
    addFile('.ts/tsi.json', '[]');
    addFile('.ts/tsft.jsonl', '');
    addFile('sub/tsi.json', 'a file of the user');
    const listing = await listFolderForUpload(root, ALL);
    expect(relPaths(listing)).toEqual([
      '.ts/a.txt.json',
      '.ts/tsm.json',
      'a.txt',
      'sub/tsi.json',
    ]);
  });

  test('excludes the metadata folders on every level', async () => {
    addFile('a.txt');
    addFile('.ts/a.txt.json', '{}');
    addFile('sub/b.txt');
    addFile('sub/.ts/b.txt.jpg');
    const listing = await listFolderForUpload(root, NOTHING);
    expect(relPaths(listing)).toEqual(['a.txt', 'sub/b.txt']);
  });

  test('skips the metadata of files that do not exist anymore', async () => {
    addFile('a.txt');
    addFile('scan.pdf');
    addFile('sub/b.txt');
    for (const name of ['a.txt', 'scan.pdf', 'gone.pdf']) {
      addFile('.ts/' + name + '.json', '{}');
      addFile('.ts/' + name + '.jpg');
      addFile('.ts/' + name + '.txt');
    }
    // exists, but in another folder
    addFile('sub/.ts/a.txt.json', '{}');
    addFile('sub/.ts/b.txt.json', '{}');
    const listing = await listFolderForUpload(root, ALL);
    expect(relPaths(listing)).toEqual([
      '.ts/a.txt.jpg',
      '.ts/a.txt.json',
      '.ts/a.txt.txt',
      '.ts/scan.pdf.jpg',
      '.ts/scan.pdf.json',
      '.ts/scan.pdf.txt',
      'a.txt',
      'scan.pdf',
      'sub/.ts/b.txt.json',
      'sub/b.txt',
    ]);
    expect(listing.unreadable).toEqual([]);
  });

  test('finds the file of the metadata if its name is written differently', async () => {
    addFile('Z\u00fcrich 1.jpg'); // composed
    addFile('.ts/Zu\u0308rich 1.jpg.json', '{}'); // decomposed
    addFile('.ts/' + encodeURIComponent('Z\u00fcrich 1.jpg') + '.jpg');
    addFile('Photo.JPG');
    addFile('.ts/photo.jpg.json', '{}');
    addFile('100%.txt');
    addFile('.ts/100%.txt.json', '{}');
    const listing = await listFolderForUpload(root, ALL);
    expect(listing.files).toHaveLength(7);
  });

  test('keeps the metadata of the folder and everything unknown', async () => {
    const names = ['tsm.json', 'tsl.json', 'tst.jpg', 'tsb.jpg', 'x.dat'];
    names.forEach((name) => addFile('.ts/' + name));
    addFile('.ts/plugin/data.bin');
    const listing = await listFolderForUpload(root, ALL);
    expect(relPaths(listing)).toEqual(
      [...names, 'plugin/data.bin'].map((name) => '.ts/' + name).sort(),
    );
  });

  describe('revisions', () => {
    const fileId = '99c6ee856fba4c2bb198cf10e456366b';
    const folderId = '1b4e28ba-2fa1-11d2-883f-0016d3cca427';
    const goneId = '0d9b8c1e4f5a4c0e9a6f3b2d1c0e9f8b';

    test.beforeEach(() => {
      addFile('a.txt');
      addFile('.ts/a.txt.json', '\uFEFF' + JSON.stringify({ id: fileId }));
      addFile('.ts/tsm.json', JSON.stringify({ id: folderId }));
      addFile('.ts/gone.txt.json', JSON.stringify({ id: goneId }));
      for (const id of [fileId, folderId, goneId]) {
        addFile('.ts/' + id + '/1700000000000.txt');
      }
    });
    const revisions = async () =>
      relPaths(await listFolderForUpload(root, ALL))
        .filter((relPath) => relPath.includes('/1700000000000'))
        .map((relPath) => relPath.split('/')[1]);

    test('are skipped if their file does not exist anymore', async () => {
      expect(await revisions()).toEqual([folderId, fileId]);
    });

    test('are all kept if it is not sure to which file they belong', async () => {
      addFile('.ts/a.txt.json', '{"id": "99c6');
      expect(await revisions()).toEqual([goneId, folderId, fileId]);
    });
  });

  test('includes the AI chat independently of the other metadata', async () => {
    addFile('a.txt');
    addFile('.ts/a.txt.json', '{}');
    addFile('.ts/ai/tsc.json', '{}');
    addFile('.ts/ai/image.png');
    addFile('sub/.ts/ai/tsc.json', '{}');
    const chat = ['.ts/ai/image.png', '.ts/ai/tsc.json'];
    const list = async (includeMeta, includeAiChat) =>
      relPaths(await listFolderForUpload(root, { includeMeta, includeAiChat }));

    expect(await list(true, false)).toEqual(['.ts/a.txt.json', 'a.txt']);
    expect(await list(false, true)).toEqual([
      ...chat,
      'a.txt',
      'sub/.ts/ai/tsc.json',
    ]);
    expect(await list(true, true)).toEqual([
      '.ts/a.txt.json',
      ...chat,
      'a.txt',
      'sub/.ts/ai/tsc.json',
    ]);
  });

  test('does not report empty metadata folders, only the folder with them', async () => {
    addFile('full/a.txt');
    addFile('full/.ts/tsi.json', '[]');
    addFile('onlyIndex/.ts/tsi.json', '[]');
    addFile('onlyChat/.ts/ai/tsc.json', '{}');
    addFile('onlyLeftovers/.ts/gone.txt.json', '{}');
    const listing = await listFolderForUpload(root, {
      includeMeta: true,
      includeAiChat: false,
    });
    expect(relPaths(listing)).toEqual(['full/a.txt']);
    expect(listing.emptyDirs.sort()).toEqual([
      'onlyChat',
      'onlyIndex',
      'onlyLeftovers',
    ]);
  });

  test('keeps hidden files, but not the macOS junk', async () => {
    addFile('.env');
    addFile('.DS_Store');
    addFile('._a.txt');
    const listing = await listFolderForUpload(root, ALL);
    expect(relPaths(listing)).toEqual(['.env']);
  });

  test('reports folders without anything to upload as empty', async () => {
    addFile('full/a.txt');
    fs.mkdirSync(path.join(root, 'empty', 'inner'), { recursive: true });
    addFile('onlyMeta/.ts/tsm.json', '{}');
    expect((await listFolderForUpload(root, NOTHING)).emptyDirs.sort()).toEqual([
      'empty/inner',
      'onlyMeta',
    ]);
    expect((await listFolderForUpload(root, ALL)).emptyDirs).toEqual([
      'empty/inner',
    ]);
  });

  test('reports an empty root folder', async () => {
    expect((await listFolderForUpload(root, ALL)).emptyDirs).toEqual(['']);
  });

  test('reports a missing folder instead of listing nothing', async () => {
    const missing = path.join(tmpDir, 'missing');
    const listing = await listFolderForUpload(missing, ALL);
    expect(listing.unreadable).toEqual([missing]);
    expect(listing.emptyDirs).toEqual([]);
  });

  test('reports a subfolder that can not be read', async () => {
    test.skip(
      process.platform === 'win32' || process.getuid?.() === 0,
      'needs POSIX permissions',
    );
    addFile('a.txt');
    addFile('locked/b.txt');
    const locked = path.join(root, 'locked');
    fs.chmodSync(locked, 0o000);
    try {
      const listing = await listFolderForUpload(root, ALL);
      expect(relPaths(listing)).toEqual(['a.txt']);
      expect(listing.unreadable).toEqual([locked]);
      expect(listing.emptyDirs).toEqual([]);
    } finally {
      fs.chmodSync(locked, 0o755);
    }
  });

  test('follows links to files, reports broken links and links to folders', async () => {
    test.skip(process.platform === 'win32', 'links need extra rights');
    addFile('a.txt', 'hello');
    fs.symlinkSync(path.join(root, 'a.txt'), path.join(root, 'link.txt'));
    fs.symlinkSync(path.join(root, 'gone'), path.join(root, 'broken'));
    fs.symlinkSync(root, path.join(root, 'loop'));
    const listing = await listFolderForUpload(root, ALL);
    expect(relPaths(listing)).toEqual(['a.txt', 'link.txt']);
    expect(listing.unreadable.sort()).toEqual([
      path.join(root, 'broken'),
      path.join(root, 'loop'),
    ]);
  });

  test('reports links to files outside of the folder', async () => {
    test.skip(process.platform === 'win32', 'links need extra rights');
    const secret = path.join(tmpDir, 'secret');
    fs.writeFileSync(secret, 'secret');
    // the name of it starts with the one of the uploaded folder
    fs.mkdirSync(root + '-private');
    fs.writeFileSync(path.join(root + '-private', 'b.txt'), 'secret');
    addFile('a.txt');
    addFile('docs/b.txt');
    addFile('.ts/tsm.json', '{}');
    const links = {
      absolute: secret,
      'docs/relative.txt': '../../secret',
      'docs/sibling.txt': '../../photos-private/b.txt',
      '.ts/hidden': '../../secret',
      // a link to a link in the folder
      indirect: 'absolute',
    };
    Object.entries(links).forEach(([name, target]) =>
      fs.symlinkSync(target, path.join(root, name)),
    );
    const listing = await listFolderForUpload(root, ALL);
    expect(relPaths(listing)).toEqual(['.ts/tsm.json', 'a.txt', 'docs/b.txt']);
    expect(listing.unreadable.sort()).toEqual(
      Object.keys(links)
        .map((name) => path.join(root, name))
        .sort(),
    );
  });

  test('follows links in the folder if it is selected through a link', async () => {
    test.skip(process.platform === 'win32', 'links need extra rights');
    addFile('a.txt', 'hello');
    addFile('sub/b.txt');
    fs.symlinkSync('../a.txt', path.join(root, 'sub', 'link.txt'));
    const link = path.join(tmpDir, 'link-to-photos');
    fs.symlinkSync(root, link);
    const listing = await listFolderForUpload(link, ALL);
    expect(relPaths(listing)).toEqual(['a.txt', 'sub/b.txt', 'sub/link.txt']);
    expect(listing.unreadable).toEqual([]);
  });
});
