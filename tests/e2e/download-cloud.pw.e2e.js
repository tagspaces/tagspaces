/*
 * Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved.
 */
import fse from 'fs-extra';
import os from 'os';
import pathLib from 'path';
import { deleteFile, listS3Keys, uploadFile } from '../s3rver/S3DataRefresh';
import { expect, test } from './fixtures';
import {
  clickOn,
  dnd,
  dropUntilVisible,
  expectElementExist,
  getGridFileSelector,
} from './general.helpers';
import { startTestingApp, stopApp } from './hook';
import {
  createPwLocation,
  createS3Location,
  defaultLocationName,
  openLocationMenu,
} from './location.helpers';
import { openContextEntryMenu } from './test-utils';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';

const FOLDER = 'dl-photos';
const FILE = 'dl-file.txt';
// not valid as text, so a wrong conversion would be noticed
const BINARY = Buffer.from([0, 255, 254, 128, 13, 10, 200]);
const CLOUD_FILES = {
  [FILE]: 'cloud file',
  ['.ts/' + FILE + '.json']: '{"id":"x","tags":[{"title":"beach"}]}',
  [FOLDER + '/a.txt']: 'cloud a',
  [FOLDER + '/empty.txt']: '',
  [FOLDER + '/sub/deep/b.bin']: BINARY,
  [FOLDER + '/.ts/a.txt.json']: '{"id":"y"}',
  [FOLDER + '/.ts/deleted.txt.json']: '{"id":"z"}',
  [FOLDER + '/.ts/ai/tsc.json']: '{"history":[]}',
};
const FOLDER_WITH_META = [
  FOLDER + '/.ts/a.txt.json',
  FOLDER + '/a.txt',
  FOLDER + '/empty.txt',
  FOLDER + '/sub/deep/b.bin',
];
const FILE_WITH_META = ['.ts/' + FILE + '.json', FILE];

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
  tmpDir = await fse.mkdtemp(pathLib.join(os.tmpdir(), 'ts-e2e-download-'));
  await Promise.all(
    Object.entries(CLOUD_FILES).map(([key, content]) =>
      uploadFile(cloudPath(key), content),
    ),
  );
  await createS3Location('', defaultLocationName, true);
  await closeWelcomePlaywright();
  await openCloudLocation();
});

test.afterEach(async () => {
  await clearDataStorage();
  await fse.remove(tmpDir);
  const keys = [
    ...(await listS3Keys('dl-')),
    ...(await listS3Keys('.ts/' + FILE)),
  ];
  await Promise.all(keys.map((key) => deleteFile(cloudPath(key))));
});

/** The helpers for S3 expect the path of a file in the test data */
const cloudPath = (key) =>
  pathLib.resolve(
    __dirname,
    '../testdata/file-structure/supported-filestypes',
    key,
  );

const locationRow = (name) =>
  '[data-tid=location_' + name + '] [data-tid=locationTitleElement]';

async function openCloudLocation() {
  await clickOn('[data-tid=location_' + defaultLocationName + ']');
  await expectElementExist(getGridFileSelector(FOLDER), true, 15000);
  await expectElementExist(getGridFileSelector(FILE), true, 15000);
}

/** The dialogs for selecting a folder can not be controlled by Playwright */
async function answerFolderSelection() {
  if (web) {
    await global.client.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      await root.removeEntry('target', { recursive: true }).catch(() => {});
      const target = await root.getDirectoryHandle('target', { create: true });
      window.showDirectoryPicker = async () => target;
    });
  } else {
    await global.app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [path],
      });
    }, tmpDir);
  }
}

/** The content of all files in the target as base64, by their path */
async function readTarget() {
  if (web) {
    return global.client.evaluate(async () => {
      const result = {};
      const read = async (dir, prefix) => {
        for await (const [name, handle] of dir.entries()) {
          if (handle.kind === 'directory') {
            await read(handle, prefix + name + '/');
          } else {
            const file = await handle.getFile();
            const bytes = new Uint8Array(await file.arrayBuffer());
            result[prefix + name] = btoa(String.fromCharCode(...bytes));
          }
        }
      };
      await read(await window.showDirectoryPicker(), '');
      return result;
    });
  }
  const result = {};
  const read = async (dir, prefix) => {
    for (const entry of await fse.readdir(dir, { withFileTypes: true })) {
      const path = pathLib.join(dir, entry.name);
      if (entry.isDirectory()) {
        await read(path, prefix + entry.name + '/');
      } else {
        result[prefix + entry.name] = await fse.readFile(path, 'base64');
      }
    }
  };
  await read(tmpDir, '');
  return result;
}

