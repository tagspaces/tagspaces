/*
 * Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved.
 */
import fse from 'fs-extra';
import os from 'os';
import pathLib from 'path';
import { getS3File, listS3Keys } from '../s3rver/S3DataRefresh';
import { expect, test } from './fixtures';
import {
  clickOn,
  dnd,
  dropFromOutside,
  dropUntilVisible,
  expectElementExist,
  getGridFileSelector,
  openFolder,
  reloadDirectory,
} from './general.helpers';
import { startTestingApp, stopApp } from './hook';
import {
  createPwLocation,
  createS3Location,
  defaultLocationName,
  openLocationMenu,
} from './location.helpers';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';

let tmpDir;
let web;
let s3Dir;

// the project for local Electron tests runs the ones tagged with s3 too
test.skip(({ isS3 }) => !isS3, 'Needs an S3 location');

test.beforeAll(async ({ isWeb, isS3, webServerPort }, testInfo) => {
  web = isWeb;
  await startTestingApp({ isWeb, isS3, webServerPort, testInfo });
  await closeWelcomePlaywright();
});

test.afterAll(async () => {
  await stopApp();
});

test.beforeEach(async ({ testDataDir }) => {
  s3Dir = testDataDir;
  tmpDir = await fse.mkdtemp(pathLib.join(os.tmpdir(), 'ts-e2e-upload-'));
  await createS3Location('', defaultLocationName, true);
  await closeWelcomePlaywright();
  await clickOn('[data-tid=location_' + defaultLocationName + ']');
  await expectElementExist(getGridFileSelector('empty_folder'), true, 15000);
});

test.afterEach(async () => {
  await clearDataStorage();
  await fse.remove(tmpDir);
});

/** Every test uses its own folder name: the bucket is shared by all of them */
async function createSourceFolder(name) {
  const root = pathLib.join(tmpDir, name);
  const files = {
    'a.txt': 'local a',
    'sub/deep/b.txt': 'local b',
    '.ts/a.txt.json': JSON.stringify({ id: 'x', tags: [{ title: 'beach' }] }),
    '.ts/tsi.json': '[]',
    '.ts/deleted.txt.json': '{"id":"z"}',
    '.ts/ai/tsc.json': '{"history":[]}',
    'sub/.ts/tsm.json': '{"id":"y"}',
  };
  for (const [relPath, content] of Object.entries(files)) {
    await fse.outputFile(pathLib.join(root, relPath), content);
  }
  await fse.mkdirp(pathLib.join(root, 'empty'));
  return root;
}

async function uploadWithMenu(folderPath, includeMeta, includeAiChat) {
  if (!web) {
    // the native dialog can not be controlled by Playwright
    await global.app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [path],
      });
    }, folderPath);
  }
  await clickOn('[data-tid=folderContainerOpenDirMenu]');
  await clickOn('[data-tid=createNewSubmenuTID]');
  if (web) {
    const chooserOpened = global.client.waitForEvent('filechooser');
    await clickOn('[data-tid=uploadFolderTID]');
    await (await chooserOpened).setFiles(folderPath);
  } else {
    await clickOn('[data-tid=uploadFolderTID]');
  }
  await confirmUpload(includeMeta, includeAiChat);
}

async function confirmUpload(includeMeta = true, includeAiChat = false) {
  const toggle = '[data-tid=uploadFolderIncludeMetaTID] input';
  await expect(global.client.locator(toggle)).toBeChecked();
  if (!includeMeta) {
    await global.client.uncheck(toggle);
  }
  const chatToggle = '[data-tid=uploadFolderIncludeAiChatTID] input';
  await expect(global.client.locator(chatToggle)).not.toBeChecked();
  if (includeAiChat) {
    await global.client.check(chatToggle);
  }
  await clickOn('[data-tid=confirmUploadFolderTID]');
}

/** Opens tmpDir as a local location, the S3 one stays in the sidebar */
async function openLocalLocation(entryNames, isReadOnly = false) {
  await createPwLocation(tmpDir, 'upl-local', false, false, isReadOnly);
  await clickOn('[data-tid=location_upl-local]');
  for (const name of entryNames) {
    await expectElementExist(getGridFileSelector(name), true, 10000);
  }
}

