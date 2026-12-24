/*
 * Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved.
 */
import {
  AddRemovePropertiesTags,
  getPropertiesFileName,
} from './file.properties.helpers';
import { expect, test } from './fixtures';
import {
  clickOn,
  clickOnIfVisible,
  createFile,
  expectAllFileSelected,
  expectElementExist,
  expectElementSelected,
  expectMetaFilesExist,
  getGridFileSelector,
  openFile,
  selectAllFiles,
  selectRowFiles,
  setSettings
} from './general.helpers';
import {
  removeFile,
  startTestingApp,
  stopApp,
  testDataRefresh,
} from './hook';
import {
  createPwLocation,
  createS3Location,
  defaultLocationName,
} from './location.helpers';
import { AddRemoveTagsToSelectedFiles } from './perspective-grid.helpers';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';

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

test.afterEach(async ({ page }, testInfo) => {
  /*if (testInfo.status !== testInfo.expectedStatus) {
    await takeScreenshot(testInfo);
  }*/
  await clearDataStorage();
});

test.beforeEach(async ({ isS3, testDataDir }) => {
  if (isS3) {
    await createS3Location('', defaultLocationName, true);
  } else {
    await createPwLocation(testDataDir, defaultLocationName, true);
  }
  await clickOn('[data-tid=location_' + defaultLocationName + ']');

  await expectElementExist(getGridFileSelector('empty_folder'), true, 15000);
  // If its have opened file
  // await closeFileProperties();
});

