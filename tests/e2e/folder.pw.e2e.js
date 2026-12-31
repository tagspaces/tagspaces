/*
 * Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved.
 */
import fse from 'fs-extra';
import pathLib from 'path';
import { AddRemovePropertiesTags } from './file.properties.helpers';
import { expect, test } from './fixtures';
import {
  addDescription,
  clickOn,
  clickOnIfVisible,
  createNewDirectory,
  deleteDirectory,
  dnd,
  expectElementExist,
  getElementScreenshot,
  getGridFileSelector,
  holdFolderListingsOfS3,
  isAccessDeniedShown,
  isErrorShown,
  openFile,
  openFolder,
  refuseReadingFromS3,
  refuseSavingToS3,
  reloadDirectory,
  selectorFile,
  setInputKeys,
  setInputValue,
  typeDescription,
} from './general.helpers';
import { getS3Json } from '../s3rver/S3DataRefresh';
import {
  createFileS3,
  createFolderS3,
  createLocalFile,
  createLocalFolder,
  startTestingApp,
  stopApp,
  testDataRefresh,
} from './hook';
import {
  createPwLocation,
  createS3Location,
  defaultLocationName,
  deleteFileFromMenu,
} from './location.helpers';
import { AddRemoveTagsToSelectedFiles } from './perspective-grid.helpers';
import { emptyFolderName } from './search.helpers';
import { openContextEntryMenu, renameFolder } from './test-utils';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';

const plainFolder = 'folder_without_meta';

/** Creates empty_folder/folder_without_meta/column1/note.txt outside of the app */
async function createPlainFolder(isS3, testDataDir) {
  const column = pathLib.posix.join('empty_folder', plainFolder, 'column1');
  if (isS3) {
    await createFolderS3(plainFolder);
    await createFolderS3('column1', 'empty_folder/' + plainFolder);
    await createFileS3('note.txt', 'note', column);
    await createFileS3('note.txt', 'note', 'empty_folder/' + plainFolder);
  } else {
    await createLocalFolder(testDataDir, plainFolder);
    await createLocalFile(testDataDir, 'note.txt', 'note', column);
    await createLocalFile(
      testDataDir,
      'note.txt',
      'note',
      'empty_folder/' + plainFolder,
    );
  }
}

/** @returns the parsed tsm.json of folder_without_meta or undefined if there is none */
async function readPlainFolderMeta(isS3, testDataDir) {
  const metaPath = 'empty_folder/' + plainFolder + '/.ts/tsm.json';
  if (isS3) {
    return getS3Json(metaPath).catch((e) => {
      if (e.name === 'NoSuchKey') {
        return undefined;
      }
      throw e;
    });
  }
  const filePath = pathLib.join(testDataDir, metaPath);
  return (await fse.pathExists(filePath)) ? fse.readJson(filePath) : undefined;
}

const storedMeta = {
  id: '0d9b8c1e4f5a4c0e9a6f3b2d1c0e9f8d',
  description: 'kept',
  tags: [{ title: 'kept-tag', type: 'sidecar' }],
};

/** Expects that nothing was written and a message about the failed edit */
async function expectNotOverwritten(metaPath, content) {
  const isReported = await isAccessDeniedShown();
  // a write that should not happen gets the time to arrive
  await global.client.waitForTimeout(1000);
  expect(await getS3Json(metaPath)).toEqual(content);
  expect(isReported).toBe(true);
}

test.beforeAll(async ({ isWeb, isS3, webServerPort }, testInfo) => {
  if (isS3) {
    await startTestingApp({ isWeb, isS3, webServerPort, testInfo });
    await closeWelcomePlaywright();
  } else {
    await startTestingApp(
      { isWeb, isS3, webServerPort, testInfo },
      'extconfig.js',
    );
  }
});

test.afterAll(async () => {
  await stopApp();
});

test.afterEach(async ({ isS3, testDataDir }, testInfo) => {
  // these tests delete empty_folder or fill it outside of the app
  if (/TST01(12|2[1-9]|3\d|4[01])/.test(testInfo.title)) {
    await testDataRefresh(isS3, testDataDir);
  }
  /*if (testInfo.status !== testInfo.expectedStatus) {
    await takeScreenshot(testInfo);
  }*/
  await clearDataStorage();
});

test.beforeEach(async ({ isS3, testDataDir }) => {
  if (isS3) {
    await createS3Location('', defaultLocationName, true);
    await closeWelcomePlaywright();
  } else {
    await createPwLocation(testDataDir, defaultLocationName, true);
  }
  await clickOn('[data-tid=location_' + defaultLocationName + ']');
  await expectElementExist(getGridFileSelector('empty_folder'), true, 15000);
  // If its have opened file
  // await closeFileProperties();
});

