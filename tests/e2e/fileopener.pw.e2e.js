// import { expect, test } from '@playwright/test';
import fse from 'fs-extra';
import pathLib from 'path';
import { dataTidFormat } from '../../src/renderer/services/test';
import {
  AddRemovePropertiesTags,
  getPropertiesFileName,
} from './file.properties.helpers';
import { expect, test } from './fixtures';
import {
  addDescription,
  clickOn,
  createFile,
  createRevision,
  dnd,
  expectElementExist,
  expectFileContain,
  expectFileSizeGt,
  expectMetaFilesExist,
  frameLocator,
  getGridFileName,
  getGridFileSelector,
  getRevision,
  isDisplayed,
  isErrorShown,
  openFile,
  openFolder,
  refuseSavingToS3,
  selectorFile,
  setInputValue,
  setSettings,
  writeTextInIframeInput,
} from './general.helpers';
import { getS3File } from '../s3rver/S3DataRefresh';
import {
  createFileS3,
  createLocalFile,
  startTestingApp,
  stopApp,
  testDataRefresh,
} from './hook';
import {
  createPwLocation,
  createS3Location,
  defaultLocationName,
} from './location.helpers';
import { openContextEntryMenu } from './test-utils';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';

test.afterEach(async ({ isS3, testDataDir }, testInfo) => {
  await testDataRefresh(isS3, testDataDir);
  await clearDataStorage();
  await stopApp();
});

test.beforeEach(
  async ({ isS3, isWeb, webServerPort, testDataDir }, testInfo) => {
    await startTestingApp(
      { isWeb, isS3, webServerPort, testInfo },
      isS3 ? undefined : 'extconfig.js',
    );
    if (isS3) {
      await closeWelcomePlaywright();
      await createS3Location('', defaultLocationName, true);
    } else {
      await createPwLocation(testDataDir, defaultLocationName, true);
    }
    await clickOn('[data-tid=location_' + defaultLocationName + ']');
    await expectElementExist(getGridFileSelector('empty_folder'), true, 15000);
    global.client.on('dialog', (dialog) => dialog.accept());
    // If its have opened file
    // await closeFileProperties();
  },
);

