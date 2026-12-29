/*
 * Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved.
 */
import fse from 'fs-extra';
import pathLib from 'path';
import { test, expect } from './fixtures';
import AppConfig from '../../src/renderer/AppConfig';
import {
  defaultLocationName,
  createPwLocation,
  createS3Location,
} from './location.helpers';
import {
  createNewDirectory,
  newHTMLFile,
  newMDFile,
  closeOpenedFile,
  deleteDirectory,
  clickOn,
  expectElementExist,
  selectorFile,
  createTxtFile,
  expectMetaFilesExist,
  expectThumbnailsGenerated,
  getGridFileSelector,
  isDisplayed,
  openFolder,
  frameLocator,
  dnd,
  setSettings,
  openFile,
  createFile,
  addDescription,
  createLocation,
  expectFileContain,
  expectMetaFileContain,
  openFolderProp,
} from './general.helpers';
import { startTestingApp, stopApp } from './hook';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';
import { openContextEntryMenu } from './test-utils';
import { dataTidFormat } from '../../src/renderer/services/test';
import { formatDateTime4Tag } from '@tagspaces/tagspaces-common/misc';

export const firstFile = '/span';
export const perspectiveGridTable = '//*[@data-tid="perspectiveGridFileTable"]';
/*const subFolderName = '/test-perspective-grid';
const subFolderContentExtractionPath =
  defaultLocationPath + '/content-extraction';
const subFolderThumbnailsPath = defaultLocationPath + '/thumbnails';*/
const testFolder = 'testFolder';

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
    await closeWelcomePlaywright();
    await createS3Location('', defaultLocationName, true);
  } else {
    await createPwLocation(testDataDir, defaultLocationName, true);
  }
  await clickOn('[data-tid=location_' + defaultLocationName + ']');
  await expectElementExist(getGridFileSelector('empty_folder'), true, 15000);
  // If its have opened file
  // await closeFileProperties();
});