test.describe('TST01 - Folder management', () => {
  test('TST0101 - Create subfolder [web,s3,electron]', async () => {
    const testFolder = await createNewDirectory();
    await global.client.dblclick('[data-tid=fsEntryName_' + testFolder + ']');
    await expectElementExist(
      '[data-tid=currentDir_' + testFolder + ']',
      true,
      8000,
    );

    await deleteDirectory();
    // await takeScreenshot('TST0101 after deleteDirectory');
    // await reloadDirectory();
    // await takeScreenshot('TST0101 after reloadDirectory');
    await expectElementExist(
      '[data-tid=fsEntryName_' + testFolder + ']',
      false,
      8000,
    );
  });

  test('TST0102 - Reload folder [web,s3,electron]', async () => {
    const testFolder = await createNewDirectory();
    await global.client.dblclick('[data-tid=fsEntryName_' + testFolder + ']');
    await reloadDirectory();
    await deleteDirectory();
    await expectElementExist(
      '[data-tid=fsEntryName_' + testFolder + ']',
      false,
      5000,
    );
  });

  test('TST0103 - Rename folder [web,s3,electron]', async () => {
    const testFolder = await createNewDirectory();
    await openFolder(testFolder);
    const newDirectoryName = await renameFolder();
    await clickOn('[data-tid=gridPerspectiveOnBackButton]');
    await expectElementExist(
      '[data-tid=fsEntryName_' + newDirectoryName + ']',
      true,
      5000,
    );
    // cleanup
    await openFolder(newDirectoryName);
    await deleteDirectory();
    await expectElementExist(
      '[data-tid=fsEntryName_' + newDirectoryName + ']',
      false,
      5000,
    );
  });

  test('TST0104 - Delete empty folder by disabled trashcan [web,s3,electron]', async () => {
    // await setSettings('[data-tid=settingsSetUseTrashCan]');
    const testFolder = await createNewDirectory();
    await global.client.dblclick('[data-tid=fsEntryName_' + testFolder + ']');
    await deleteDirectory();
    await expectElementExist(
      '[data-tid=fsEntryName_' + testFolder + ']',
      false,
      5000,
    );
  });

  test('TST0105 - Open subfolder [web,s3,electron]', async () => {
    await global.client.dblclick(
      '[data-tid=fsEntryName_' + emptyFolderName + ']',
    );
    await expectElementExist(selectorFile, false, 5000);
  });

  test('TST0106 - Show folder tags [web,s3,electron]', async () => {
    await openContextEntryMenu(
      '[data-tid=fsEntryName_empty_folder]',
      'showProperties',
    );
    await AddRemovePropertiesTags(['test-tag1', 'test-tag2'], {
      add: true,
      remove: false,
    });
    await expectElementExist('[data-tid=tagContainer_test-tag1]', true, 5000);
    await expectElementExist('[data-tid=tagContainer_test-tag2]', true, 5000);
    await AddRemovePropertiesTags(['test-tag1', 'test-tag2'], {
      add: false,
      remove: true,
    });
    await expectElementExist('[data-tid=tagContainer_test-tag1]', false, 5000);
    await expectElementExist('[data-tid=tagContainer_test-tag2]', false, 5000);
  });

  test.skip('TST0107 - Show in file manager [manual]', async () => {});

  test('TST0108 - Move folder [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    if (isS3) {
      await createFileS3('file_to_move.txt', 'testing file content');
    } else {
      await createLocalFile(
        testDataDir,
        'file_to_move.txt',
        'testing file content',
      );
    }

    const testFolder = await createNewDirectory('empty_folder2');
    await openContextEntryMenu(
      '[data-tid=fsEntryName_' + testFolder + ']',
      'fileMenuMoveCopyDirectoryTID',
    );
    await clickOn('[data-tid=newSubdirectoryTID]');

    const folderToMove = 'folder_to_move';
    await setInputValue('[data-tid=directoryName] input', folderToMove);
    await clickOn('[data-tid=confirmCreateNewDirectory]');
    await clickOn('[data-tid=MoveTarget' + folderToMove + ']');
    await clickOn('[data-tid=confirmMoveFiles]');
    // For directory moves on a local location the file-upload dialog opens
    // but reports no progress (0/0) so the "closeAndClear" button is hidden;
    // fall through to the always-present "minimize" button.
    await clickOnIfVisible('[data-tid=uploadCloseAndClearTID]');
    await clickOnIfVisible('[data-tid=uploadMinimizeDialogTID]');
    await clickOn('[data-tid=location_' + defaultLocationName + ']');
    await expectElementExist(getGridFileSelector(testFolder), false, 5000);
    await global.client.dblclick('[data-tid=fsEntryName_' + folderToMove + ']');
    await expectElementExist(getGridFileSelector(testFolder), true, 7000);
    // await testDataRefresh(isS3, testDataDir);
  });

  test('TST0109 - Copy folder [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    if (isS3) {
      await createFileS3('file_to_copy.txt', 'testing file content');
    } else {
      await createLocalFile(
        testDataDir,
        'file_to_copy.txt',
        'testing file content',
      );
    }
    await openContextEntryMenu(
      '[data-tid=fsEntryName_empty_folder]',
      'fileMenuMoveCopyDirectoryTID',
    );
    await clickOn('[data-tid=newSubdirectoryTID]');
    const folderToCopy = 'folder_to_copy';
    await setInputValue('[data-tid=directoryName] input', folderToCopy);
    await clickOn('[data-tid=confirmCreateNewDirectory]');
    await clickOn('[data-tid=MoveTarget' + folderToCopy + ']');
    await clickOn('[data-tid=mcfModeCopy]');
    await clickOn('[data-tid=confirmCopyFiles]');
    // Same reasoning as TST0108: dir copies on a local location skip the
    // "closeAndClear" button, so fall through to "minimize".
    await clickOnIfVisible('[data-tid=uploadCloseAndClearTID]');
    await clickOnIfVisible('[data-tid=uploadMinimizeDialogTID]');
    await clickOn('[data-tid=location_' + defaultLocationName + ']');
    await expectElementExist(getGridFileSelector('empty_folder'), true, 5000);
    await global.client.dblclick(getGridFileSelector(folderToCopy));
    await expectElementExist(getGridFileSelector('empty_folder'), true, 5000);
    // await testDataRefresh(isS3, testDataDir);
  });

  test('TST0110 - Tag folder [web,s3,electron]', async () => {
    await clickOn('[data-tid=fsEntryName_empty_folder]');
    await AddRemoveTagsToSelectedFiles('grid', ['test-tag1']);
    await expectElementExist('[data-tid=tagContainer_test-tag1]', true, 5000);
  });

  test('TST0111 - Open folder properties [web,s3,electron]', async () => {
    await openContextEntryMenu(
      '[data-tid=fsEntryName_empty_folder]',
      'showProperties',
    );
    await expectElementExist('[data-tid=OpenedTIDempty_folder]', true, 5000);
    /*const divElement = await global.client.$(
      '[data-tid=OpenedTIDsupported-filestypes]'
    );
    const divText = await divElement.innerText();
    expect(divText).toEqual('empty_folder');*/
  });

  test('TST0112 - Delete non empty folder by disabled trashcan [web,s3,electron]', async () => {
    await openContextEntryMenu(
      '[data-tid=fsEntryName_empty_folder]',
      'deleteDirectory',
    );
    await clickOn('[data-tid=confirmDeleteFileDialog]');
    await expectElementExist(
      '[data-tid=fsEntryName_empty_folder]',
      false,
      5000,
    );
  });

  test('TST0140 - A file that cannot be deleted stays, with its tags [electron]', async ({
    testDataDir,
  }) => {
    // the read-only flag of a folder does not protect its files on Windows
    test.skip(process.platform === 'win32');
    const folder = pathLib.join(testDataDir, 'empty_folder');
    const file = pathLib.join(folder, 'locked.txt');
    const sidecar = pathLib.join(folder, '.ts', 'locked.txt.json');
    await fse.outputFile(file, 'locked');
    await fse.outputJson(sidecar, { tags: [{ title: 'keep' }] });
    await fse.chmod(folder, 0o555);
    try {
      await global.client.dblclick('[data-tid=fsEntryName_empty_folder]');
      await deleteFileFromMenu(getGridFileSelector('locked.txt'));
      await expect(
        global.client.getByText("Deleting Entries 'locked.txt' failed."),
      ).toBeVisible({ timeout: 5000 });
      await expectElementExist(getGridFileSelector('locked.txt'), true, 5000);
      expect(await fse.pathExists(file)).toBe(true);
      expect(await fse.pathExists(sidecar)).toBe(true);
    } finally {
      await fse.chmod(folder, 0o755);
    }
  });

  test.skip('TST0113 - Delete not empty folder to trashcan [electron]', async () => {});

  /**
   * in old minio preSigned URL for thumbnails cannot be opened SignatureDoesNotMatch error
   */
  test('TST0114 - Use as thumbnail for parent folder [electron,_pro]', async () => {
    //if (!isMinio || !isWeb) {
    // on Windows + Minio thumbnails is not displayed -> CORS
    //await global.client.waitForTimeout(10000000);
    const fileName = 'sample.png';
    await openContextEntryMenu(
      getGridFileSelector(fileName),
      'fileMenuMoveCopyFile',
    );
    await clickOn('[data-tid=MoveTargetempty_folder]');
    await clickOn('[data-tid=mcfModeCopy]');
    await clickOn('[data-tid=confirmCopyFiles]');
    await clickOnIfVisible('[data-tid=uploadCloseAndClearTID]');

    const fileName2 = 'sample.jpg';
    await openContextEntryMenu(
      getGridFileSelector(fileName2),
      'fileMenuMoveCopyFile',
    );
    await clickOn('[data-tid=MoveTargetempty_folder]');
    await clickOn('[data-tid=mcfModeCopy]');
    await clickOn('[data-tid=confirmCopyFiles]');
    await clickOnIfVisible('[data-tid=uploadCloseAndClearTID]');

    await openContextEntryMenu(
      getGridFileSelector('empty_folder'),
      'showProperties',
    );
    await openContextEntryMenu(
      getGridFileSelector('empty_folder'),
      'openDirectory',
    );
    await expectElementExist(getGridFileSelector(fileName), true, 5000);

    // Clear auto-generated thumbnail to get a clean baseline
    await clickOn('[data-tid=changeThumbnailTID]');
    await clickOn('[data-tid=clearThumbnail]');
    await global.client.waitForTimeout(1000);

    const clearedScreenshot = await getElementScreenshot(
      '[data-tid=folderThumbTID]',
    );

    // Auto-accept the "Thumbnail already exists, override?" confirm dialog
    global.client.once('dialog', (dialog) => dialog.accept());
    await openContextEntryMenu(getGridFileSelector(fileName), 'setAsThumbTID');
    await global.client.waitForTimeout(2000);

    const withThumbScreenshot = await getElementScreenshot(
      '[data-tid=folderThumbTID]',
    );
    expect(clearedScreenshot).not.toBe(withThumbScreenshot);

    // remove thumb
    await clickOn('[data-tid=changeThumbnailTID]');
    await clickOn('[data-tid=clearThumbnail]');

    await global.client.waitForSelector('[data-tid=clearThumbnail]', {
      timeout: 5000,
      state: 'hidden',
    });

    // Poll until the thumbnail visually changes (Windows may cache the old image)
    await expect
      .poll(
        async () => {
          const screenshot = await getElementScreenshot(
            '[data-tid=folderThumbTID]',
          );
          return screenshot !== withThumbScreenshot;
        },
        { timeout: 15000 },
      )
      .toBe(true);
    //cleanup
    await deleteFileFromMenu(getGridFileSelector(fileName));
    await expectElementExist(getGridFileSelector(fileName), false, 2000);
  });

  test('TST0116 - Switch to Grid Perspective [web,s3,electron]', async () => {
    await clickOn('[data-tid=openListPerspective]');
    await expectElementExist('[data-tid=listPerspectiveContainer]', true, 5000);
    await clickOn('[data-tid=openDefaultPerspective]');
    await expectElementExist('[data-tid=listPerspectiveContainer]', false);
    await expectElementExist('[data-tid=gridPerspectiveContainer]', true, 5000);
    await clickOn('[data-tid=gridPerspectiveOptionsMenu]');
    await expectElementExist(
      '[data-tid=gridPerspectiveToggleShowDirectories]',
      true,
      5000,
    );
    await clickOn('[data-tid=closePerspectiveSettingsTID]');
  });

  test('TST0117 - Switch to List Perspective [web,s3,electron]', async () => {
    await clickOn('[data-tid=openListPerspective]');
    await expectElementExist('[data-tid=gridPerspectiveContainer]', false);
    await expectElementExist('[data-tid=listPerspectiveContainer]', true, 5000);
    await expectElementExist(
      '[data-tid=listPerspectiveOptionsMenu]',
      true,
      5000,
    );
  });

  test('TST0142 - Switching the perspective does not wait for S3 [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Only the answers of S3 can be held back');
    const answer = await holdFolderListingsOfS3();
    try {
      await clickOn('[data-tid=openListPerspective]');
      await expectElementExist(
        '[data-tid=listPerspectiveContainer]',
        true,
        5000,
      );
      await clickOn('[data-tid=openDefaultPerspective]');
      await expectElementExist(
        '[data-tid=gridPerspectiveContainer]',
        true,
        5000,
      );
    } finally {
      await answer();
    }
    // the late answers do not bring the list back
    const list = global.client.locator('[data-tid=listPerspectiveContainer]');
    const isListBack = await list
      .waitFor({ state: 'attached', timeout: 2000 })
      .then(
        () => true,
        () => false,
      );
    expect(isListBack).toBe(false);
    await expectElementExist('[data-tid=gridPerspectiveContainer]');
  });

  test('TST0118 - Switch to Gallery Perspective [web,s3,electron,_pro]', async () => {
    await clickOn('[data-tid=openGalleryPerspective]');
    //await clickOn('[data-tid=openGalleryPerspective]');
    await expectElementExist(
      '[data-tid=perspectiveGalleryToolbar]',
      true,
      5000,
    );
    await expectElementExist('[data-tid=perspectiveGalleryHelp]', true, 5000);
  });

  test('TST0119 - Switch to Mapique Perspective [web,s3,electron,_pro]', async () => {
    await clickOn('[data-tid=openMapiquePerspective]');
    //await clickOn('[data-tid=openMapiquePerspective]');
    await expectElementExist(
      '[data-tid=perspectiveMapiqueToolbar]',
      true,
      5000,
    );
    await expectElementExist('[data-tid=perspectiveMapiqueHelp]', true, 5000);
  });

  test('TST0120 - Switch to Kanban Perspective [web,s3,electron,_pro]', async () => {
    await clickOn('[data-tid=openKanbanPerspective]');
    //await clickOn('[data-tid=openKanbanPerspective]');
    await expectElementExist(
      '[data-tid=kanbanSettingsDialogOpenTID]',
      true,
      5000,
    );
  });

  test('TST0121 - Opening a folder without metadata does not create metadata [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    await createPlainFolder(isS3, testDataDir);
    await openFolder('empty_folder');
    await openFolder(plainFolder);
    await expectElementExist(getGridFileSelector('note.txt'), true, 8000);
    await reloadDirectory();
    await expectElementExist(getGridFileSelector('note.txt'), true, 8000);

    expect(await readPlainFolderMeta(isS3, testDataDir)).toBeUndefined();
  });

  test('TST0122 - First edit of a folder without metadata creates it [web,s3,electron,_pro]', async ({
    isS3,
    testDataDir,
  }) => {
    await createPlainFolder(isS3, testDataDir);
    await openFolder('empty_folder');
    await openFolder(plainFolder);
    await expectElementExist(getGridFileSelector('note.txt'), true, 8000);

    await clickOn('[data-tid=folderContainerOpenDirMenu]');
    await clickOn('[data-tid=showProperties]');
    await clickOn('[data-tid=changeBackgroundColorTID]');
    await clickOn('[data-tid=backgroundTID1]');
    await expect
      .poll(async () => (await readPlainFolderMeta(isS3, testDataDir))?.color, {
        timeout: 15000,
      })
      .toBeTruthy();

    await reloadDirectory();
    await expectElementExist(getGridFileSelector('note.txt'), true, 8000);
    const meta = await readPlainFolderMeta(isS3, testDataDir);
    expect(meta.color).toBeTruthy();
    // the default KanBan columns are stored with the first edit
    expect(meta.customOrder.folders.map((dir) => dir.name)).toEqual([
      'column1',
    ]);
  });

  test('TST0123 - A slow folder does not replace the folder opened after it [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Only the requests to S3 can be delayed');
    await createFileS3('slow.txt', 'slow', 'empty_folder/slow');
    await createFileS3('fast.txt', 'fast', 'empty_folder/fast');
    await openFolder('empty_folder');
    await expectElementExist(getGridFileSelector('slow'), true, 8000);

    const isSlowListing = (url) =>
      url.searchParams.get('prefix') === 'empty_folder/slow/';
    let releaseSlow;
    const released = new Promise((resolve) => {
      releaseSlow = resolve;
    });
    let slowRequested;
    const requested = new Promise((resolve) => {
      slowRequested = resolve;
    });
    await global.client.route(isSlowListing, async (route) => {
      slowRequested();
      await released;
      await route.continue();
    });
    try {
      await global.client.dblclick('[data-tid=fsEntryName_slow]');
      await requested;
      await openFolder('fast');
      await expectElementExist(getGridFileSelector('fast.txt'), true, 8000);

      const slowAnswers = global.client.waitForResponse((response) =>
        isSlowListing(new URL(response.url())),
      );
      releaseSlow();
      await slowAnswers;
      // time for the late answer to be applied, if it were
      await global.client.waitForTimeout(1500);

      await expectElementExist('[data-tid=currentDir_fast]', true, 2000);
      await expectElementExist(getGridFileSelector('fast.txt'), true, 2000);
      await expectElementExist(getGridFileSelector('slow.txt'), false, 2000);
    } finally {
      releaseSlow();
      await global.client.unroute(isSlowListing);
    }
  });

  test('TST0124 - A folder that cannot be listed does not close the location [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Only the requests to S3 can be rejected');
    await createFileS3('secret.txt', 'secret', 'empty_folder/denied');
    await createFileS3('visible.txt', 'visible', 'empty_folder');
    await openFolder('empty_folder');
    await expectElementExist(getGridFileSelector('denied'), true, 8000);

    const isDeniedListing = (url) =>
      url.searchParams.get('prefix') === 'empty_folder/denied/' &&
      !url.searchParams.has('max-keys');
    await global.client.route(isDeniedListing, (route) =>
      route.fulfill({
        status: 403,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/xml',
        body: '<Error><Code>AccessDenied</Code><Message>AccessDenied</Message></Error>',
      }),
    );
    try {
      const denied = global.client.waitForResponse((response) =>
        isDeniedListing(new URL(response.url())),
      );
      await global.client.dblclick('[data-tid=fsEntryName_denied]');
      await denied;
      await global.client.waitForTimeout(1000);

      await expectElementExist(
        '[data-tid=currentDir_empty_folder]',
        true,
        2000,
      );
      await expectElementExist(getGridFileSelector('visible.txt'), true, 2000);
      await expect(
        global.client.getByText(/Error loading folder/),
      ).toBeVisible();
      await expect(global.client.getByText('Loading...')).toHaveCount(0);
    } finally {
      await global.client.unroute(isDeniedListing);
    }
  });

  test('TST0125 - Opening a folder does not create .ts in its subfolders [electron]', async ({
    testDataDir,
  }) => {
    await createPlainFolder(false, testDataDir);
    await openFolder('empty_folder');
    await openFolder(plainFolder);
    await expectElementExist(getGridFileSelector('column1'), true, 8000);
    await reloadDirectory();
    await expectElementExist(getGridFileSelector('column1'), true, 8000);
    // time for the metadata of the subfolders to be read
    await global.client.waitForTimeout(1500);

    expect(
      await fse.readdir(
        pathLib.join(testDataDir, 'empty_folder', plainFolder, 'column1'),
      ),
    ).toEqual(['note.txt']);
  });

  test('TST0126 - Tags are shown while thumbnails are still generated [electron]', async ({
    testDataDir,
  }) => {
    const folder = pathLib.join(testDataDir, 'empty_folder', 'tagged');
    await fse.outputFile(
      pathLib.join(folder, 'pixel.png'),
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64',
      ),
    );
    await fse.outputJson(pathLib.join(folder, '.ts', 'pixel.png.json'), {
      id: '0d9b8c1e4f5a4c0e9a6f3b2d1c0e9f8a',
      tags: [{ title: 'sidecar-tag', type: 'sidecar' }],
    });
    // hold back the answer of the thumbnail worker
    await global.app.evaluate(({ ipcMain }) => {
      const handlers = ipcMain._invokeHandlers;
      const original = handlers.get('postRequest');
      const held = { requested: false };
      const released = new Promise((resolve) => {
        held.release = resolve;
      });
      held.restore = () => {
        ipcMain.removeHandler('postRequest');
        handlers.set('postRequest', original);
        held.release();
      };
      global.heldThumbs = held;
      ipcMain.removeHandler('postRequest');
      handlers.set('postRequest', async (...args) => {
        held.requested = true;
        await released;
        return original(...args);
      });
    });
    try {
      await openFolder('empty_folder');
      await openFolder('tagged');
      await expect
        .poll(() => global.app.evaluate(() => global.heldThumbs.requested))
        .toBe(true);
      await expectElementExist(
        '[data-tid=tagContainer_sidecar-tag]',
        true,
        5000,
      );
      expect(await fse.pathExists(pathLib.join(folder, '.ts', 'pixel.png.jpg')))
        .toBe(false);
    } finally {
      await global.app.evaluate(() => global.heldThumbs.restore());
    }
    // the thumbnail appears once it is generated, the tag stays
    await expect
      .poll(
        () =>
          global.client
            .locator(getGridFileSelector('pixel.png'))
            .evaluate((cell) => cell.innerHTML.includes('pixel.png.jpg')),
        { timeout: 15000 },
      )
      .toBe(true);
    await expectElementExist('[data-tid=tagContainer_sidecar-tag]', true, 2000);
  });

  test('TST0127 - Current thumbnails are neither checked nor signed again on S3 [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Counts the requests to S3');
    const files = Array.from({ length: 12 }, (_, i) => `file${i}.txt`);
    for (const name of files) {
      await createFileS3(name, 'content', 'empty_folder/thumbs');
    }
    for (const name of files) {
      await createFileS3(name + '.jpg', 'thumb', 'empty_folder/thumbs/.ts');
      await createFileS3(
        name + '.json',
        JSON.stringify({ id: 'id-' + name, description: name }),
        'empty_folder/thumbs/.ts',
      );
    }
    // otherwise a thumbnail for the folder is created from its first file
    await createFileS3('tst.jpg', 'thumb', 'empty_folder/thumbs/.ts');
    await openFolder('empty_folder');

    const isInFolder = (request) =>
      decodeURIComponent(request.url()).includes('empty_folder/thumbs/');
    const heads = [];
    let running = 0;
    let maxRunning = 0;
    const isMetaRequest = (request) =>
      isInFolder(request) && request.url().includes('.json');
    const onRequest = (request) => {
      const key = decodeURIComponent(new URL(request.url()).pathname);
      if (
        isInFolder(request) &&
        request.method() === 'HEAD' &&
        /\.(txt|jpg)$/.test(key)
      ) {
        heads.push(key);
      }
      if (isMetaRequest(request) && request.method() === 'GET') {
        running += 1;
        maxRunning = Math.max(maxRunning, running);
      }
    };
    const onDone = (request) => {
      if (isMetaRequest(request) && request.method() === 'GET') {
        running -= 1;
      }
    };
    const getThumbUrls = () =>
      global.client
        .locator('[data-tid=perspectiveGridFileTable]')
        .evaluate((grid) => [
          ...new Set(grid.innerHTML.match(/http[^"')]*\.txt\.jpg\?[^"')]*/g)),
        ]);
    global.client.on('request', onRequest);
    global.client.on('requestfinished', onDone);
    global.client.on('requestfailed', onDone);
    try {
      await openFolder('thumbs');
      await expectElementExist(getGridFileSelector(files[0]), true, 8000);
      await expect
        .poll(async () => (await getThumbUrls()).length, { timeout: 8000 })
        .toBe(files.length);
      await global.client.waitForTimeout(1500);
      expect(heads).toEqual([]);
      expect(maxRunning).toBeGreaterThan(0);
      expect(maxRunning).toBeLessThanOrEqual(6);

      // reopened, the thumbnails keep their links
      const urls = (await getThumbUrls()).sort();
      await reloadDirectory();
      await global.client.waitForTimeout(2500);
      expect((await getThumbUrls()).sort()).toEqual(urls);
      expect(heads).toEqual([]);
    } finally {
      global.client.off('request', onRequest);
      global.client.off('requestfinished', onDone);
      global.client.off('requestfailed', onDone);
    }
  });

  test('TST0128 - A changed file gets a new thumbnail link on S3 [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Local thumbnails have no signed links');
    const folder = 'empty_folder/changing';
    await createFileS3('note.txt', 'first', folder);
    await openFolder('empty_folder');
    await openFolder('changing');
    const getThumbUrl = async () =>
      (
        await global.client
          .locator(getGridFileSelector('note.txt'))
          .evaluate((cell) => cell.innerHTML)
      ).match(/http[^"')]*note\.txt\.jpg\?[^"')]*/)?.[0];
    await expect.poll(getThumbUrl, { timeout: 15000 }).toBeTruthy();
    const firstUrl = await getThumbUrl();

    // the dates of S3 have a resolution of one second
    await global.client.waitForTimeout(1500);
    await createFileS3('note.txt', 'second version', folder);
    await reloadDirectory();

    await expect
      .poll(
        async () => {
          const url = await getThumbUrl();
          return !!url && url !== firstUrl;
        },
        { timeout: 15000 },
      )
      .toBe(true);
  });

  test('TST0129 - Changing folders does not leave channels open [electron]', async () => {
    const cdp = await global.context.newCDPSession(global.client);
    // collects garbage first
    const countChannels = async () => {
      const { result: prototype } = await cdp.send('Runtime.evaluate', {
        expression: 'BroadcastChannel.prototype',
      });
      const { objects } = await cdp.send('Runtime.queryObjects', {
        prototypeObjectId: prototype.objectId,
      });
      const { result } = await cdp.send('Runtime.callFunctionOn', {
        objectId: objects.objectId,
        functionDeclaration: 'function () { return this.length; }',
        returnByValue: true,
      });
      return result.value;
    };
    try {
      await openFolder('empty_folder');
      const before = await countChannels();
      for (let i = 0; i < 3; i += 1) {
        await clickOn('[data-tid=location_' + defaultLocationName + ']');
        await expectElementExist(
          getGridFileSelector('empty_folder'),
          true,
          8000,
        );
        await openFolder('empty_folder');
      }
      expect(await countChannels()).toBe(before);
    } finally {
      await cdp.detach();
    }
  });

  test('TST0130 - Tagging a folder before its metadata is loaded keeps the metadata [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Only the requests to S3 can be delayed');
    const metaPath = 'empty_folder/described/.ts/tsm.json';
    await createFolderS3('described');
    await createFileS3(
      'tsm.json',
      JSON.stringify({
        id: '0d9b8c1e4f5a4c0e9a6f3b2d1c0e9f8b',
        description: 'kept',
        tags: [{ title: 'kept-tag' }],
      }),
      'empty_folder/described/.ts',
    );
    const isMetaListing = (url) =>
      (url.searchParams.get('prefix') ?? '').startsWith(
        'empty_folder/described/.ts',
      );
    let release;
    const released = new Promise((resolve) => {
      release = resolve;
    });
    await global.client.route(isMetaListing, async (route) => {
      await released;
      await route.continue();
    });
    try {
      await openFolder('empty_folder');
      await expectElementExist(getGridFileSelector('described'), true, 8000);
      await clickOn('[data-tid=tagLibrary]');
      await dnd(
        '[data-tid=tagContainer_done]',
        getGridFileSelector('described'),
      );
      await global.client.waitForTimeout(1000);
      release();
      await expect
        .poll(
          async () =>
            (await getS3Json(metaPath)).tags.map((tag) => tag.title),
          { timeout: 15000 },
        )
        .toContain('done');
      const meta = await getS3Json(metaPath);
      expect(meta.description).toBe('kept');
      expect(meta.tags.map((tag) => tag.title)).toEqual(['kept-tag', 'done']);
    } finally {
      release();
      await global.client.unroute(isMetaListing);
      await clickOn('[data-tid=locationManager]');
    }
  });

  test('TST0131 - Metadata that cannot be saved is reported and not shown [electron]', async ({
    isWin,
    testDataDir,
  }) => {
    test.skip(isWin, 'Uses POSIX permissions');
    const folder = pathLib.join(testDataDir, 'empty_folder', 'protected');
    await fse.outputFile(pathLib.join(folder, 'note.txt'), 'note');
    await fse.chmod(folder, 0o555);
    try {
      await openFolder('empty_folder');
      await expectElementExist(getGridFileSelector('protected'), true, 8000);
      await clickOn('[data-tid=tagLibrary]');
      await dnd(
        '[data-tid=tagContainer_done]',
        getGridFileSelector('protected'),
      );
      await expect(
        global.client.locator('[data-tid=notificationTID]', {
          hasText: /EACCES|permission/i,
        }),
      ).toBeVisible({ timeout: 8000 });
      await expect(
        global.client
          .locator(getGridFileSelector('protected'))
          .locator('[data-tid=tagContainer_done]'),
      ).toHaveCount(0);
    } finally {
      await fse.chmod(folder, 0o755);
      await clickOn('[data-tid=locationManager]');
    }
  });

  test('TST0132 - Metadata of subfolders is shown if the metadata folders cannot be listed [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Only the requests to S3 can be refused');
    await createFolderS3('described');
    await createFileS3(
      'tsm.json',
      JSON.stringify({
        id: '0d9b8c1e4f5a4c0e9a6f3b2d1c0e9f8c',
        tags: [{ title: 'folder-tag' }],
      }),
      'empty_folder/described/.ts',
    );
    const isMetaListing = (url) =>
      /^empty_folder\/(.*\/)?\.ts/.test(url.searchParams.get('prefix') ?? '');
    await global.client.route(isMetaListing, (route) =>
      route.fulfill({
        status: 403,
        contentType: 'application/xml',
        headers: { 'access-control-allow-origin': '*' },
        body: '<?xml version="1.0"?><Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>',
      }),
    );
    try {
      await openFolder('empty_folder');
      await expectElementExist(getGridFileSelector('described'), true, 8000);
      await expectElementExist(
        '[data-tid=tagContainer_folder-tag]',
        true,
        8000,
      );
    } finally {
      await global.client.unroute(isMetaListing);
    }
  });

  test('TST0133 - Hiding a default KanBan column keeps the others [web,s3,electron,_pro]', async ({
    isS3,
    testDataDir,
  }) => {
    await createPlainFolder(isS3, testDataDir);
    for (const column of ['column2', 'column3']) {
      const parent = pathLib.posix.join('empty_folder', plainFolder, column);
      if (isS3) {
        await createFileS3('note.txt', 'note', parent);
      } else {
        await createLocalFile(testDataDir, 'note.txt', 'note', parent);
      }
    }
    await openFolder('empty_folder');
    await openFolder(plainFolder);
    await expectElementExist(getGridFileSelector('column3'), true, 8000);
    await clickOn('[data-tid=openKanbanPerspective]');
    await clickOn('[data-tid=column1KanBanColumnActionTID]');
    await clickOn('[data-tid=columnVisibilityTID]');
    await expect
      .poll(
        async () =>
          (
            // can be read while the app is writing it
            await readPlainFolderMeta(isS3, testDataDir).catch(() => undefined)
          )?.customOrder?.folders?.map((dir) => dir.name),
        { timeout: 15000 },
      )
      .toEqual(['column2', 'column3']);
    await expectElementExist('[data-tid=column1KanBanColumnTID]', false, 8000);
    await expectElementExist('[data-tid=column2KanBanColumnTID]', true, 8000);
  });

  test('TST0134 - A thumbnail that is out of date is replaced on screen [electron]', async ({
    testDataDir,
  }) => {
    const folder = pathLib.join(testDataDir, 'empty_folder', 'changed');
    const image = pathLib.join(folder, 'sample.jpg');
    const thumb = pathLib.join(folder, '.ts', 'sample.jpg.jpg');
    await fse.copy(pathLib.join(testDataDir, 'sample.jpg'), image);
    await fse.outputFile(
      thumb,
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64',
      ),
    );
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await fse.utimes(thumb, yesterday, yesterday);
    await openFolder('empty_folder');
    await openFolder('changed');
    // the old thumbnail has a single pixel
    await expect
      .poll(
        () =>
          global.client
            .locator(getGridFileSelector('sample.jpg'))
            .locator('img[data-tid=imageThumbnailTID]')
            .evaluate((img) => img.naturalWidth)
            .catch(() => 0),
        { timeout: 15000 },
      )
      .toBeGreaterThan(1);
  });

  test('TST0135 - A new description does not replace metadata that cannot be read [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Only the requests to S3 can be refused');
    const metaPath = 'empty_folder/described/.ts/tsm.json';
    await createFolderS3('described');
    await createFileS3(
      'tsm.json',
      JSON.stringify(storedMeta),
      'empty_folder/described/.ts',
    );
    await openFolder('empty_folder');
    await expectElementExist(getGridFileSelector('described'), true, 8000);
    await openContextEntryMenu(
      getGridFileSelector('described'),
      'showProperties',
    );
    const allowReading = await refuseReadingFromS3(metaPath);
    try {
      await addDescription('typed text');
      await expectNotOverwritten(metaPath, storedMeta);
      // the text is still there and can be saved later
      await expectElementExist(
        '[data-tid=descriptionChangedTID]',
        true,
        5000,
      );
    } finally {
      await allowReading();
    }
    await clickOn('[data-tid=saveDescriptionTID]');
    await expect
      .poll(async () => (await getS3Json(metaPath)).description, {
        timeout: 15000,
      })
      .toContain('typed text');
    const meta = await getS3Json(metaPath);
    expect(meta.id).toBe(storedMeta.id);
    expect(meta.tags.map((tag) => tag.title)).toEqual(['kept-tag']);
  });

  test('TST0136 - Opening a file does not replace metadata that cannot be read [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Only the requests to S3 can be refused');
    const metaPath = 'empty_folder/.ts/note.txt.json';
    await createFileS3('note.txt', 'note', 'empty_folder');
    await createFileS3(
      'note.txt.json',
      JSON.stringify(storedMeta),
      'empty_folder/.ts',
    );
    const allowReading = await refuseReadingFromS3(metaPath);
    try {
      await openFolder('empty_folder');
      await openFile('note.txt', 'showPropertiesTID');
      await global.client.waitForTimeout(2000);
      expect(await getS3Json(metaPath)).toEqual(storedMeta);
    } finally {
      await allowReading();
    }
  });

  test('TST0137 - Renaming a tag does not replace metadata that cannot be read [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Only the requests to S3 can be refused');
    const metaPath = 'empty_folder/.ts/note.txt.json';
    await createFileS3('note.txt', 'note', 'empty_folder');
    await createFileS3(
      'note.txt.json',
      JSON.stringify(storedMeta),
      'empty_folder/.ts',
    );
    await openFolder('empty_folder');
    await expectElementExist('[data-tid=tagContainer_kept-tag]', true, 8000);
    const allowReading = await refuseReadingFromS3(metaPath);
    try {
      await clickOn('[data-tid=tagMoreButton_kept-tag]');
      await clickOn('[data-tid=editTagDialogMenu]');
      await setInputKeys('editTagEntryDialog_input', 'Edited');
      await clickOn('[data-tid=confirmEditTagEntryDialog]');
      await expectNotOverwritten(metaPath, storedMeta);
    } finally {
      await allowReading();
    }
  });

  test('TST0138 - Hiding a KanBan column does not replace metadata that cannot be read [web,s3,electron,_pro]', async ({
    isS3,
    testDataDir,
  }) => {
    test.skip(!isS3, 'Only the requests to S3 can be refused');
    const metaPath = 'empty_folder/' + plainFolder + '/.ts/tsm.json';
    await createPlainFolder(isS3, testDataDir);
    await createFileS3(
      'tsm.json',
      JSON.stringify(storedMeta),
      'empty_folder/' + plainFolder + '/.ts',
    );
    await openFolder('empty_folder');
    await openFolder(plainFolder);
    await expectElementExist(getGridFileSelector('column1'), true, 8000);
    await clickOn('[data-tid=openKanbanPerspective]');
    const allowReading = await refuseReadingFromS3(metaPath);
    try {
      await clickOn('[data-tid=column1KanBanColumnActionTID]');
      await clickOn('[data-tid=columnVisibilityTID]');
      await expectNotOverwritten(metaPath, storedMeta);
    } finally {
      await allowReading();
    }
  });

  test('TST0139 - An unsaved description is not lost if saving fails when another file is opened [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Only the requests to S3 can be refused');
    const metaPath = 'empty_folder/.ts/note.txt.json';
    await createFileS3('note.txt', 'note', 'empty_folder');
    await createFileS3('other.txt', 'other', 'empty_folder');
    await createFileS3(
      'note.txt.json',
      JSON.stringify(storedMeta),
      'empty_folder/.ts',
    );
    await openFolder('empty_folder');
    await openFile('note.txt', 'showPropertiesTID');
    await typeDescription('typed text');
    const allowReading = await refuseReadingFromS3(metaPath);
    try {
      await openContextEntryMenu(
        getGridFileSelector('other.txt'),
        'showPropertiesTID',
      );
      await clickOn('[data-tid=confirmSaveDescCloseDialog]');
      await expectNotOverwritten(metaPath, storedMeta);
    } finally {
      await allowReading();
    }
    await expectElementExist('[data-tid=OpenedTIDnote_txt]', true, 8000);
    await clickOn('[data-tid=descriptionTabTID]');
    await expect(
      global.client.locator('[data-tid=descriptionTID]'),
    ).toContainText('typed text');
    await clickOn('[data-tid=saveDescriptionTID]');
    await expect
      .poll(async () => (await getS3Json(metaPath)).description, {
        timeout: 15000,
      })
      .toContain('typed text');
  });

  test('TST0141 - A description that S3 refuses to save stays in the editor [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Only the requests to S3 can be refused');
    const metaPath = 'empty_folder/described/.ts/tsm.json';
    await createFolderS3('described');
    await createFileS3(
      'tsm.json',
      JSON.stringify(storedMeta),
      'empty_folder/described/.ts',
    );
    await openFolder('empty_folder');
    await expectElementExist(getGridFileSelector('described'), true, 8000);
    await openContextEntryMenu(
      getGridFileSelector('described'),
      'showProperties',
    );
    const allowSaving = await refuseSavingToS3(metaPath);
    try {
      await addDescription('typed text');
      expect(await isErrorShown(metaPath)).toBe(true);
      expect(await getS3Json(metaPath)).toEqual(storedMeta);
      // not shown as saved, the text can be saved later
      await expectElementExist('[data-tid=descriptionChangedTID]', true, 5000);
      await expect(
        global.client.locator(getGridFileSelector('described')),
      ).not.toContainText('typed text');
    } finally {
      await allowSaving();
    }
    await clickOn('[data-tid=saveDescriptionTID]');
    await expect
      .poll(async () => (await getS3Json(metaPath)).description, {
        timeout: 15000,
      })
      .toContain('typed text');
    await expectElementExist('[data-tid=editDescriptionTID]', true, 8000);
  });
});