test.describe('TST08 - File folder properties', () => {
  test('TST0801 - Arrow keys select next prev file (keybindings) [web,s3,electron]', async () => {
    // open fileProperties
    await clickOn(selectorFile);
    const firstFileName = await getGridFileName(0);

    await expectElementExist(
      '[data-tid=OpenedTID' + dataTidFormat(firstFileName) + ']',
      true,
      8000,
    );

    const propsFileName = await getPropertiesFileName();
    expect(firstFileName).toBe(propsFileName);

    if (await isDisplayed('[data-tid=fileNameProperties] input', true, 3000)) {
      await clickOn('[data-tid=detailsTabTID]');
    }
    await global.client.keyboard.press('ArrowDown');
    const secondFileName = await getGridFileName(1);
    await expectElementExist(
      '[data-tid=OpenedTID' + dataTidFormat(secondFileName) + ']',
      true,
      5000,
    );
    const propsNextFileName = await getPropertiesFileName();
    expect(secondFileName).toBe(propsNextFileName);

    if (await isDisplayed('[data-tid=fileNameProperties] input', true, 3000)) {
      await clickOn('[data-tid=detailsTabTID]');
    }
    await global.client.keyboard.press('ArrowUp');
    await expectElementExist(
      '[data-tid=OpenedTID' + dataTidFormat(firstFileName) + ']',
      true,
      5000,
    );
    const propsPrevFileName = await getPropertiesFileName();
    expect(propsPrevFileName).toBe(firstFileName);
  });

  test('TST0802 - Open next file buttons [web,s3,electron]', async () => {
    // open fileProperties
    await clickOn(selectorFile);
    const firstFileName = await getGridFileName(0);
    await expectElementExist(
      '[data-tid=OpenedTID' + dataTidFormat(firstFileName) + ']',
      true,
      8000,
    );
    const propsFileName = await getPropertiesFileName();
    expect(firstFileName).toBe(propsFileName);

    await clickOn('[data-tid=fileContainerNextFile]');

    const secondFileName = await getGridFileName(1);
    await expectElementExist(
      '[data-tid=OpenedTID' + dataTidFormat(secondFileName) + ']',
      true,
      5000,
    );
    const propsNextFileName = await getPropertiesFileName();
    expect(secondFileName).toBe(propsNextFileName);
  });

  test('TST0803 - Open previous files buttons [web,s3,electron]', async () => {
    // open fileProperties
    await clickOn(selectorFile);

    const firstFileName = await getGridFileName(0);
    await expectElementExist(
      '[data-tid=OpenedTID' + dataTidFormat(firstFileName) + ']',
      true,
      8000,
    );
    const propsFileName = await getPropertiesFileName();
    expect(firstFileName).toBe(propsFileName);

    await clickOn('[data-tid=fileContainerPrevFile]');
    const lastFileName = await getGridFileName(-1, false);
    await expectElementExist(
      '[data-tid=OpenedTID' + dataTidFormat(lastFileName) + ']',
      true,
      5000,
    );
    const propsNextFileName = await getPropertiesFileName();
    expect(lastFileName.replace(/ *\[[^\]]*]/, '')).toBe(propsNextFileName);
  });

  /**
   * full width button not visible on electron (github app size specific)
   */
  test('TST0804 - Open file in full width [web,s3]', async () => {
    // open fileProperties
    await clickOn(selectorFile);
    await clickOn('[data-tid=propsActionsMenuTID]');
    await clickOn('[data-tid=openInFullWidthTID]');
    const folderSelector = await global.client.$(
      '[data-tid=folderContainerTID]',
    ); //.isHidden();
    expect(await folderSelector.isHidden()).toBe(true);
    await clickOn('[data-tid=propsActionsMenuTID]');
    await clickOn('[data-tid=openInFullWidthTID]');
    await clickOn('[id=mobileMenuButton]');
  });

  test('TST0805 - Rename opened file [web,s3,electron]', async ({}) => {
    const fileName = 'sample.svg';
    const newTitle = 'renamed.svg';
    // set setting PersistTagsInSidecarFile in order to add meta json file
    await setSettings('[data-tid=settingsSetPersistTagsInSidecarFile]', true);

    // open fileProperties
    await openFile(fileName, 'showPropertiesTID');

    await AddRemovePropertiesTags(['test-tag1', 'test-tag2'], {
      add: true,
      remove: false,
    });
    const propsFileName = await getPropertiesFileName();
    expect(propsFileName).toBe(fileName);

    await clickOn('[data-tid=startRenameEntryTID]');
    await setInputValue('[data-tid=fileNameProperties] input', newTitle);
    await clickOn('[data-tid=confirmRenameEntryTID]');

    await global.client.waitForSelector(
      '[data-tid=fileNameProperties] input[value="' + newTitle + '"]',
    );
    const propsNewFileName = await getPropertiesFileName();
    expect(propsNewFileName).toBe(newTitle);

    const arrayMeta = [propsNewFileName + '.json'];
    /*global.isWeb || global.isMinio
        ? [propsNewFileName + '.json'] // check meta file renamed, thumbnails are not created on web or minio
        : [propsNewFileName + '.json', propsNewFileName + '.jpg'];*/ // check meta and thumbnail renamed
    await expectMetaFilesExist(arrayMeta);
    await setSettings('[data-tid=settingsSetPersistTagsInSidecarFile]', true);
  });

  test.skip('TST0806 - Download file [manual]', async () => {});

  test('TST0808 - Add and remove tags to a file (file names) [web,s3,electron]', async () => {
    // open fileProperties
    const fileName = 'sample.epub'; //'sample.svg';
    await openFile(fileName, 'showPropertiesTID');
    await AddRemovePropertiesTags(['test-tag1', 'test-tag2']);
  });

  test('TST0809 - Add and remove tag to a file (sidecar files) [web,s3,electron]', async () => {
    // global.client.setDefaultTimeout(300000);
    await setSettings('[data-tid=settingsSetPersistTagsInSidecarFile]', true);
    // open fileProperties
    const fileName = 'sample.bmp';
    await openFile(fileName, 'showPropertiesTID');
    await AddRemovePropertiesTags(['test-tag1', 'test-tag2']);
    await setSettings('[data-tid=settingsSetPersistTagsInSidecarFile]', true);
  });

  test('TST0810 - Tag file drag&drop in file opener [web,s3,electron]', async () => {
    const tagName = 'article';
    await clickOn('[data-tid=tagLibrary]');
    await dnd(
      '[data-tid=tagContainer_' + tagName + ']',
      getGridFileSelector('sample.ico'),
    );
    await expectElementExist(
      '[data-tid=tagContainer_' + tagName + ']',
      true,
      8000,
      '[data-tid=perspectiveGridFileTable]',
    );

    // After tagging, the file is renamed to include the tag in its filename
    const taggedFile = 'sample [' + tagName + '].ico';
    await expectElementExist(getGridFileSelector(taggedFile), true, 10000);
    await openContextEntryMenu(
      getGridFileSelector(taggedFile),
      'showPropertiesTID',
    );

    //const propsTags = await getPropertiesTags();
    // expect(propsTags).toContain(tagName);
    await expectElementExist(
      '[data-tid=PropertiesTagsSelectTID] [data-tid=tagContainer_' +
        tagName +
        ']',
      true,
      4000,
    );
  });

  test('TST0811 - Duplicate file [web,s3,electron]', async () => {
    await openContextEntryMenu(
      getGridFileSelector('sample.jpg'),
      'fileMenuDuplicateFileTID',
    );
    await expectElementExist('[data-tid=tagContainer_copy]', true, 10000);
  });

  test.skip('TST3004 - Folder Tagging [Pro]', async () => {});

  /**
   * Description is Pro feature (if no Pro editDescription button is disabled)
   */
  test('TST3001 - Description for files [web,s3,electron]', async () => {
    const desc = 'testDescription';
    // open fileProperties
    await openFile('sample.pdf');
    await addDescription(desc);
    await expectElementExist(
      '[data-tid=gridCellDescription]',
      true,
      10000,
      getGridFileSelector('sample.pdf'),
    );
  });

  /**
   * reload file button failed on web windows only but the problem is in test only
   */
  test('TST0812 - Reload file [s3,electron]', async ({ isS3, testDataDir }) => {
    // open fileProperties
    await clickOn(getGridFileSelector('sample.txt'));
    //Toggle Properties

    await expectFileContain();

    const newFileContent = 'testing_file_content';
    if (isS3) {
      await createFileS3('sample.txt', newFileContent, '.');
    } else {
      await createLocalFile(testDataDir, 'sample.txt', newFileContent, '.');
    }
    await clickOn('[data-tid=propsActionsMenuTID]');
    await clickOn('[data-tid=reloadPropertiesTID]');
    await expectFileContain(newFileContent, 15000);
  });

  test('TST0813 - Delete file and check meta and thumbnails deleted [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    const fileName = 'new_file.svg';
    const svg = `<svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      width="32"
      height="32"
      fill="none"
      stroke="#bbbbbb22"
    ><path d="M6 2 L6 30 26 30 26 10 18 2 Z M18 2 L18 10 26 10" />
    </svg>`;
    await setSettings('[data-tid=settingsSetPersistTagsInSidecarFile]', true);
    if (isS3) {
      await createFileS3(fileName, svg);
    } else {
      await createLocalFile(testDataDir, fileName, svg);
    }
    await openFolder('empty_folder');
    await expectElementExist(getGridFileSelector(fileName));
    await openFile(fileName, 'showPropertiesTID');

    const tags = ['test-tag1', 'test-tag2'];
    // add meta json to file
    await AddRemovePropertiesTags(tags, {
      add: true,
      remove: false,
    });
    const arrayMeta = [fileName + '.json'];
    /*global.isWeb || global.isMinio || global.isS3
        ? [fileName + '.json'] // check meta, thumbnails are not created on web or minio
        : [fileName + '.json', fileName + '.jpg'];*/ // check meta and thumbnail

    await expectMetaFilesExist(arrayMeta, true);

    await clickOn('[data-tid=propsActionsMenuTID]');
    await clickOn('[data-tid=deleteEntryTID]');
    await clickOn('[data-tid=confirmDeleteTID]');
    await expectElementExist(getGridFileSelector(fileName), false, 5000);
    // Deleting the opened entry must also close its viewer/editor.
    await expectElementExist(
      '[data-tid=OpenedTID' + dataTidFormat(fileName) + ']',
      false,
      5000,
    );

    await expectMetaFilesExist(arrayMeta, false);
    await setSettings('[data-tid=settingsSetPersistTagsInFileName]', true);
  });

  test('TST0813b - Delete file opened in viewer closes it [web,s3,electron]', async () => {
    const fileName = 'sample.txt';
    // Open in the actual file viewer (not the properties panel).
    await openFile(fileName);
    await clickOn('[data-tid=propsActionsMenuTID]');
    await clickOn('[data-tid=deleteEntryTID]');
    await clickOn('[data-tid=confirmDeleteTID]');
    await expectElementExist(getGridFileSelector(fileName), false, 5000);
    await expectElementExist(
      '[data-tid=OpenedTID' + dataTidFormat(fileName) + ']',
      false,
      5000,
    );
  });

  test('TST0813a - Delete file and check revisions deleted [web,s3,electron,_pro]', async () => {
    const fileName = 'sample.txt';
    await openFile(fileName);
    await createRevision();

    const revision = await getRevision(1);
    expect(revision).not.toBeUndefined();
    const entryId = revision.id.split('-')[0];
    await expectMetaFilesExist([revision.file], true, entryId);

    await clickOn('[data-tid=propsActionsMenuTID]');
    await clickOn('[data-tid=deleteEntryTID]');
    await clickOn('[data-tid=confirmDeleteTID]');
    await expectElementExist(getGridFileSelector(fileName), false, 5000);

    await expectMetaFilesExist([revision.file], false, revision.id);
  });

  /**
   * TODO dont work on web tests https://trello.com/c/93iEURf4/731-migrate-fullscreen-to-https-githubcom-snakesilk-react-fullscreen
   * dont work on electron Mac https://github.com/microsoft/playwright/issues/1086
   */
  test('TST0814 - Open file fullscreen and exit with close button [s3,electron]', async ({
    isWin,
  }) => {
    if (isWin) {
      // open fileProperties
      await clickOn(getGridFileSelector('sample.webm'));
      await clickOn('[data-tid=propsActionsMenuTID]');
      await clickOn('[data-tid=fileContainerSwitchToFullScreen]');
    }
  });

  test.skip('TST0815 - Test opening file, while TS is in fullscreen(F11) [manual]', async () => {});

  test.skip('TST0817 - Open file fullscreen and exit with ESC button [electron]', async () => {});

  test.skip('TST0818 - Open in new tab in the web version [Web]', async () => {});

  test.skip('TST0819 - Open file natively [manual]', async () => {});

  test.skip('TST0820 - Open containing folder [manual]', async () => {});

  test.skip('TST0821 - Toggle File Properties [electron]', async () => {});

  test.skip('TST0823 - Show thumbnail in the properties if available [Pro]', async () => {});

  test.skip('TST0824 - Change file thumbnail / Reset thumbnail [Pro]', async () => {});

  test.skip('TST0825 - Change folder thumbnail / Reset thumbnail [Pro]', async () => {});

  test('TST0827 - Link for internal sharing + copy [web,s3,electron]', async () => {
    const fileName = 'sample.jpg';
    await openFile(fileName, 'showPropertiesTID');

    const sharingLinkValue = await global.client.inputValue(
      '[data-tid=sharingLinkTID] input',
    );

    await clickOn('[data-tid=fileContainerCloseOpenedFile]');

    await clickOn('[data-tid=openLinkNavigationTID]');
    await setInputValue('[data-tid=openLinkTID] input', sharingLinkValue);
    await clickOn('[data-tid=confirmOpenLink]');
    await expectElementExist(
      '[data-tid=OpenedTID' + dataTidFormat(fileName) + ']',
      true,
      5000,
    );
  });

  test('TST0832 - Sharing link of a file with an encoded sequence in its name [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    const fileName = 'report%20final.txt';
    if (isS3) {
      await createFileS3(fileName, 'report');
    } else {
      await createLocalFile(testDataDir, fileName, 'report');
    }
    await openFolder('empty_folder');
    await expectElementExist(getGridFileSelector(fileName), true, 8000);
    await openFile(fileName, 'showPropertiesTID');

    const sharingLinkValue = await global.client.inputValue(
      '[data-tid=sharingLinkTID] input',
    );
    await clickOn('[data-tid=fileContainerCloseOpenedFile]');
    const openedFile = '[data-tid=OpenedTID' + dataTidFormat(fileName) + ']';
    await expectElementExist(openedFile, false, 5000);

    await clickOn('[data-tid=openLinkNavigationTID]');
    await setInputValue('[data-tid=openLinkTID] input', sharingLinkValue);
    await clickOn('[data-tid=confirmOpenLink]');
    await expectElementExist(openedFile, true, 8000);
  });

  test('TST0828 - Toggle file revisions [web,s3,electron,_pro]', async () => {
    const fileName = 'sample.html';
    await openFile(fileName);
    await createRevision(
      'revision content',
      '.jodit-wysiwyg[contenteditable=true]',
    );
    const revision = await getRevision(0);
    expect(revision).not.toBeUndefined();
  });

  test('TST0829 - Create and restore revision [web,s3,electron,_pro]', async () => {
    const fileName = 'sample.txt';
    await openFile(fileName);
    await expectFileSizeGt(2);
    const fLocator = await frameLocator('iframe[referrerpolicy="no-referrer"]');
    const initContent = await fLocator.locator('body').innerText();

    const revisionContent = 'file changed';
    await createRevision(revisionContent);

    // const revision1 = await getRevision(0);
    // console.log('>>rev1>>> ' + JSON.stringify(revision1))
    // Poll for revision to appear (S3 may be slow to persist)
    let revision2;
    await expect
      .poll(async () => {
        revision2 = await getRevision(1);
        return revision2;
      }, { timeout: 15000 })
      .not.toBeUndefined();
    await clickOn(
      '[data-tid="' + revision2.id + '"] [data-tid="restoreRevisionTID"]',
    );
    await expectFileContain(initContent, 15000);
  });

  test('TST0830 - Create, open and delete revision [web,s3,electron,_pro]', async () => {
    //create revision
    const fileName = 'sample.txt';
    await openFile(fileName);
    await expectFileSizeGt(2);
    const revisionContent = 'file revision';
    await createRevision(revisionContent);

    const revision = await getRevision(1);
    expect(revision).not.toBeUndefined();

    // open revision preview, while the file has unsaved changes
    await clickOn('[data-tid=fileContainerEditFile]');
    await writeTextInIframeInput('not_saved_yet');
    await clickOn(
      '[data-tid="' + revision.id + '"] [data-tid="viewRevisionTID"]',
    );
    const preview =
      '[data-tid="filePreviewTID"] iframe[referrerpolicy="no-referrer"]';
    // the editor renders only the visible lines, the marker is in the first one
    await expectFileContain('etete&5435', 15000, preview);
    // the revision is shown, not the current file
    expect(await global.client.getAttribute(preview, 'src')).toContain(
      encodeURIComponent(revision.file),
    );
    await clickOn('[data-tid="closeFilePreviewTID"]');
    await expectFileContain('not_saved_yet', 5000);
    await expectElementExist('[data-tid=fileContainerSaveFile]', true, 5000);

    //delete revision
    await clickOn(
      '[data-tid="' + revision.id + '"] [data-tid="deleteRevisionTID"]',
    );
    await expectElementExist(
      '[data-tid="' + revision.id + '"] [data-tid="deleteRevisionTID"]',
      false,
      2000,
    );
    // closing the app would wait for the unsaved changes
    await clickOn('[data-tid=cancelEditingTID]');
  });

  test('TST0831 - Create 2 revisions and delete all revision [web,s3,electron,_pro]', async () => {
    const fileName = 'sample.md';
    await openFile(fileName);
    await createRevision(
      'file revision 1',
      '.milkdown div[contenteditable=true]',
    );
    await createRevision(
      'file revision 2',
      '.milkdown div[contenteditable=true]',
    );

    await clickOn('[data-tid="deleteRevisionsTID"]');

    await expectElementExist(
      'table[data-tid=tableRevisionsTID] tbody tr',
      false,
      8000,
    );
  });

  test('TST0833 - Changes that S3 refuses to save stay in the editor [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Only the requests to S3 can be refused');
    const fileName = 'sample.txt';
    const stored = await getS3File(fileName);
    await openFile(fileName);
    await clickOn('[data-tid=fileContainerEditFile]');
    await writeTextInIframeInput('text to keep');
    const allowSaving = await refuseSavingToS3(fileName);
    try {
      await clickOn('[data-tid=fileContainerSaveFile]');
      expect(await isErrorShown(fileName)).toBe(true);
      expect(await getS3File(fileName)).toBe(stored);
      // nobody else modified the file
      await expect(
        global.client.locator('[data-tid=closeResolveConflictTID]'),
      ).toBeHidden();
      // not shown as saved, the text can be saved later
      await expectElementExist('[data-tid=fileContainerSaveFile]', true, 5000);
    } finally {
      await allowSaving();
    }
    await clickOn('[data-tid=fileContainerSaveFile]');
    await expect
      .poll(() => getS3File(fileName), { timeout: 15000 })
      .toContain('text to keep');
    await expectElementExist('[data-tid=fileContainerSaveFile]', false, 8000);
  });

  test('TST0834 - A file modified externally is replaced only on request [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    const fileName = 'sample.txt';
    const readStored = () =>
      isS3
        ? getS3File(fileName)
        : fse.readFile(pathLib.join(testDataDir, fileName), 'utf8');
    await openFile(fileName);
    await clickOn('[data-tid=fileContainerEditFile]');
    await writeTextInIframeInput('my text');
    // S3 stores the time of the last change in seconds
    await global.client.waitForTimeout(1100);
    await createFile({ isS3, testDataDir }, fileName, 'external text', '');
    await clickOn('[data-tid=fileContainerSaveFile]');
    await global.client
      .locator('[data-tid=overrideTID]')
      .waitFor({ state: 'visible', timeout: 8000 });
    expect(await readStored()).toBe('external text');

    await clickOn('[data-tid=overrideTID]');
    await expect.poll(readStored, { timeout: 15000 }).toContain('my text');
    await expect(
      global.client.locator('[data-tid=overrideTID]'),
    ).toBeHidden();
    // saved, so there is nothing to warn about when the app is closed
    await expectElementExist('[data-tid=fileContainerSaveFile]', false, 8000);
  });

  const preview =
    '[data-tid="filePreviewTID"] iframe[referrerpolicy="no-referrer"]';
  const mainViewer =
    'iframe[referrerpolicy="no-referrer"]:not([data-preview])';
  const viewNewestRevision = () =>
    clickOn('[data-tid=viewRevisionTID] >> nth=0');
  // the keys have to reach the dialog, not the viewer inside of it
  const focusPreviewDialog = async () => {
    await expectElementExist(preview, true, 15000);
    await global.client.waitForTimeout(1000);
    await clickOn('[data-tid=filePreviewTID] p >> nth=0');
  };

  test('TST0835 - Keys pressed in the preview do not reach the main window [web,s3,electron,_pro]', async ({
    isS3,
    testDataDir,
  }) => {
    const fileName = 'sample.txt';
    const readStored = () =>
      isS3
        ? getS3File(fileName)
        : fse.readFile(pathLib.join(testDataDir, fileName), 'utf8');
    await openFile(fileName);
    await createRevision('file_revision');
    await clickOn('[data-tid=fileContainerEditFile]');
    await writeTextInIframeInput('not_saved_yet');

    await viewNewestRevision();
    await focusPreviewDialog();
    await global.client.keyboard.press('ControlOrMeta+s');
    await global.client.waitForTimeout(1500);
    expect.soft(await readStored()).toContain('file_revision');
    await global.client.keyboard.press('Escape');
    await expectElementExist(preview, false, 5000);
    await expectFileContain('not_saved_yet', 5000);
    await clickOn('[data-tid=cancelEditingTID]');

    await viewNewestRevision();
    await focusPreviewDialog();
    const openedSrc = await global.client.getAttribute(mainViewer, 'src');
    await global.client.keyboard.press('ArrowDown');
    await global.client.waitForTimeout(1500);
    expect
      .soft(await global.client.getAttribute(mainViewer, 'src'))
      .toBe(openedSrc);
    // the buttons are still usable with the keyboard
    await global.client.keyboard.press('Shift+Tab');
    await global.client.keyboard.press('Enter');
    await expectElementExist(preview, false, 5000);
  });

  test('TST0836 - Preview of a sidecar and a deleted revision, links in the preview [electron,_pro]', async ({
    testDataDir,
  }) => {
    await openFile('sample.txt');
    await createRevision('file_revision');
    const revision = await getRevision(0);
    const backupDir = pathLib.join(
      testDataDir,
      '.ts',
      revision.id.replace(/-0$/, ''),
    );
    const deleted = pathLib.join(backupDir, '1000000000001.txt');
    await fse.writeFile(deleted, 'deleted_revision');
    await fse.writeJson(pathLib.join(backupDir, '1000000000002.meta'), {
      description: 'old_description',
    });
    // closing and opening the tab loads the revisions again
    await clickOn('[data-tid=revisionsTabTID]');
    await clickOn('[data-tid=revisionsTabTID]');
    const openedSrc = await global.client.getAttribute(mainViewer, 'src');
    const row = (name) =>
      `tr:has(th:text-is("${name}")) [data-tid=viewRevisionTID]`;
    await expectElementExist(row('1000000000001.txt'));

    await fse.remove(deleted);
    await clickOn(row('1000000000001.txt'));
    await expectElementExist('[data-tid=filePreviewFailedTID]', true, 8000);
    await clickOn('[data-tid=closeFilePreviewTID]');

    await viewNewestRevision();
    await expectFileContain('file_revision', 15000, preview);
    const frame = await (await global.client.$(preview)).contentFrame();
    await frame.evaluate(() => {
      const eventID = new URLSearchParams(location.search).get('eventID');
      window.parent.postMessage(
        JSON.stringify({
          command: 'openLinkExternally',
          link: 'sample.md',
          eventID,
        }),
        '*',
      );
    });
    await global.client.waitForTimeout(1500);
    expect(await global.client.getAttribute(mainViewer, 'src')).toBe(openedSrc);
    await clickOn('[data-tid=closeFilePreviewTID]');

    await clickOn('[data-tid=revisionsTypeTID]');
    await clickOn('li[data-value=meta]');
    await clickOn(row('1000000000002.meta'));
    await expectFileContain('old_description', 15000, preview);
    expect(await global.client.getAttribute(preview, 'src')).toContain(
      'json-editor',
    );
    await clickOn('[data-tid=closeFilePreviewTID]');
    expect(await global.client.getAttribute(mainViewer, 'src')).toBe(openedSrc);
  });
});