test.describe('TST50 - Perspective Grid', () => {
  test('TST5002 - Open file with click [web,s3,electron]', async () => {
    // await searchEngine('txt'); //testTestFilename);
    const fileName = 'sample.txt';
    await openFile(fileName, 'showPropertiesTID');
    // const firstFileName = await getGridFileName(0);
    // Toggle Properties
    //await clickOn('[data-tid=fileContainerToggleProperties]');
    const propsFileName = await getPropertiesFileName();
    expect(fileName).toBe(propsFileName);
    // await checkFilenameForExist(testTestFilename);
  });

  test('TST5004 - Select-deselect all files [web,s3,electron]', async () => {
    await selectAllFiles();
    await expectAllFileSelected(true);
    await selectAllFiles();
    await expectAllFileSelected(false);
  });

  test('TST5056 - Files selected while the folder reloads stay selected [web,s3,electron]', async ({
    isS3,
  }) => {
    test.skip(!isS3, 'Only the requests to S3 can be delayed');
    // a reload gives the files new ids, only some have a stored one
    const getFileId = () =>
      global.client.getAttribute(
        getGridFileSelector('sample.txt'),
        'data-entry-id',
      );
    let continueListing;
    const canList = new Promise((resolve) => {
      continueListing = resolve;
    });
    const isListing = (url) => url.searchParams.get('list-type') === '2';
    await global.client.route(isListing, async (route) => {
      await canList;
      await route.continue();
    });
    try {
      const listing = global.client.waitForRequest((request) =>
        isListing(new URL(request.url())),
      );
      await clickOn('[data-tid=location_' + defaultLocationName + ']');
      await listing;
      const oldId = await getFileId();
      await selectAllFiles();
      await expectAllFileSelected(true);

      continueListing();
      await expect.poll(getFileId, { timeout: 10000 }).not.toBe(oldId);
      await expectAllFileSelected(true);
    } finally {
      continueListing();
      await global.client.unroute(isListing);
    }
    // nothing may stay selected without being shown
    await selectAllFiles();
    await expectAllFileSelected(false);
    await expect(
      global.client.locator('[data-tid=gridPerspectiveDeleteMultipleFiles]'),
    ).toBeHidden();
  });

  // This scenario includes "Add tags" && "Remove tags" to be fulfilled
  test('TST5005 - Add/Remove tags from selected files [web,s3,electron]', async () => {
    let selectedIds = await selectRowFiles([0, 1, 2]);

    const tags = ['test-tag1', 'test-tag2'];
    await AddRemoveTagsToSelectedFiles('grid', tags);

    for (let i = 0; i < tags.length; i++) {
      await expectElementExist(
        '[data-tid=tagContainer_' + tags[i] + ']',
        true,
        5000,
      );
      // const selectBox = await global.client.$('[data-tid=perspectiveGridFileTable]');
      /* await expectTagsExistBySelector(
        '[data-entry-id="' + selectedIds[i] + '"]',
        tags,
        true
      ); */
    }

    // selectedIds = await selectRowFiles([0, 1, 2]);

    // tags = ['test-tag1', 'test-tag2'];
    await AddRemoveTagsToSelectedFiles('grid', tags, false);

    for (let i = 0; i < tags.length; i++) {
      await expectElementExist(
        '[data-tid=tagContainer_' + tags[i] + ']',
        false,
        5000,
      );
      /*await expectTagsExistBySelector(
        '[data-entry-id="' + selectedIds[i] + '"]',
        tags,
        false
      );*/
    }
  });

  /**
   * todo in [web] its need more time to wait for removed files
   */
  test('TST5007 - Remove all tags from selected files [web,s3,electron]', async () => {
    const selectedIds = await selectRowFiles([0, 1, 2]);
    const tags = ['test-tag1', 'test-tag2', 'test-tag3'];
    await AddRemoveTagsToSelectedFiles('grid', tags, true);

    for (let i = 0; i < tags.length; i++) {
      await expectElementExist(
        '[data-tid=tagContainer_' + tags[i] + ']',
        true,
        5000,
      );
    }
    //await selectFilesByID(selectedIds);

    await clickOn('[data-tid=gridPerspectiveAddRemoveTags]');
    await clickOn('[data-tid=cleanTagsMultipleEntries]');

    for (let i = 0; i < tags.length; i++) {
      await expectElementExist(
        '[data-tid=tagMoreButton_' + tags[i] + ']',
        false,
        5000,
      );
    }
  });

  test('TST5008 - Copy file [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    const fileName = 'sample.svg';
    await openFile(fileName, 'showPropertiesTID');
    // add meta json to file
    await setSettings('[data-tid=settingsSetPersistTagsInSidecarFile]', true);
    await AddRemovePropertiesTags(['test-tag1', 'test-tag2'], {
      add: true,
      remove: false,
    });
    // open Copy/Move File Dialog
    await clickOn('[data-tid=gridPerspectiveCopySelectedFiles]');
    await clickOn('[data-tid=MoveTargetempty_folder]');
    await clickOn('[data-tid=mcfModeCopy]');
    await clickOn('[data-tid=confirmCopyFiles]');
    await clickOnIfVisible('[data-tid=uploadCloseAndClearTID]');

    await global.client.dblclick(getGridFileSelector('empty_folder'));
    await expectElementExist(getGridFileSelector(fileName));

    const arrayMeta = [fileName + '.json'];
    /*global.isWeb || global.isMinio
        ? [fileName + '.json'] // check meta, thumbnails are not created on web or minio
        : [fileName + '.json', fileName + '.jpg'];*/ // check meta and thumbnail

    await expectMetaFilesExist(arrayMeta, true);

    await clickOn('[data-tid=gridPerspectiveOnBackButton]');

    await expectElementExist(getGridFileSelector(fileName), true);
    await expectMetaFilesExist(arrayMeta, true);
    // The file panel would still show the tags of sample.svg in TST5010
    await clickOn('[data-tid=fileContainerCloseOpenedFile]');
    // Reset the source sidecar (and the toggled persist-tags setting via the
    // mode toggle persisting through Redux) before the next test reuses
    // sample.svg with a clean state.
    await testDataRefresh(isS3, testDataDir);
  });

  test.skip('TST5009 - Copy file on different partition [manual]', async () => {});

  test('TST5010 - Move file [web,s3,electron]', async () => {
    const fileName = 'sample.svg';
    //Toggle Properties
    await openFile(fileName, 'showPropertiesTID');
    // add meta json to file
    await setSettings('[data-tid=settingsSetPersistTagsInSidecarFile]', true);
    await AddRemovePropertiesTags(['test-tag1', 'test-tag2'], {
      add: true,
      remove: false,
    });
    // open Copy/Move File Dialog
    await clickOn('[data-tid=gridPerspectiveCopySelectedFiles]');
    await clickOn('[data-tid=MoveTargetempty_folder]');
    // The dialog persists the last-used mode in Redux, so explicitly switch
    // back to Move here — a prior test (TST5008) may have left it on Copy.
    await clickOn('[data-tid=mcfModeMove]');
    await clickOn('[data-tid=confirmMoveFiles]');
    // Wait for S3 move operation to complete
    await global.client.waitForTimeout(1500);

    await global.client.dblclick(getGridFileSelector('empty_folder'));
    await expectElementExist(getGridFileSelector(fileName), true, 8000);

    const arrayMeta = [fileName + '.json'];
    /*global.isWeb || global.isMinio
        ? [fileName + '.json'] // check meta, thumbnails are not created on web or minio
        : [fileName + '.json', fileName + '.jpg'];*/ // check meta and thumbnail

    await expectMetaFilesExist(arrayMeta, true);

    await clickOn('[data-tid=gridPerspectiveOnBackButton]');

    await expectElementExist(getGridFileSelector(fileName), false, 8000);
    await expectMetaFilesExist(arrayMeta, false);
  });

  test.skip('TST5011 - Move file drag&drop in location navigator [manual]', async () => {});

  test.skip('TST5012 - Move file different partition [manual]', async () => {});

  test('TST5013 - Delete files from selection (many files) [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    const selectedIds = await selectRowFiles([0, 1, 2]);

    await clickOn('[data-tid=gridPerspectiveDeleteMultipleFiles]');
    await clickOn('[data-tid=confirmDeleteFileDialog]');

    await clickOn('[data-tid=openDefaultPerspective]');
    for (let i = 0; i < selectedIds.length; i++) {
      await expectElementExist(
        '[data-entry-id="' + selectedIds[i] + '"]',
        false,
        5000,
      );
    }
    // Restore the deleted files (sample.avif/bmp/c by default sort) so later
    // tests in this file (e.g. TST5048) can still find them.
    await testDataRefresh(isS3, testDataDir);
  });

  for (const { id, change, changeSidecar } of [
    {
      id: 'TST5014a',
      change: 'the sidecar file is deleted',
      changeSidecar: (env, name) => removeFile(env, name, '.ts'),
    },
    {
      id: 'TST5014b',
      change: 'the tags are removed from the sidecar file',
      changeSidecar: (env, name) =>
        createFile(env, name, '{"id":"0123456789abcdef"}', '.ts'),
    },
  ]) {
    test(`${id} - Reload hides old tags after ${change} outside the app [web,s3,electron]`, async ({
      isS3,
      testDataDir,
    }) => {
      const fileName = 'sample.txt';
      const tagSelector =
        getGridFileSelector(fileName) + ' [data-tid=tagContainer_reload-tag]';
      await openFile(fileName, 'showPropertiesTID');
      await setSettings('[data-tid=settingsSetPersistTagsInSidecarFile]', true);
      await AddRemovePropertiesTags(['reload-tag'], {
        add: true,
        remove: false,
      });
      await clickOn('[data-tid=fileContainerCloseOpenedFile]');
      await expectElementExist(tagSelector, true, 5000);

      await changeSidecar({ isS3, testDataDir }, fileName + '.json');
      await clickOn('[data-tid=location_' + defaultLocationName + ']');

      await expectElementExist(tagSelector, false, 10000);
      await expectElementExist(getGridFileSelector(fileName), true, 5000);
      // the thumbnails are updated after a reload and must not bring them back
      await global.client.waitForTimeout(1500);
      await expectElementExist(tagSelector, false, 1000);
      await removeFile({ isS3, testDataDir }, fileName + '.json', '.ts');
    });
  }

  test.skip('TST5015 - Tag file drag&drop in perspective [manual]', async () => {});

  test('TST5048 - prev/next button [web,s3,electron]', async () => {
    const fileName = 'sample.avif';
    const nextFileName = 'sample.bmp';
    await clickOn(getGridFileSelector(fileName));
    //await expectElementExist('[data-tid=fileContainerNextFile]', true, 5000);
    await clickOn('[data-tid=fileContainerNextFile]');
    await expectElementSelected(nextFileName, true);
    await clickOn('[data-tid=fileContainerPrevFile]');
    await expectElementSelected(fileName, true);
  });
  
  /* test('TST51** - Show/Hide directories in perspective view', async () => { //TODO
    await global.client.waitForVisible(
      '[data-tid=gridPerspectiveToggleShowDirectories]'
    );
    await global.client.click(
      '[data-tid=gridPerspectiveToggleShowDirectories]'
    );
    // Check if the directories are displayed
  }); */
});