/** Checks that exactly these files are in the target, with their content */
async function expectDownloaded(paths, others = {}) {
  const expected = { ...others };
  paths.forEach((path) => {
    expected[path] = Buffer.from(CLOUD_FILES[path]).toString('base64');
  });
  await expect
    .poll(
      async () => {
        const files = Object.entries(await readTarget());
        // the app can have created thumbnails on S3 in the meantime
        return Object.fromEntries(
          files.filter(([path]) => !/\.ts\/[^/]*\.jpg$/.test(path)),
        );
      },
      { timeout: 15000 },
    )
    .toEqual(expected);
}

async function confirmDownload(includeMeta = true, includeAiChat = false) {
  const toggle = '[data-tid=downloadIncludeMetaTID] input';
  await expect(global.client.locator(toggle)).toBeChecked();
  if (!includeMeta) {
    await global.client.uncheck(toggle);
  }
  if (includeAiChat) {
    await global.client.check('[data-tid=downloadIncludeAiChatTID] input');
  }
  await clickOn('[data-tid=confirmDownloadTID]');
}

const finishDownload = () => clickOn('[data-tid=uploadCloseAndClearTID]');

const notification = (text) =>
  global.client.locator('[data-tid=notificationTID]', { hasText: text });

async function selectFolderAndFile() {
  await clickOn(getGridFileSelector(FOLDER));
  await global.client
    .locator(getGridFileSelector(FILE))
    .click({ modifiers: ['ControlOrMeta'] });
}