/** The next test expects the default S3 location to be the last one */
async function removeLocation(name) {
  await openLocationMenu(name);
  await clickOn('[data-tid=removeLocation]');
  await clickOn('[data-tid=confirmDeleteLocationDialog]');
  await expect(
    global.client.locator('[data-tid=location_' + name + ']'),
  ).toHaveCount(0);
}

/** Closes the message too, so the next one can not be mistaken for it */
async function expectRefused(drop) {
  const message = global.client.locator('[data-tid=notificationTID]', {
    hasText: 'read-only mode',
  });
  await dropUntilVisible(drop, message);
  await message.getByRole('button').click();
  await expect(message).toHaveCount(0);
}

const finishUpload = () => clickOn('[data-tid=uploadCloseAndClearTID]');

/** Something dropped while the dialog is still closing is lost */
async function finishUploadBeforeDrop() {
  await finishUpload();
  // closed dialogs can stay in the page, but hidden
  await expect(global.client.locator('.MuiDialog-root:visible')).toHaveCount(0);
}

/** The message of an earlier upload can still be there */
const expectMessage = (text) =>
  expect(
    global.client.locator('[data-tid=notificationTID]', { hasText: text }),
  ).toBeVisible({ timeout: 15000 });

test.describe('TST11 - Upload folders to S3', () => {
  test('TST1101 - Upload a folder with its metadata [web,s3,electron]', async () => {
    const root = await createSourceFolder('upl-meta');
    await uploadWithMenu(root);
    await finishUpload();

    const keys = await listS3Keys('upl-meta/');
    expect(keys).toEqual(
      expect.arrayContaining([
        'upl-meta/.ts/a.txt.json',
        'upl-meta/a.txt',
        'upl-meta/sub/.ts/tsm.json',
        'upl-meta/sub/deep/b.txt',
      ]),
    );
    expect(keys).not.toContain('upl-meta/.ts/tsi.json');
    expect(keys).not.toContain('upl-meta/.ts/deleted.txt.json');
    // private, has to be switched on
    expect(keys).not.toContain('upl-meta/.ts/ai/tsc.json');
    // browsers do not tell about empty folders selected with the menu
    expect(keys.some((key) => key.startsWith('upl-meta/empty/'))).toBe(!web);
    expect(await getS3File('upl-meta/sub/deep/b.txt')).toBe('local b');

    // shown without a reload, and still there after it
    const folder = getGridFileSelector('upl-meta');
    await expectElementExist(folder, true, 10000);
    await reloadDirectory();
    await expectElementExist(folder, true, 10000);
  });

  test('TST1102 - Upload a folder without the .ts folders [web,s3,electron]', async () => {
    const root = await createSourceFolder('upl-nometa');
    await uploadWithMenu(root, false);
    await finishUpload();

    const keys = await listS3Keys('upl-nometa/');
    expect(keys).toEqual(
      expect.arrayContaining(['upl-nometa/a.txt', 'upl-nometa/sub/deep/b.txt']),
    );
    // the new empty folder gets its own metadata, as every folder on S3
    expect(
      keys.filter(
        (key) =>
          key.includes('/.ts/') && !key.startsWith('upl-nometa/empty/.ts/'),
      ),
    ).toEqual([]);
  });

  test('TST1103 - Uploading again keeps existing files and adds new ones [web,s3,electron]', async () => {
    const root = await createSourceFolder('upl-again');
    await uploadWithMenu(root);
    await finishUpload();
    await expectElementExist(getGridFileSelector('upl-again'), true, 10000);

    await fse.outputFile(pathLib.join(root, 'a.txt'), 'changed');
    // "a" is a prefix of "a.txt", it must not be taken for an existing file
    await fse.outputFile(pathLib.join(root, 'a'), 'new file');
    await uploadWithMenu(root);
    await finishUpload();

    expect(await getS3File('upl-again/a.txt')).toBe('local a');
    expect(await getS3File('upl-again/a')).toBe('new file');
    await expect(
      global.client.locator(getGridFileSelector('upl-again')),
    ).toHaveCount(1);
  });

  test('TST1104 - Drop a folder together with a file [web,s3,electron]', async () => {
    const root = await createSourceFolder('upl-drop');
    const droppedFile = pathLib.join(tmpDir, 'upl-dropped.txt');
    await fse.outputFile(droppedFile, 'dropped');

    await dropFromOutside(getGridFileSelector('empty_folder'), [
      root,
      droppedFile,
    ]);
    await confirmUpload();

    await expect
      .poll(() => listS3Keys('empty_folder/upl-'), { timeout: 15000 })
      .toEqual(
        expect.arrayContaining([
          'empty_folder/upl-drop/.ts/a.txt.json',
          'empty_folder/upl-drop/a.txt',
          'empty_folder/upl-drop/sub/deep/b.txt',
          'empty_folder/upl-dropped.txt',
        ]),
      );
    // a dropped empty folder is known on the web too
    await expect
      .poll(() => listS3Keys('empty_folder/upl-drop/empty/'))
      .not.toEqual([]);
    if (!web) {
      // still possible for the file dropped together with the folder
      await expectElementExist('[data-tid=uploadMetaTID]', true, 10000);
    }
    await finishUpload();

    // but not offered for a folder uploaded after it
    await uploadWithMenu(await createSourceFolder('upl-after-drop'));
    await expectElementExist('[data-tid=uploadCloseAndClearTID]', true, 15000);
    await expect(
      global.client.locator('[data-tid=uploadMetaTID]'),
    ).toHaveCount(0);
    await finishUpload();
  });

  test('TST1115 - Report a dropped file which is too large and upload the others [s3,electron]', async () => {
    const names = Array.from({ length: 6 }, (_, i) => `upl-file${i}.txt`);
    for (const name of names) {
      await fse.outputFile(pathLib.join(tmpDir, name), 'content of ' + name);
    }
    // takes no space on the disk, Node reads files up to 2 GiB
    const tooLarge = pathLib.join(tmpDir, 'upl-large.bin');
    await fse.outputFile(tooLarge, '');
    await fse.truncate(tooLarge, 2200 * 1024 ** 2);

    await dropFromOutside(getGridFileSelector('empty_folder'), [
      tooLarge,
      ...names.map((name) => pathLib.join(tmpDir, name)),
    ]);

    await expectMessage('upl-large.bin failed: File size');
    // is offered only if no file is still shown as running
    await finishUpload();
    for (const name of names) {
      // there is no local location: the files were saved without content
      expect(await getS3File('empty_folder/' + name)).toBe(
        'content of ' + name,
      );
    }
    expect(await listS3Keys('empty_folder/upl-large')).toEqual([]);
  });

  test('TST1105 - Report what could not be uploaded [s3,electron]', async ({
    isWin,
  }) => {
    test.skip(isWin, 'links need extra rights');
    const root = await createSourceFolder('upl-partial');
    await fse.symlink(pathLib.join(root, 'gone'), pathLib.join(root, 'broken'));
    // the user selected only the folder
    await fse.outputFile(pathLib.join(tmpDir, 'secret'), 'secret');
    await fse.symlink('../secret', pathLib.join(root, 'outside.txt'));
    await uploadWithMenu(root);

    // stays open until the user closes it
    await expect(
      global.client.locator('[data-tid=notificationTID]'),
    ).toContainText('2 failed', { timeout: 15000 });
    await finishUpload();
    expect(await getS3File('upl-partial/a.txt')).toBe('local a');
    expect(await listS3Keys('upl-partial/outside')).toEqual([]);
  });

  test('TST1106 - Drag a folder from a local location to an S3 location [s3,electron]', async () => {
    const root = await createSourceFolder('upl-drag');
    await openLocalLocation(['upl-drag']);
    await dnd(
      getGridFileSelector('upl-drag'),
      '[data-tid=location_' +
        defaultLocationName +
        '] [data-tid=locationTitleElement]',
    );
    await confirmUpload();
    await finishUpload();

    expect(await listS3Keys('upl-drag/')).toEqual(
      expect.arrayContaining([
        'upl-drag/.ts/a.txt.json',
        'upl-drag/a.txt',
        'upl-drag/sub/deep/b.txt',
      ]),
    );
    // it is a copy, and the folder is not added to the opened local location
    expect(await fse.readFile(pathLib.join(root, 'a.txt'), 'utf8')).toBe(
      'local a',
    );
    await expect(
      global.client.locator(getGridFileSelector('upl-drag')),
    ).toHaveCount(1);
    await removeLocation('upl-local');
  });

  test('TST1107 - Drag a selected folder and file to a folder on S3 [s3,electron]', async () => {
    await createSourceFolder('upl-sel');
    await fse.outputFile(pathLib.join(tmpDir, 'upl-sel-file.txt'), 'selected');
    // the opened location shows its folders in the sidebar
    const target = '[data-tid=folderTreeItem_empty_folder]';
    await expectElementExist(target, true, 10000);
    await openLocalLocation(['upl-sel', 'upl-sel-file.txt']);

    await clickOn(getGridFileSelector('upl-sel'));
    await global.client
      .locator(getGridFileSelector('upl-sel-file.txt'))
      .click({ modifiers: ['ControlOrMeta'] });
    await dnd(getGridFileSelector('upl-sel'), target);
    await confirmUpload(false);

    await expect
      .poll(() => listS3Keys('empty_folder/upl-sel'), { timeout: 15000 })
      .toEqual(
        expect.arrayContaining([
          'empty_folder/upl-sel-file.txt',
          'empty_folder/upl-sel/a.txt',
          'empty_folder/upl-sel/sub/deep/b.txt',
        ]),
      );
    expect(await listS3Keys('empty_folder/upl-sel/.ts/')).toEqual([]);
    await finishUpload();
    await removeLocation('upl-local');
  });

  test('TST1108 - Upload a folder with its AI chat, but without the other metadata [web,s3,electron]', async () => {
    const root = await createSourceFolder('upl-chat');
    await uploadWithMenu(root, false, true);
    await finishUpload();

    const keys = await listS3Keys('upl-chat/');
    expect(keys).toEqual(
      expect.arrayContaining([
        'upl-chat/.ts/ai/tsc.json',
        'upl-chat/a.txt',
        'upl-chat/sub/deep/b.txt',
      ]),
    );
    expect(keys).not.toContain('upl-chat/.ts/a.txt.json');
    expect(keys).not.toContain('upl-chat/sub/.ts/tsm.json');
  });

  test('TST1109 - Drop on a location which is not the opened one [web,s3,electron]', async ({
    testDataDir,
  }) => {
    const root = await createSourceFolder('upl-other');
    const droppedFile = pathLib.join(tmpDir, 'upl-other-file.txt');
    await fse.outputFile(droppedFile, 'dropped');
    // in another bucket, so a file uploaded to the wrong location is noticed
    const bucket = 'upl-bucket';
    // a bucket of S3Proxy is a folder
    await fse.mkdirp(pathLib.join(testDataDir, '..', bucket));
    // a new location is opened at once, go back to the default one
    await createS3Location('', 'upl-target', false, false, false, bucket);
    await expect(
      global.client.locator(getGridFileSelector('empty_folder')),
    ).toHaveCount(0);
    await clickOn('[data-tid=location_' + defaultLocationName + ']');
    // its folders in the sidebar move the other location down
    await expectElementExist('[data-tid=folderTree]', true, 10000);
    const target =
      '[data-tid=location_upl-target] [data-tid=locationTitleElement]';
    await expectElementExist(target, true, 10000);
    await expectElementExist(getGridFileSelector('empty_folder'), true, 10000);

    // only a file, it is uploaded without the dialog
    await dropFromOutside(target, [droppedFile]);
    await expect
      .poll(() => listS3Keys('upl-other', bucket), { timeout: 15000 })
      .toContain('upl-other-file.txt');
    await finishUpload();
    await expect(
      global.client.locator(getGridFileSelector('upl-other-file.txt')),
    ).toHaveCount(0);

    // the opened folder has no influence on the target
    await openFolder('empty_folder');
    const droppedWithFolder = pathLib.join(tmpDir, 'upl-other-2.txt');
    await fse.outputFile(droppedWithFolder, 'dropped');
    await dropFromOutside(target, [root, droppedWithFolder]);
    await confirmUpload();
    await expect
      .poll(() => listS3Keys('upl-other', bucket), { timeout: 15000 })
      .toEqual(
        expect.arrayContaining([
          'upl-other-2.txt',
          'upl-other/.ts/a.txt.json',
          'upl-other/a.txt',
          'upl-other/sub/deep/b.txt',
        ]),
      );
    await finishUpload();

    // nothing is uploaded to the opened location
    expect(await listS3Keys('upl-other')).toEqual([]);
    expect(await listS3Keys('.ts/upl-other')).toEqual([]);
    expect(await listS3Keys('empty_folder/upl-other')).toEqual([]);
    await removeLocation('upl-target');
  });

  test('TST1110 - Nothing can be dropped on a read-only location [s3,electron,_pro]', async () => {
    await createSourceFolder('upl-ro');
    const file = pathLib.join(tmpDir, 'upl-ro-file.txt');
    await fse.outputFile(file, 'read only');
    const bucket = 'upl-ro-bucket';
    await fse.mkdirp(pathLib.join(s3Dir, '..', bucket));
    await createS3Location('', 'upl-ro-target', false, false, true, bucket);
    await openLocalLocation(['upl-ro', 'upl-ro-file.txt']);

    const target =
      '[data-tid=location_upl-ro-target] [data-tid=locationTitleElement]';
    const drops = [
      () => dnd(getGridFileSelector('upl-ro-file.txt'), target),
      () => dnd(getGridFileSelector('upl-ro'), target),
      () => dropFromOutside(target, [file, pathLib.join(tmpDir, 'upl-ro')]),
    ];
    for (const drop of drops) {
      await expectRefused(drop);
      await expect(
        global.client.locator('[data-tid=uploadCloseAndClearTID]'),
      ).toHaveCount(0);
      await expect(
        global.client.locator('[data-tid=confirmUploadFolderTID]'),
      ).toHaveCount(0);
    }
    expect(await listS3Keys('', bucket)).toEqual([]);
    await removeLocation('upl-local');
    await removeLocation('upl-ro-target');
  });

  test('TST1111 - Drag from a read-only local location to S3 [s3,electron,_pro]', async () => {
    const root = await createSourceFolder('upl-from-ro');
    await fse.outputFile(pathLib.join(tmpDir, 'upl-from-ro.txt'), 'file');
    await openLocalLocation(['upl-from-ro', 'upl-from-ro.txt'], true);
    const target =
      '[data-tid=location_' +
      defaultLocationName +
      '] [data-tid=locationTitleElement]';

    await dropUntilVisible(
      () => dnd(getGridFileSelector('upl-from-ro'), target),
      global.client.locator('[data-tid=confirmUploadFolderTID]'),
    );
    await confirmUpload();
    await finishUpload();
    const uploadDialog = global.client.locator(
      '[data-tid=uploadCloseAndClearTID]',
    );
    await expect(uploadDialog).toBeHidden();
    await dropUntilVisible(
      () => dnd(getGridFileSelector('upl-from-ro.txt'), target),
      uploadDialog,
    );
    await expect
      .poll(() => listS3Keys('upl-from-ro'), { timeout: 15000 })
      .toEqual(
        expect.arrayContaining([
          'upl-from-ro.txt',
          'upl-from-ro/.ts/a.txt.json',
          'upl-from-ro/a.txt',
          'upl-from-ro/sub/deep/b.txt',
        ]),
      );
    await finishUpload();
    expect(await fse.pathExists(pathLib.join(root, 'a.txt'))).toBe(true);
    await removeLocation('upl-local');
  });

  test('TST1112 - Drop a file on a local location while S3 is opened [s3,electron]', async () => {
    const file = pathLib.join(tmpDir, 'outside', 'upl-import.txt');
    await fse.outputFile(file, 'import');
    const localDir = pathLib.join(tmpDir, 'local');
    await fse.mkdirp(localDir);
    await createPwLocation(localDir, 'upl-local');
    await clickOn('[data-tid=location_' + defaultLocationName + ']');
    await expectElementExist(getGridFileSelector('empty_folder'), true, 10000);

    await dropFromOutside(
      '[data-tid=location_upl-local] [data-tid=locationTitleElement]',
      [file],
    );
    await clickOn('[data-tid=mcfModeCopy]');
    await clickOn('[data-tid=confirmCopyFiles]');
    await expect
      .poll(() => fse.pathExists(pathLib.join(localDir, 'upl-import.txt')))
      .toBe(true);
    expect(await fse.pathExists(file)).toBe(true);
    expect(await listS3Keys('upl-import')).toEqual([]);
    await removeLocation('upl-local');
  });

  test('TST1113 - Existing files are kept if S3 does not let the app check them [web,s3,electron]', async () => {
    const root = await createSourceFolder('upl-denied');
    await uploadWithMenu(root);
    await finishUpload();
    await expectElementExist(getGridFileSelector('upl-denied'), true, 10000);
    await fse.outputFile(pathLib.join(root, 'a.txt'), 'changed');
    await fse.outputFile(pathLib.join(root, 'new.txt'), 'new file');

    // e.g. it is stored with another encryption key
    let denyListing = false;
    const isUploadedFolder = (url) =>
      decodeURIComponent(url.href).includes('upl-denied');
    await global.client.route(isUploadedFolder, (route) => {
      const method = route.request().method();
      return method === 'HEAD' || (denyListing && method === 'GET')
        ? route.fulfill({
            status: 403,
            headers: { 'access-control-allow-origin': '*' },
          })
        : route.fallback();
    });
    try {
      await uploadWithMenu(root);
      await expectMessage('1 file(s) uploaded, 2 already existed');
      await finishUpload();
      expect(await getS3File('upl-denied/a.txt')).toBe('local a');
      expect(await getS3File('upl-denied/new.txt')).toBe('new file');

      // nothing is known about the files
      denyListing = true;
      await fse.outputFile(pathLib.join(root, 'new.txt'), 'changed');
      await uploadWithMenu(root);
      await expectMessage('not completely uploaded');
      await finishUploadBeforeDrop();
      expect(await getS3File('upl-denied/a.txt')).toBe('local a');
      expect(await getS3File('upl-denied/new.txt')).toBe('new file');

      // the same for a single file
      const file = pathLib.join(tmpDir, 'upl-denied.txt');
      await fse.outputFile(file, 'local');
      denyListing = false;
      const target = getGridFileSelector('empty_folder');
      await dropFromOutside(target, [file]);
      await expect
        .poll(() => listS3Keys('empty_folder/upl-denied'), { timeout: 15000 })
        .toEqual(['empty_folder/upl-denied.txt']);
      await finishUploadBeforeDrop();
      await fse.outputFile(file, 'changed');
      await dropFromOutside(target, [file]);
      await expectMessage('File with the same name already exist');
      expect(await getS3File('empty_folder/upl-denied.txt')).toBe('local');
      await finishUpload();
    } finally {
      await global.client.unroute(isUploadedFolder);
    }
  });

  test('TST1114 - A single file is not uploaded if S3 does not tell whether it exists [web,s3,electron]', async () => {
    const file = pathLib.join(tmpDir, 'upl-single.txt');
    await fse.outputFile(file, 'local');
    const target = getGridFileSelector('empty_folder');
    const key = 'empty_folder/upl-single.txt';
    await dropFromOutside(target, [file]);
    await expect
      .poll(() => listS3Keys(key), { timeout: 15000 })
      .toEqual([key]);
    await finishUploadBeforeDrop();

    await fse.outputFile(file, 'changed');
    const isCheck = (url) =>
      decodeURIComponent(url.href).includes('empty_folder');
    await global.client.route(isCheck, (route) =>
      ['HEAD', 'GET'].includes(route.request().method())
        ? route.fulfill({
            status: 403,
            headers: { 'access-control-allow-origin': '*' },
          })
        : route.fallback(),
    );
    try {
      await dropFromOutside(target, [file]);
      await expectMessage('upl-single.txt failed');
      expect(await getS3File(key)).toBe('local');
      await finishUpload();
    } finally {
      await global.client.unroute(isCheck);
    }
  });
});