test.describe('TST51 - Perspective Grid', () => {
  test('TST0501 - Create HTML file [web,s3,electron]', async () => {
    // await global.client.waitForLoadState('networkidle');
    await createNewDirectory();
    await expectElementExist(
      '[data-tid=fsEntryName_' + testFolder + ']',
      true,
      4000,
    );
    await openFolder(testFolder);
    // create new file
    await newHTMLFile();
    await closeOpenedFile();
    // await reloadDirectory();
    await expectElementExist(selectorFile, true);

    // delete directory
    await deleteDirectory(testFolder);

    await expectElementExist(
      '[data-tid=fsEntryName_' + testFolder + ']',
      false,
      2000,
    );
    // await takeScreenshot('TST0501 after deleteDirectory');
  });

  test('TST0502 - Create MD file [web,s3,electron]', async () => {
    await createNewDirectory();
    await expectElementExist(
      '[data-tid=fsEntryName_' + testFolder + ']',
      true,
      2000,
    );
    await global.client.dblclick('[data-tid=fsEntryName_' + testFolder + ']');

    // create new file
    await newMDFile();
    await closeOpenedFile();
    // await reloadDirectory();
    await expectElementExist(selectorFile, true);

    // await deleteFirstFile();
    await deleteDirectory(testFolder);
    await expectElementExist(
      '[data-tid=fsEntryName_' + testFolder + ']',
      false,
      2000,
    );
    // await takeScreenshot('TST0502 after deleteDirectory');
  });

  test('TST0503 - Create TEXT file [web,s3,electron]', async () => {
    await createNewDirectory();
    await expectElementExist(
      '[data-tid=fsEntryName_' + testFolder + ']',
      true,
      2000,
    );
    await global.client.dblclick('[data-tid=fsEntryName_' + testFolder + ']');

    // create new file
    await createTxtFile();
    await closeOpenedFile();
    // await reloadDirectory();
    await expectElementExist(selectorFile, true);

    // await deleteFirstFile();
    await deleteDirectory(testFolder);
    await expectElementExist(
      '[data-tid=fsEntryName_' + testFolder + ']',
      false,
      2000,
    );
    // await takeScreenshot('TST0503 after deleteDirectory');
  });

  test('TST0510 - Generate thumbnail from Images [electron,s3]', async ({
    testDataDir,
  }) => {
    const filtered = ['ico', 'tiff', 'tif', 'svg'];
    /*if (global.isMinio || global.isS3) {
      filtered.push('svg');
    }*/
    const metaFiles = AppConfig.ThumbGenSupportedFileTypes.image
      .filter((ext) => !filtered.includes(ext)) // ico file thumbnail generation not work TODO in not PRO version tiff tif is not generated in tests environment only
      .map((imgExt) => 'sample.' + imgExt + '.jpg');

    await expectThumbnailsGenerated(testDataDir, metaFiles);
    await expectMetaFilesExist(metaFiles);
  });

  test('TST0510a - Generate thumbnail from JPG w. rotation from EXIF [s3,electron]', async ({
    isWin,
    isWeb,
  }) => {
    if (!isWin && !isWeb) {
      //todo not work on web (EXIF parsing fails with S3 presigned URLs)
      const fileName = 'sample_exif[iptc].jpg';
      await clickOn(getGridFileSelector(fileName));

      await expectElementExist(
        '[data-tid=OpenedTID' + dataTidFormat(fileName) + ']',
        true,
        5000,
      );
      const iframeElement = await global.client.waitForSelector('iframe');
      const frame = await iframeElement.contentFrame();

      await isDisplayed('#imageContent', true, 15000, frame);

      // Wait for image to fully load (S3 can be slow)
      await global.client.waitForTimeout(2000);

      const fLocator = await frameLocator();
      const fabMenu = await fLocator.locator('#extFabMenu');
      //await fabMenu.scrollIntoViewIfNeeded();
      /*const box = await fabMenu.boundingBox();
      console.log(box);
      const height = await global.client.evaluate(
        () => document.body.scrollHeight,
      );
      console.log(`Page height: ${height}`);*/
      await fabMenu.click({ force: true });
      const exifButton = await fLocator.locator('#exifButton');
      await exifButton.click({ force: true });
      /*
        await frame.click('#extFabMenu');
        await frame.click('#exifButton');
        */

      let latExists = await isDisplayed(
        '#exifTableBody tr:has(th:has-text("GPSLatitude")) td',
        true,
        15000,
        frame,
      );
      expect(latExists).toBeTruthy();
      //check iptc
      let iptcExists = await isDisplayed(
        '#exifTableBody tr:has(th:has-text("bylineTitle")) td',
        true,
        10000,
        frame,
      );
      expect(iptcExists).toBeTruthy();
    }
  });

  test('TST0511 - Generate thumbnail from Videos [electron,s3]', async ({
    isWin,
    testDataDir,
  }) => {
    if (isWin) {
      // todo in github thumbnails not generated for videos on MacOS
      //todo thumbnails not generated for ogv
      // the test data has no sample for some of the formats
      const metaFiles = AppConfig.ThumbGenSupportedFileTypes.video
        .filter((ext) => ext !== 'ogv')
        .map((ext) => 'sample.' + ext)
        .filter((name) => fse.existsSync(pathLib.join(testDataDir, name)))
        .map((name) => name + '.jpg');
      expect(metaFiles.length).toBeGreaterThan(0);
      await expectThumbnailsGenerated(testDataDir, metaFiles);
      await expectMetaFilesExist(metaFiles);
    }
  });

  test('TST0516 - Generate thumbnail from PDF [electron,s3]', async ({
    testDataDir,
  }) => {
    const metaFiles = ['sample.pdf.jpg'];
    await expectThumbnailsGenerated(testDataDir, metaFiles);
    await expectMetaFilesExist(metaFiles);
  });
  /**
   * Thumbnails for ODT/ODS/EPUB are not generated on S3 locations
   */
  test('TST0517 - Generate thumbnail from ODT [electron,_pro]', async ({
    testDataDir,
  }) => {
    const metaFiles = [
      'sample.odt.jpg',
      'sample.ods.jpg',
      'sample.epub.jpg',
    ];
    await expectThumbnailsGenerated(testDataDir, metaFiles);
    await expectMetaFilesExist(metaFiles);
  });
  /**
   * Thumbnails for TIFF are not generated on S3 locations
   */
  test('TST0519 - Generate thumbnail from TIFF [electron,_pro]', async ({
    testDataDir,
  }) => {
    const metaFiles = ['sample.tiff.jpg'];
    await expectThumbnailsGenerated(testDataDir, metaFiles);
    await expectMetaFilesExist(metaFiles);
  });

  test.skip('TST0520 - Generate thumbnail from PSD [electron,s3,_pro]', async ({
    testDataDir,
  }) => {
    // TODO fix
    const metaFiles = ['sample.psd.jpg'];
    await expectThumbnailsGenerated(testDataDir, metaFiles);
    await expectMetaFilesExist(metaFiles);
  });

  test('TST0522 - Generate thumbnail from URL [electron,s3,_pro]', async ({
    testDataDir,
  }) => {
    const metaFiles = ['sample.url.jpg'];
    await expectThumbnailsGenerated(testDataDir, metaFiles);
    await expectMetaFilesExist(metaFiles);
  });

  test('TST0523 - Generate thumbnail from HTML [electron,s3,_pro]', async ({
    testDataDir,
  }) => {
    const metaFiles = ['sample.html.jpg'];
    await expectThumbnailsGenerated(testDataDir, metaFiles);
    await expectMetaFilesExist(metaFiles);
  });

  test('TST0524 - Generate thumbnail from TXT,MD [electron,s3,_pro]', async ({
    testDataDir,
  }) => {
    // MD thumbs generation is stopped
    const metaFiles = ['sample.txt.jpg'];
    await expectThumbnailsGenerated(testDataDir, metaFiles);
    await expectMetaFilesExist(metaFiles);
  });

  test('TST0529 - Import EXIF information as Tags [web,s3,electron,_pro]', async () => {
    // The default location root (open directory) holds sample_exif[iptc].jpg.
    // EXIF extraction now runs from the unified "Extract tags" dialog opened
    // from the current-directory menu, over the current directory's JPEGs.
    await clickOn('[data-tid=folderContainerOpenDirMenu]');
    await clickOn('[data-tid=extractTags]');
    await global.client.check('input[value=exifGeo]');
    await clickOn('[data-tid=confirmImportExif]');

    await expectElementExist(
      '[data-tid="tagContainer_8FWH4HVG+3V"]',
      true,
      10000,
    );
  });

  test('TST0530 - Adding sidecar geo or custom date tag with dnd [web,s3,electron,_pro]', async () => {
    const tagName = 'custom-date';
    const sourceTagGroup = 'Smart Tags';

    await setSettings('[data-tid=settingsSetPersistTagsInSidecarFile]', true);
    await clickOn('[data-tid=tagLibrary]');
    await expectElementExist(
      '[data-tid=tagContainer_' + tagName + ']',
      true,
      3000,
      '[data-tid=tagGroupContainer_' + dataTidFormat(sourceTagGroup) + ']',
    );
    await dnd(
      '[data-tid=tagContainer_' + tagName + ']',
      getGridFileSelector('sample.txt'),
    );
    //await clickOn('[data-tid=showTimeTID]');
    await clickOn('[data-tid=confirmEditTagEntryDialog]');

    await expectElementExist(
      '[data-tid=tagContainer_' + formatDateTime4Tag(new Date(), false) + ']',
      true,
      8000,
      '[data-tid=perspectiveGridFileTable]',
    );
  });
});