async function openLocalLocation(name, isReadOnly = false) {
  await createPwLocation(tmpDir, name, false, false, isReadOnly);
  await expectElementExist(locationRow(name), true, 10000);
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

/** A download only copies */
async function expectCloudUnchanged() {
  const keys = await listS3Keys('dl-');
  expect(keys).toEqual(
    expect.arrayContaining(
      Object.keys(CLOUD_FILES).filter((key) => key.startsWith('dl-')),
    ),
  );
}

test.describe('TST14 - Download from S3', () => {
  test('TST1401 - Download a folder and again without overwriting [web,s3,electron]', async () => {
    await answerFolderSelection();
    await openContextEntryMenu(
      getGridFileSelector(FOLDER),
      'downloadFolderTID',
    );
    await confirmDownload();
    await expectDownloaded(FOLDER_WITH_META);
    await expect(notification('3 file(s) downloaded')).toBeVisible();
    await finishDownload();

    // a changed file in the cloud must not replace the one of the user
    await uploadFile(cloudPath(FOLDER + '/a.txt'), 'changed');
    await openContextEntryMenu(
      getGridFileSelector(FOLDER),
      'downloadFolderTID',
    );
    await confirmDownload(true, true);
    await expectDownloaded([...FOLDER_WITH_META, FOLDER + '/.ts/ai/tsc.json']);
    await expect(notification('3 already existed')).toBeVisible();
    await finishDownload();
    await expectCloudUnchanged();
  });

  test('TST1402 - Download a selected folder and file without metadata [web,s3,electron]', async () => {
    await answerFolderSelection();
    await selectFolderAndFile();
    await clickOn('[data-tid=gridPerspectiveDownloadMultipleMenuTID]');
    await confirmDownload(false);
    await expectDownloaded([
      FILE,
      ...FOLDER_WITH_META.filter((path) => !path.includes('.ts/')),
    ]);
    await finishDownload();
    await expectCloudUnchanged();
  });

  test('TST1403 - Drag a selected folder and file to a local location [s3,electron]', async () => {
    await openLocalLocation('dl-local');
    await openCloudLocation();
    await selectFolderAndFile();
    await dropUntilVisible(
      () => dnd(getGridFileSelector(FOLDER), locationRow('dl-local')),
      global.client.locator('[data-tid=confirmDownloadTID]'),
    );
    await confirmDownload();
    await expectDownloaded([...FILE_WITH_META, ...FOLDER_WITH_META]);
    await finishDownload();
    await expectCloudUnchanged();
    await removeLocation('dl-local');
  });

  test('TST1404 - The move/copy dialog only copies from S3 to a local location [s3,electron]', async () => {
    const bucket = 'dl-bucket';
    // a bucket of S3Proxy is a folder
    await fse.mkdirp(pathLib.join(s3Dir, '..', bucket));
    await createS3Location('', 'dl-other-s3', false, false, false, bucket);
    await openLocalLocation('dl-local');
    await openCloudLocation();

    await openContextEntryMenu(
      getGridFileSelector(FILE),
      'fileMenuMoveCopyFile',
    );
    const move = global.client.locator('[data-tid=mcfModeMove]');
    await expect(move).toBeEnabled();
    await clickOn('[data-tid=folderBrowserLocationPicker]');
    await expect(
      global.client.locator('[data-tid=folderBrowserLocationItem_dl-other-s3]'),
    ).toHaveAttribute('aria-disabled', 'true');
    await clickOn('[data-tid=folderBrowserLocationItem_dl-local]');
    await expect(move).toBeDisabled();
    await clickOn('[data-tid=confirmCopyFiles]');
    await confirmDownload();
    await expectDownloaded(FILE_WITH_META);
    await finishDownload();
    await expectCloudUnchanged();
    await removeLocation('dl-local');
    await removeLocation('dl-other-s3');
  });

  test('TST1405 - Nothing can be dragged to another S3 location [s3,electron]', async () => {
    const bucket = 'dl-bucket-2';
    await fse.mkdirp(pathLib.join(s3Dir, '..', bucket));
    await createS3Location('', 'dl-other-s3', false, false, false, bucket);
    await openCloudLocation();
    for (const name of [FILE, FOLDER]) {
      const message = notification('between S3 locations');
      await dropUntilVisible(
        () => dnd(getGridFileSelector(name), locationRow('dl-other-s3')),
        message,
      );
      await message.getByRole('button').click();
      await expect(message).toHaveCount(0);
    }
    expect(await listS3Keys('', bucket)).toEqual([]);
    await expectCloudUnchanged();
    await removeLocation('dl-other-s3');
  });

  test('TST1406 - Report what could not be downloaded [s3,electron]', async () => {
    await answerFolderSelection();
    // the file can not be saved, there is a folder with its name
    await fse.mkdirp(pathLib.join(tmpDir, FOLDER, 'a.txt'));
    await openContextEntryMenu(
      getGridFileSelector(FOLDER),
      'downloadFolderTID',
    );
    await confirmDownload();
    // stays open until the user closes it
    await expect(notification('1 failed')).toBeVisible({ timeout: 15000 });
    await expectDownloaded(
      FOLDER_WITH_META.filter((path) => path !== FOLDER + '/a.txt'),
    );
    await finishDownload();
  });

  test('TST1407 - A read-only location is only a source [s3,electron,_pro]', async () => {
    await openLocalLocation('dl-local-ro', true);
    await createS3Location('', 'dl-s3-ro', false, false, true);
    await clickOn('[data-tid=location_dl-s3-ro]');
    await expectElementExist(getGridFileSelector(FOLDER), true, 15000);

    const message = notification('read-only mode');
    await dropUntilVisible(
      () => dnd(getGridFileSelector(FOLDER), locationRow('dl-local-ro')),
      message,
    );
    await message.getByRole('button').click();
    expect(await readTarget()).toEqual({});

    await answerFolderSelection();
    await openContextEntryMenu(
      getGridFileSelector(FOLDER),
      'downloadFolderTID',
    );
    await confirmDownload();
    await expectDownloaded(FOLDER_WITH_META);
    await finishDownload();
    await removeLocation('dl-s3-ro');
    await removeLocation('dl-local-ro');
  });

  test('TST1408 - A browser without folder access refuses folders [web,s3]', async () => {
    await global.client.evaluate(() => {
      delete window.showDirectoryPicker;
      delete Window.prototype.showDirectoryPicker;
    });
    await openContextEntryMenu(
      getGridFileSelector(FOLDER),
      'downloadFolderTID',
    );
    await expect(
      notification('Folders can not be downloaded here'),
    ).toBeVisible();
    await expect(
      global.client.locator('[data-tid=confirmDownloadTID]'),
    ).toHaveCount(0);
  });
});
