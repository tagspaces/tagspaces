/*
 * Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved.
 */
import {
  AddRemovePropertiesTags,
  getPropertiesFileName,
  getPropertiesTags,
} from './file.properties.helpers';
import { expect, test } from './fixtures';
import {
  addDescription,
  checkSettings,
  clickOn,
  clickOnIfVisible,
  createLocation,
  createNewDirectory,
  dnd,
  expectElementExist,
  getAttribute,
  getElementScreenshot,
  getGridFileSelector,
  isBackgroundImageLoaded,
  openFolder,
  openFolderProp,
  setInputValue,
  waitUntilChanged
} from './general.helpers';
import {
  createFileS3,
  createLocalFile,
  startTestingApp,
  stopApp,
  testDataRefresh,
} from './hook';
import { openContextEntryMenu } from './test-utils';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';


test.afterEach(async ({ page }, testInfo) => {
  await clearDataStorage();
  await stopApp();
});

test.beforeEach(
  async ({ isS3, testDataDir, isWeb, webServerPort }, testInfo) => {
    if (isS3) {
      await startTestingApp({ isWeb, isS3, webServerPort, testInfo });
      await closeWelcomePlaywright();
    } else {
      await startTestingApp(
        { isWeb, isS3, webServerPort, testInfo },
        'extconfig.js',
      );
    }
    // files left in empty_folder by an earlier test change how it looks
    await testDataRefresh(isS3, testDataDir);
    await createLocation({ isS3, testDataDir });

    await openFolderProp('empty_folder');
  },
);

/**
 * A menu or dialog that fades out slightly changes the colors below it. Closed
 * dialogs can stay in the page, but hidden.
 */
async function waitForClosedDialogs() {
  await expect(global.client.locator('.MuiModal-root:visible')).toHaveCount(0, {
    timeout: 10000,
  });
}

