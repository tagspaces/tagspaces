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
  expectElementExist,
  getGridFileSelector,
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

test.beforeAll(async ({ isWeb, isS3, webServerPort }, testInfo) => {
  await startTestingApp({ isWeb, isS3, webServerPort, testInfo });
  await closeWelcomePlaywright();
});

test.afterAll(async () => {
  await stopApp();
});

test.beforeEach(async () => {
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
  // the native dialog can not be controlled by Playwright
  await global.app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
  }, folderPath);
  await clickOn('[data-tid=folderContainerOpenDirMenu]');
  await clickOn('[data-tid=createNewSubmenuTID]');
  await clickOn('[data-tid=uploadFolderTID]');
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
async function openLocalLocation(...entryNames) {
  await createPwLocation(tmpDir, 'upl-local');
  await clickOn('[data-tid=location_upl-local]');
  for (const name of entryNames) {
    await expectElementExist(getGridFileSelector(name), true, 10000);
  }
}

/** The next test expects the S3 location to be the last one */
async function removeLocalLocation() {
  await openLocationMenu('upl-local');
  await clickOn('[data-tid=removeLocation]');
  await clickOn('[data-tid=confirmDeleteLocationDialog]');
  await expect(
    global.client.locator('[data-tid=location_upl-local]'),
  ).toHaveCount(0);
}

const finishUpload = () => clickOn('[data-tid=uploadCloseAndClearTID]');

test.describe('TST11 - Upload folders to S3', () => {
  test('TST1101 - Upload a folder with its metadata [s3,electron]', async () => {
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
    expect(keys.some((key) => key.startsWith('upl-meta/empty/'))).toBe(true);
    expect(await getS3File('upl-meta/sub/deep/b.txt')).toBe('local b');

    // shown without a reload, and still there after it
    const folder = getGridFileSelector('upl-meta');
    await expectElementExist(folder, true, 10000);
    await reloadDirectory();
    await expectElementExist(folder, true, 10000);
  });

  test('TST1102 - Upload a folder without the .ts folders [s3,electron]', async () => {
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

  test('TST1103 - Uploading again keeps existing files and adds new ones [s3,electron]', async () => {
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

  test('TST1104 - Drop a folder together with a file [s3,electron]', async () => {
    const root = await createSourceFolder('upl-drop');
    const droppedFile = pathLib.join(tmpDir, 'upl-dropped.txt');
    await fse.outputFile(droppedFile, 'dropped');

    const box = await global.client
      .locator(getGridFileSelector('empty_folder'))
      .boundingBox();
    const session = await global.client.context().newCDPSession(global.client);
    for (const type of ['dragEnter', 'dragOver', 'drop']) {
      await session.send('Input.dispatchDragEvent', {
        type,
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        data: { items: [], files: [root, droppedFile], dragOperationsMask: 1 },
      });
    }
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
    // still possible for the file dropped together with the folder
    await expectElementExist('[data-tid=uploadMetaTID]', true, 10000);
    await finishUpload();

    // but not offered for a folder uploaded after it
    await uploadWithMenu(await createSourceFolder('upl-after-drop'));
    await expectElementExist('[data-tid=uploadCloseAndClearTID]', true, 15000);
    await expect(
      global.client.locator('[data-tid=uploadMetaTID]'),
    ).toHaveCount(0);
    await finishUpload();
  });

  test('TST1105 - Report what could not be uploaded [s3,electron]', async ({
    isWin,
  }) => {
    test.skip(isWin, 'links need extra rights');
    const root = await createSourceFolder('upl-partial');
    await fse.symlink(pathLib.join(root, 'gone'), pathLib.join(root, 'broken'));
    await uploadWithMenu(root);

    // stays open until the user closes it
    await expect(
      global.client.locator('[data-tid=notificationTID]'),
    ).toContainText('1 failed', { timeout: 15000 });
    await finishUpload();
    expect(await getS3File('upl-partial/a.txt')).toBe('local a');
  });

  test('TST1106 - Drag a folder from a local location to an S3 location [s3,electron]', async () => {
    const root = await createSourceFolder('upl-drag');
    await openLocalLocation('upl-drag');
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
    await removeLocalLocation();
  });

  test('TST1107 - Drag a selected folder and file to a folder on S3 [s3,electron]', async () => {
    await createSourceFolder('upl-sel');
    await fse.outputFile(pathLib.join(tmpDir, 'upl-sel-file.txt'), 'selected');
    // the opened location shows its folders in the sidebar
    const target = '.rc-table-row:has-text("empty_folder")';
    await expectElementExist(target, true, 10000);
    await openLocalLocation('upl-sel', 'upl-sel-file.txt');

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
    await removeLocalLocation();
  });

  test('TST1108 - Upload a folder with its AI chat, but without the other metadata [s3,electron]', async () => {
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
});