test.describe('TST02 - Folder properties', () => {
  test('TST0201 - Open in main area [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    const testFile = 'file_in_empty_folder.txt';
    if (isS3) {
      await createFileS3(testFile);
    } else {
      await createLocalFile(testDataDir, testFile);
    }
    await clickOn('[data-tid=propsActionsMenuTID]');
    await clickOn('[data-tid=openInMainAreaTID]');
    await expectElementExist(getGridFileSelector(testFile), true, 5000);
  });

  test('TST0204 - Reload folder from toolbar [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    let propsTags = await getPropertiesTags();
    expect(propsTags).toHaveLength(0);
    const tagTitle = 'test-tag';
    const tsmJson = {
      appName: 'TagSpaces',
      appVersion: '5.3.5',
      description:
        "**Lorem Ipsum** is simply dummy text of the printing and typesetting industry. Lorem Ipsum has been the industry's standard dummy text ever since the 1500s, when an unknown printer took a galley of type and scrambled it to make a type specimen book. It has survived not only five centuries, but also the leap into electronic typesetting, remaining essentially unchanged. It was popularised in the 1960s with the release of Letraset sheets containing Lorem Ipsum passages, and more recently with desktop publishing software like Aldus PageMaker including versions of Lorem Ipsum.\n\n## Why do we use it?\n\nIt is a long established fact that a reader will be distracted by the readable content of a page when looking at its layout. The point of using Lorem Ipsum is that it has a more-or-less normal distribution of letters, as opposed to using 'Content here, content here', making it look like readable English. Many desktop publishing packages and web page editors now use Lorem Ipsum as their default model text, and a search for 'lorem ipsum' will uncover many web sites still in their infancy. Various versions have evolved over the years, sometimes by accident, sometimes on purpose \n",
      lastUpdated: 1684224090695,
      tags: [
        {
          title: 'test-tag',
          color: '#61DD61',
          textcolor: 'white',
          type: 'sidecar',
        },
      ],
      id: '73e839b38d034a4a807971e755c17091',
    };
    if (isS3) {
      await createFileS3(
        'tsm.json',
        JSON.stringify(tsmJson),
        'empty_folder/.ts',
      );
    } else {
      await createLocalFile(
        testDataDir,
        'tsm.json',
        JSON.stringify(tsmJson),
        'empty_folder/.ts',
      );
    }

    await clickOn('[data-tid=propsActionsMenuTID]');
    await clickOn('[data-tid=reloadFolderTID]');

    await expectElementExist(
      '[data-tid=PropertiesTagsSelectTID] [data-tid=tagContainer_' +
        tagTitle +
        ']',
      true,
      4000,
    );

    await clickOn('[data-tid=descriptionTabTID]');
    // await clickOn('[data-tid=editDescriptionTID]');
    const editor = await global.client.waitForSelector(
      '[data-tid=descriptionTID] .milkdown', //[contenteditable=true]'
    );
    const description = await editor.innerText();
    expect(description.replace(/[\s*#]/g, '')).toMatch(
      tsmJson.description.replace(/[\s*#]/g, ''),
    );
  });

  test('TST0205 - Delete folder from toolbar [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    await clickOn('[data-tid=propsActionsMenuTID]');
    await clickOn('[data-tid=deleteFolderTID]');
    await clickOn('[data-tid=confirmDeleteTID]');
    await expectElementExist('OpenedTIDempty_folder', false, 5000);
    await expectElementExist(getGridFileSelector('empty_folder'), false, 5000);
    await testDataRefresh(isS3, testDataDir);
  });

  test('TST0206 - Rename folder [web,s3,electron]', async () => {
    const newTile = 'folderRenamed';

    await openFolder('empty_folder');
    const propsFolderName = await getPropertiesFileName();
    await clickOn('[data-tid=startRenameEntryTID]');
    await setInputValue('[data-tid=fileNameProperties] input', newTile);
    await clickOn('[data-tid=confirmRenameEntryTID]');
    // await waitForNotification();
    await global.client.waitForSelector(
      '[data-tid=fileNameProperties] input[value="' + newTile + '"]',
    );
    const propsNewFolderName = await getPropertiesFileName();
    expect(propsFolderName).not.toBe(propsNewFolderName);
    //await testDataRefresh(isS3, testDataDir);

    //turn folderName back
    await clickOn('[data-tid=startRenameEntryTID]');
    await clickOn('[data-tid=fileNameProperties] input');
    await setInputValue('[data-tid=fileNameProperties] input', propsFolderName);
    await clickOn('[data-tid=confirmRenameEntryTID]');
    // await waitForNotification();
    await global.client.waitForSelector(
      '[data-tid=fileNameProperties] input[value="' + propsFolderName + '"]',
    );
    const propsOldFileName = await getPropertiesFileName();
    expect(propsOldFileName).toBe(propsFolderName);
  });

  test('TST0207 - Move folder [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    const targetFolder = 'empty_folder';
    const newFolder = await createNewDirectory('srcFolder');
    // select folder to move
    await clickOn('[data-tid=gridPerspectiveCopySelectedFiles]'); //todo moveCopyEntryTID
    await clickOn('[data-tid=MoveTarget' + targetFolder + ']');
    // The dialog persists the last-used mode in Redux; pin it to Move here.
    await clickOn('[data-tid=mcfModeMove]');
    await clickOn('[data-tid=confirmMoveFiles]');
    // For directory moves on a local location the file-upload dialog shows
    // no progress (0/0) so only the minimize button is rendered.
    await clickOnIfVisible('[data-tid=uploadCloseAndClearTID]');
    await clickOnIfVisible('[data-tid=uploadMinimizeDialogTID]');
    await expectElementExist(getGridFileSelector(newFolder), false, 5000);
    await global.client.dblclick('[data-tid=fsEntryName_' + targetFolder + ']');
    await expectElementExist(getGridFileSelector(newFolder), true, 5000);
    await testDataRefresh(isS3, testDataDir);
  });

  test('TST0210 - Add and remove tag to folder with dropdown menu [web,s3,electron]', async () => {
    await AddRemovePropertiesTags(['test-tag1', 'test-tag2']);
  });
  test('TST0211 - Add tag folder with DnD from tag library [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    const tagName = 'article';
    await clickOn('[data-tid=tagLibrary]');
    await dnd(
      '[data-tid=tagContainer_' + tagName + ']',
      '[data-tid=PropertiesTagsSelectTID]',
    );
    await expectElementExist(
      '[data-tid=tagContainer_' + tagName + ']',
      true,
      8000,
      '[data-tid=perspectiveGridFileTable]',
    );
    await expectElementExist(
      '[data-tid=tagContainer_' + tagName + ']',
      true,
      8000,
      '[data-tid=PropertiesTagsSelectTID]',
    );

    await expectElementExist('[data-tid=OpenedTIDempty_folder]', true, 5000);
    await testDataRefresh(isS3, testDataDir);
  });

  test('TST0213 - Add description to folder [web,s3,electron]', async () => {
    await addDescription('testDescription');
    await expectElementExist(
      '[data-tid=gridCellDescription]',
      true,
      10000,
      getGridFileSelector('empty_folder'),
    );
  });

  test('TST0215 - Link for internal sharing + copy [web,s3,electron]', async () => {
    const sharingLink = await global.client.waitForSelector(
      '[data-tid=sharingLinkTID] input',
    );
    const sharingLinkValue = await sharingLink.getAttribute('value');

    await clickOn('[data-tid=openLinkNavigationTID]');
    await setInputValue('[data-tid=openLinkTID] input', sharingLinkValue);
    await clickOn('[data-tid=openLinkTID] input');
    await clickOn('[data-tid=confirmOpenLink]');
    await expectElementExist('[data-tid=currentDir_empty_folder]', true, 5000);
  });

  test('TST0216 - Set gallery perspective as default for folder [web,s3,electron,_pro]', async () => {
    const fileName = 'sample.jpg';
    await openContextEntryMenu(
      getGridFileSelector(fileName),
      'fileMenuMoveCopyFile',
    );
    await clickOn('[data-tid=MoveTargetempty_folder]');
    await clickOn('[data-tid=mcfModeCopy]');
    await clickOn('[data-tid=confirmCopyFiles]');
    await clickOnIfVisible('[data-tid=uploadCloseAndClearTID]');
    await clickOn('[data-tid=changePerspectiveTID]', {
      // force: true,
      timeout: 15000,
    }); // todo double click
    await clickOn('li[data-value=gallery]');
    await clickOn(getGridFileSelector('empty_folder'));
    await openContextEntryMenu(
      getGridFileSelector('empty_folder'),
      'openDirectory',
    );
    await expectElementExist(
      '[data-tid=perspectiveGalleryToolbar]',
      true,
      5000,
    );
    // await clearDataStorage();
    // turn back grid perspective
    await clickOn('[data-tid=changePerspectiveTID]');
    await clickOn('li[data-value=grid]');
    await expectElementExist('[data-tid=gridperspectiveToolbar]', true, 5000);
  });

  test('TST0218 - Set and remove predefined background gradient for folder [web,s3,electron,_pro]', async () => {
    await openFolder('empty_folder');
    await checkSettings('[data-tid=settingsSetShowUnixHiddenEntries]', false);
    const targetSelector = '[data-tid=backgroundTID]';
    await waitForClosedDialogs();
    const initScreenshot = await getElementScreenshot(
      '[data-tid=perspectiveGridFileTable]',
    );
    const initStyle = await getAttribute(targetSelector, 'class');
    console.log('Init Style:', initStyle);
    await clickOn('[data-tid=changeBackgroundColorTID]');
    await clickOn('[data-tid=backgroundTID1]');

    await waitUntilChanged(
      targetSelector,
      initStyle, //'height: 100%; background: rgba(0, 0, 0, 0.267);',
      'class',
      15000,
    );

    const withBgnColorScreenshot = await getElementScreenshot(
      '[data-tid=perspectiveGridFileTable]',
    );
    const bgStyle = await getAttribute(targetSelector, 'class');
    expect(initScreenshot).not.toBe(withBgnColorScreenshot);
    console.log('BG Style:', bgStyle);
    // remove background
    await clickOn('[data-tid=backgroundClearTID]');
    await clickOn('[data-tid=confirmConfirmResetColorDialog]');

    await waitUntilChanged(
      targetSelector,
      bgStyle, //'height: 100%; background: transparent;',
      'class',
      15000,
    );

    await waitForClosedDialogs();
    await expect
      .poll(() => getElementScreenshot('[data-tid=perspectiveGridFileTable]'), {
        timeout: 10000,
      })
      .toBe(initScreenshot);
  });

  test('TST0219 - Set and remove predefined folder thumbnail [web,s3,electron,_pro]', async ({
    isWeb,
    isWin,
  }) => {
    const screenshotSelector = '[data-tid=fsEntryName_empty_folder]'; // > div
    await openContextEntryMenu(
      getGridFileSelector('empty_folder'),
      'showProperties',
    );
    await waitForClosedDialogs();
    const initScreenshot = await getElementScreenshot(screenshotSelector);
    await clickOn('[data-tid=changeThumbnailTID]');
    await clickOn('ul[data-tid=predefinedThumbnailsTID] > li');
    await clickOn('[data-tid=confirmCustomThumb]');

    const imgElement = await global.client.waitForSelector(
      '[data-tid=fsEntryName_empty_folder] img', //[contenteditable=true]'
      { timeout: 10000 },
    );
    const srcValue = await imgElement.getAttribute('src');
    expect(srcValue.indexOf('.ts/tst.jpg')).toBeGreaterThan(-1);

    // Wait for thumbnail to fully render before screenshot
    await global.client.waitForTimeout(500);
    const withThumbScreenshot = await getElementScreenshot(screenshotSelector);
    expect(initScreenshot).not.toBe(withThumbScreenshot);

    // remove thumb
    await clickOn('[data-tid=changeThumbnailTID]');
    await clickOn('[data-tid=clearThumbnail]');

    await expectElementExist(screenshotSelector + ' img', false, 10000);
    if (!isWeb && !isWin) {
      // thumbnails are visual equal on windows but with diff base64 screenshots
      await expect
        .poll(() => getElementScreenshot(screenshotSelector), {
          timeout: 10000,
        })
        .toBe(initScreenshot);
    }
    //todo check if tsb.jpg not exist
  });

  /**
   * bgnRemovedScreenshot not always the same on web
   */
  test('TST0220 - Set and remove predefined folder background [s3,electron,_pro]', async () => {
    await openFolderProp('empty_folder');
    await openFolder('empty_folder');

    const targetSelector = '[data-tid=backgroundTID]>div'; //'[data-tid=perspectiveGridFileTable]';

    // Set background
    await clickOn('[data-tid=changeBackgroundImageTID]');
    await clickOn('ul[data-tid=predefinedBackgroundsTID] > li');

    await expectElementExist(
      '[data-tid=bgnColorPickerDialogContent] > img',
      true,
      5000,
    );
    await clickOn('[data-tid=colorPickerConfirm]');

    await expect
      .poll(() => isBackgroundImageLoaded(targetSelector), { timeout: 10000 })
      .toBe(true);

    // Remove background
    await clickOn('[data-tid=changeBackgroundImageTID]');
    await clickOn('[data-tid=clearBackground]');
    await expect
      .poll(() => isBackgroundImageLoaded(targetSelector), { timeout: 10000 })
      .toBe(false);
  });
});
