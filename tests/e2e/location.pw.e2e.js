/* Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved. */
import pathLib from 'path';
import fse from 'fs-extra';
import AppConfig from '../../src/renderer/AppConfig';
import { expect, test } from './fixtures';
import {
  addDescription,
  checkSettings,
  clickOn,
  createFile,
  createLocation,
  createNewDirectory,
  dropUntilVisible,
  expectElementExist,
  expectMetaFileContain,
  getGridFileSelector,
  openFile,
  openFolder,
  openFolderProp,
  setInputValue
} from './general.helpers';
import { copyExtConfig, startTestingApp, stopApp } from './hook';
import {
  closeLocation,
  createPwLocation,
  createS3Location,
  getPwLocationTid,
  openLocationMenu,
  startupLocation
} from './location.helpers';
import { getS3File } from '../s3rver/S3DataRefresh';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';

export const perspectiveGridTable = '//*[@data-tid="perspectiveGridFileTable"]';
export const newLocationName = 'Location_Name_Changed';

let testLocationName;

test.beforeAll(async ({ isWeb, isS3, webServerPort }, testInfo) => {
  await startTestingApp(
    { isWeb, isS3, webServerPort, testInfo },
    'extconfig-without-locations.js',
  );
  //await clearDataStorage();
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
  testLocationName = '' + new Date().getTime();

  if (isS3) {
    await createS3Location('', testLocationName, true);
  } else {
    await createPwLocation(testDataDir, testLocationName, true);
  }

  await clickOn('[data-tid=location_' + testLocationName + ']');
  await expectElementExist(getGridFileSelector('empty_folder'), true, 15000);
  // await delay(500);
  // await closeFileProperties();
});

/** Earlier tests can leave other locations with an opened tree */
function folderTree(locationName) {
  return global.client.locator(
    `//*[@data-tid="location_${locationName}"]/ancestor::div/following-sibling::*[@data-tid="folderTree"]`,
  );
}

function folderTreeItem(locationName, folderName) {
  return folderTree(locationName).locator(
    `[data-tid=folderTreeItem_${folderName}]`,
  );
}

/** Opens a new location with the folders empty and parent/child/grandchild */
async function openFolderTree(testInfo, moreFolders = []) {
  const name = 'tree' + testLocationName;
  const root = testInfo.outputPath('tree');
  await fse.mkdirp(pathLib.join(root, 'empty'));
  await fse.mkdirp(pathLib.join(root, 'parent/child/grandchild'));
  for (const folder of moreFolders) {
    await fse.mkdirp(pathLib.join(root, folder));
  }
  await fse.outputFile(pathLib.join(root, 'file.txt'), 'content');
  await createPwLocation(root, name);
  await clickOn('[data-tid=location_' + name + ']');
  await expect(folderTreeItem(name, 'parent')).toBeVisible({ timeout: 15000 });
  return { name, root };
}

test.describe('TST03 - Testing locations:', () => {
  test('TST0301 - Should create a location [web,s3,electron]', async () => {
    await expectElementExist(
      '[data-tid=location_' + testLocationName + ']',
      true,
      4500,
    );
  });

  test('TST0302 - Should remove a location [web,s3,electron]', async () => {
    await expectElementExist(
      '[data-tid=location_' + testLocationName + ']',
      true,
      4500,
    );
    await openLocationMenu(testLocationName);
    await clickOn('[data-tid=removeLocation]');
    await clickOn('[data-tid=confirmDeleteLocationDialog]');
    //const locationList = await global.client.$('[data-tid=locationList]');
    //await locationList.waitForDisplayed();
    await expectElementExist(
      '[data-tid=location_' + testLocationName + ']',
      false,
    );
    await expectElementExist('[data-tid=WelcomePanelTID]', true);
  });

  test('TST0310 - Closing a location shows no perspective error [web,s3,electron]', async () => {
    const crash = global.client.locator('[data-tid=perspectiveCrashTID]');
    for (let round = 0; round < 2; round += 1) {
      await closeLocation(testLocationName);
      await expectElementExist('[data-tid=WelcomePanelTID]', true);
      // the error came shortly after the location was closed
      await global.client.waitForTimeout(1000);
      await expect(crash).toHaveCount(0);

      await clickOn('[data-tid=location_' + testLocationName + ']');
      await expectElementExist(getGridFileSelector('sample.txt'), true, 15000);
      await expect(crash).toHaveCount(0);
    }
  });

  test('TST0311 - Restarting in a folder which is gone opens its location [web,s3,electron]', async ({
    isWeb,
    isS3,
  }) => {
    const getAddress = () =>
      global.client.evaluate(() => window.location.search);
    const loading = global.client.getByText('Loading...');

    try {
      if (isWeb) {
        // The web version forgets the locations on a reload, unless the
        // extconfig has ExtSaveLocationsInBrowser
        await copyExtConfig(
          { isWeb, isS3 },
          'extconfig-credentials-encryption.js',
        );
        await global.client.reload();
        await closeWelcomePlaywright();
        await createS3Location('', testLocationName, true);
        await clickOn('[data-tid=location_' + testLocationName + ']');
        await expectElementExist(
          getGridFileSelector('empty_folder'),
          true,
          15000,
        );
      }

      await openFolder('empty_folder');
      await expect.poll(getAddress).toContain('tsdpath=empty_folder');
      await clickOn('[data-tid=location_' + testLocationName + ']');
      await expectElementExist(getGridFileSelector('empty_folder'), true, 15000);
      // the location itself was opened last
      await expect.poll(getAddress).not.toContain('tsdpath');

      await global.client.evaluate(() =>
        window.history.pushState(
          null,
          '',
          window.location.search + '&tsdpath=folder_which_is_gone',
        ),
      );
      await global.client.reload();
      await closeWelcomePlaywright();
      await expectElementExist(getGridFileSelector('empty_folder'), true, 15000);
      await expect(loading).toHaveCount(0);
      await expect(
        global.client.getByText(/No file or folder found.*folder_which_is_gone/),
      ).toBeVisible();
      await expect.poll(getAddress).not.toContain('tsdpath');
    } finally {
      if (isWeb) {
        await copyExtConfig({ isWeb, isS3 }, 'extconfig-without-locations.js');
      }
    }
  });

  test('TST0312 - A location missing at the start opens once it is back [electron]', async ({}, testInfo) => {
    const name = 'unplugged' + testLocationName;
    const folder = testInfo.outputPath('unplugged');
    await fse.outputFile(pathLib.join(folder, 'back.txt'), 'back');
    await createPwLocation(folder, name);
    await clickOn('[data-tid=location_' + name + ']');
    await expectElementExist(getGridFileSelector('back.txt'), true, 5000);

    await fse.move(folder, folder + '_away');
    await global.client.reload();
    await closeWelcomePlaywright();
    await expect(
      global.client.getByText(/No file or folder found: .*unplugged/),
    ).toBeVisible();
    await expect(global.client.getByText('Loading...')).toHaveCount(0);

    await fse.move(folder + '_away', folder);
    await clickOn('[data-tid=location_' + name + ']');
    await expectElementExist(getGridFileSelector('back.txt'), true, 5000);
  });

  test('TST0303 - Rename location [web,s3,electron]', async () => {
    await openLocationMenu(testLocationName);
    await clickOn('[data-tid=editLocation]');
    await global.client.dblclick('[data-tid=locationName] input');
    await setInputValue('[data-tid=locationName] input', newLocationName); 
    await clickOn('[data-tid=confirmLocationCreation]');

    await expectElementExist(
      '[data-tid=location_' + newLocationName + ']',
      true,
      5000,
    );
  });

  test('TST0305 - Set as startup location [web,s3,electron]', async () => {
    await openLocationMenu(testLocationName);
    await startupLocation();
    await expectElementExist('[data-tid=startupIndication]', false);
    // await global.client.pause(500);
    await openLocationMenu(testLocationName);
    await startupLocation();
    await expectElementExist('[data-tid=startupIndication]', true, 5000);
    // TODO check if the indicator is setted on the correct location
    // TODO evlt reastart the applcatio and see if the loading of default locations works
  });

  /**
   * You can create two locations with the same name now
   */
  test('TST0306 - should test duplication warning on creating locations with the same name', async () => {
    // TODO test duplication warning on creating locations
  });

  test('TST0307 - Move location Up and Down [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    // locations of earlier tests can still be in the list, so the order is
    // checked with a location which is added right after this one
    const otherLocation = 'other' + testLocationName;
    if (isS3) {
      await createS3Location('empty_folder', otherLocation);
    } else {
      await createPwLocation(testDataDir, otherLocation);
    }
    const lastLocations = async () => [
      await getPwLocationTid(-2),
      await getPwLocationTid(-1),
    ];
    await expect
      .poll(lastLocations)
      .toEqual([testLocationName, otherLocation]);

    await openLocationMenu(testLocationName);
    await clickOn('[data-tid=moveLocationDown]');
    await expect
      .poll(lastLocations)
      .toEqual([otherLocation, testLocationName]);

    await openLocationMenu(testLocationName);
    await clickOn('[data-tid=moveLocationUp]');
    await expect
      .poll(lastLocations)
      .toEqual([testLocationName, otherLocation]);
  });

  test('TST0309 - Moving another location keeps the opened subfolder [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    const otherLocation = 'other' + testLocationName;
    if (isS3) {
      await createS3Location('empty_folder', otherLocation);
    } else {
      await createPwLocation(testDataDir, otherLocation);
    }
    await expectElementExist('[data-tid=location_' + otherLocation + ']');
    await clickOn('[data-tid=location_' + testLocationName + ']');
    await openFolder('empty_folder');

    await openLocationMenu(otherLocation);
    await clickOn('[data-tid=moveLocationUp]');
    await expect.poll(() => getPwLocationTid(-1)).toBe(testLocationName);
    // time for the location to be opened again, if it were
    await global.client.waitForTimeout(1500);

    await expectElementExist('[data-tid=currentDir_empty_folder]', true, 2000);
  });

  test('TST0313 - Opening a folder keeps the rows of the folder tree mounted [web,s3,electron]', async () => {
    const row = folderTreeItem(testLocationName, 'empty_folder');
    await expect(row).toBeVisible({ timeout: 15000 });
    const rowElement = await row.elementHandle();

    await row.click();
    // the tree is rendered again with the opened folder marked
    await expect(row).toHaveAttribute('data-selected', '', { timeout: 15000 });
    await expectElementExist('[data-tid=currentDir_empty_folder]', true, 15000);
    expect(await rowElement.evaluate((el) => el.isConnected)).toBe(true);
  });

  test('TST0314 - Expanding folders in the folder tree [electron]', async ({}, testInfo) => {
    const { name, root } = await openFolderTree(testInfo);
    const parent = folderTreeItem(name, 'parent');
    const child = folderTreeItem(name, 'child');
    const empty = folderTreeItem(name, 'empty');
    const arrow = (item) => item.locator('[data-tid=folderTreeToggle] svg');

    // only the arrow expands, and it does not open the folder
    await arrow(parent).click();
    await expect(child).toBeVisible();
    await expect(parent).not.toHaveAttribute('data-selected', '');
    await expectElementExist(getGridFileSelector('file.txt'), true, 5000);

    // the expanded subfolders are kept if the parent is collapsed
    await arrow(child).click();
    await expect(folderTreeItem(name, 'grandchild')).toBeVisible();
    await arrow(parent).click();
    await expect(child).toHaveCount(0);
    await arrow(parent).click();
    await expect(folderTreeItem(name, 'grandchild')).toBeVisible();

    // without subfolders there is no arrow, until there are some
    await expect(arrow(empty)).toHaveCount(0);
    await expect(arrow(folderTreeItem(name, 'grandchild'))).toHaveCount(0);
    await fse.mkdirp(pathLib.join(root, 'empty', 'added'));
    await empty.click();
    await arrow(empty).click();
    await expect(folderTreeItem(name, 'added')).toBeVisible();
  });

  test('TST0315 - Using the folder tree with the keyboard [electron]', async ({}, testInfo) => {
    const { name } = await openFolderTree(testInfo);
    const { keyboard } = global.client;
    const focused = (folderName) =>
      folderTreeItem(name, folderName).and(
        global.client.locator('[data-focused]'),
      );
    const focusInTree = () =>
      global.client.evaluate(
        () => !!document.activeElement.closest('[data-tid=folderTree]'),
      );

    // after a click the arrow keys are still used for the files
    await folderTreeItem(name, 'empty').click();
    await expect(folderTreeItem(name, 'empty')).toHaveAttribute(
      'data-selected',
      '',
    );
    expect(await focusInTree()).toBe(false);

    await folderTree(name).getByRole('treeitem', { name: 'parent' }).focus();
    await expect(focused('parent')).toBeVisible();
    await keyboard.press('ArrowRight');
    await expect(folderTreeItem(name, 'child')).toBeVisible();
    await keyboard.press('ArrowDown');
    await expect(focused('child')).toBeVisible();
    await keyboard.press('Enter');
    await expectElementExist('[data-tid=currentDir_child]', true, 5000);
    await expect(folderTreeItem(name, 'child')).toHaveAttribute(
      'data-selected',
      '',
    );
    await keyboard.press('ArrowLeft');
    await expect(focused('parent')).toBeVisible();
    await keyboard.press('ArrowLeft');
    await expect(folderTreeItem(name, 'child')).toHaveCount(0);
  });

  test('TST0316 - Moving a file to a subfolder in the folder tree [electron]', async ({}, testInfo) => {
    const { name, root } = await openFolderTree(testInfo);
    await folderTreeItem(name, 'parent')
      .locator('[data-tid=folderTreeToggle]')
      .click();
    const child = folderTreeItem(name, 'child');
    await expect(child).toBeVisible();

    const confirmButton = global.client.locator('[data-tid=confirmMoveFiles]');
    await dropUntilVisible(
      () =>
        global.client
          .locator(getGridFileSelector('file.txt'))
          .dragTo(child, { steps: 10 }),
      confirmButton,
    );
    await confirmButton.click();
    await expect
      .poll(() => fse.pathExists(pathLib.join(root, 'parent/child/file.txt')))
      .toBe(true);
    expect(await fse.pathExists(pathLib.join(root, 'file.txt'))).toBe(false);
    expect(await fse.pathExists(pathLib.join(root, 'parent/file.txt'))).toBe(
      false,
    );
  });

  test('TST0317 - Hidden folders in the folder tree depend on the setting [electron]', async ({}, testInfo) => {
    const { name } = await openFolderTree(testInfo, [
      '.hidden/inside',
      'parent/.hidden-child',
      'empty/.only-hidden',
    ]);
    const emptyArrow = folderTreeItem(name, 'empty').locator(
      '[data-tid=folderTreeToggle] svg',
    );
    const setting = '[data-tid=settingsSetShowUnixHiddenEntries]';
    const hidden = folderTree(name).locator(
      '[data-tid="folderTreeItem_.hidden"]',
    );
    const hiddenChild = folderTree(name).locator(
      '[data-tid="folderTreeItem_.hidden-child"]',
    );
    await folderTreeItem(name, 'parent')
      .locator('[data-tid=folderTreeToggle]')
      .click();
    await expect(folderTreeItem(name, 'child')).toBeVisible();
    await expect(hidden).toHaveCount(0);
    await expect(hiddenChild).toHaveCount(0);
    await expect(emptyArrow).toHaveCount(0);

    // the opened tree is changed at once, and stays expanded
    await checkSettings(setting, true);
    await expect(hidden).toBeVisible();
    await expect(hiddenChild).toBeVisible();
    await expect(emptyArrow).toHaveCount(1);

    await checkSettings(setting, false);
    await expect(emptyArrow).toHaveCount(0);
    await expect(hidden).toHaveCount(0);
    await expect(hiddenChild).toHaveCount(0);
    await expect(folderTreeItem(name, 'child')).toBeVisible();

    // also if the tree is opened with the icon of the location
    const icon = global.client.locator(
      `[data-tid=location_${name}] .MuiListItemIcon-root`,
    );
    await icon.click();
    await expect(folderTree(name)).toHaveCount(0);
    await icon.click();
    await expect(folderTreeItem(name, 'parent')).toBeVisible();
    await expect(hidden).toHaveCount(0);
  });

  test('TST0328 - Creating location index [web,electron,_pro]', async ({
    isS3,
    isWeb,
    testDataDir,
  }) => {
    test.setTimeout(520000);
    const props = { isS3, testDataDir };
    const file1 = 'test_file1[tag1 tag2].md'; // todo sidecar tags + ids
    const file1content = 'test md file 1';
    const file1desc = 'test file 1 desc';
    const file2 = 'test_file2[tag3 tag4].txt';
    const file2content = 'test txt file 2';
    const file2desc = 'test file 2 desc';
    const locationFolderName = 'indexingLocation';

    //await createFile(props, 'tsm.json', '{id=f998c4e9349044288c93f096f5cebca8}', '.ts');
    await createNewDirectory(locationFolderName);

    await createFile(props, file1, file1content, locationFolderName);
    await createFile(props, file2, file2content, locationFolderName);
    await openFolder(locationFolderName);

    const testFolder = await createNewDirectory();
    const folderDesc = 'test folder desc';

    await openFolderProp(testFolder);
    await addDescription(folderDesc);

    //await global.client.waitForTimeout(880000);
    await expectElementExist(
      '[data-tid=gridCellDescription]',
      true,
      10000,
      getGridFileSelector(testFolder),
    );
    await openFile(file1, 'showPropertiesTID');
    await addDescription(file1desc);
    await openFile(file2, 'showPropertiesTID');
    await addDescription(file2desc);
    await createLocation(
      props,
      locationFolderName,
      locationFolderName,
      true,
      true,
      testFolder,
    );
    await openLocationMenu(locationFolderName);
    await clickOn('[data-tid=indexLocation]');
    //await global.client.waitForTimeout(880000);
    // textContent used to live inline in tsi.json; since the split it is
    // persisted to tsft.jsonl (see LocationIndexContextProvider.persistIndex).
    const indexFileContent =
      '[{"name":"testFolder","path":"testFolder","meta":{"description":"test folder desc"},"isFile":false},{"name":"test_file1[tag1 tag2].md","path":"test_file1[tag1 tag2].md","meta":{"description":"test file 1 desc"},"isFile":true,"extension":"md"},{"name":"test_file2[tag3 tag4].txt","path":"test_file2[tag3 tag4].txt","meta":{"description":"test file 2 desc"},"isFile":true,"extension":"txt"}]';
    //await setFileTypeExtension('json');
    const rootFolder = locationFolderName + '/' + AppConfig.metaFolder;
    // await global.client.waitForTimeout(180000);
    await expectMetaFileContain(
      { testDataDir, isS3 },
      'tsi.json',
      rootFolder,
      indexFileContent,
      8000,
    );
  });

  test('TST0329 - Index must persist only relative paths (worker + non-worker) [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    // Covers all three persist paths:
    //   * electron-local    → WS worker (indexer package persistIndex)
    //   * electron-s3       → renderer persistIndex (non-worker, S3 IO)
    //   * web-s3            → renderer persistIndex (non-worker, S3 IO)
    // The invariant we assert: tsi.json on disk must only contain paths
    // relative to the location root. Absolute paths would break search
    // on the next load because enhanceDirectoryIndex double-joins the
    // location path onto entries.
    test.setTimeout(180000);

    const readTsiJson = async () => {
      const rel = AppConfig.metaFolder + '/' + AppConfig.folderIndexFile;
      try {
        if (isS3) {
          return await getS3File(rel);
        }
        return await fse.readFile(
          pathLib.join(testDataDir, rel),
          'utf-8',
        );
      } catch (e) {
        return undefined;
      }
    };

    // An earlier test in the same worker may have left a tsi.json behind
    // (testDataDir fixture is worker-scoped). Snapshot it so we can wait
    // for indexLocation to replace it before reading.
    const before = await readTsiJson();

    await openLocationMenu(testLocationName);
    await clickOn('[data-tid=indexLocation]');

    let after;
    await expect
      .poll(
        async () => {
          after = await readTsiJson();
          return !!after && after !== before;
        },
        { timeout: 120000, intervals: [500, 1000, 2000] },
      )
      .toBeTruthy();

    const entries = JSON.parse(after);
    expect(Array.isArray(entries)).toBe(true);
    expect(entries.length).toBeGreaterThan(0);

    // Absolute-path shapes we must never find in the persisted index:
    //   Unix / S3-on-disk: leading "/"
    //   Windows:           drive letter like "C:\" or "C:/"
    const absPathRegex = /^(?:\/|[a-zA-Z]:[\\/])/;

    const offenders = entries.filter(
      (e) =>
        !e ||
        typeof e.path !== 'string' ||
        absPathRegex.test(e.path) ||
        // Belt-and-suspenders for unusual separator combinations: the
        // filesystem path of the location itself must not leak in.
        // Skipped for S3 — there the backing-store path and the bucket
        // root coincide by design.
        (!isS3 && e.path.includes(testDataDir)),
    );
    if (offenders.length > 0) {
      throw new Error(
        'tsi.json contains entries with absolute or location-prefixed paths: ' +
          JSON.stringify(offenders.slice(0, 5), null, 2) +
          (offenders.length > 5
            ? `\n…and ${offenders.length - 5} more.`
            : ''),
      );
    }

    // Best-effort: the fulltext index (tsft.jsonl) shares the same
    // relative-path contract. Only written when full-text indexing is
    // enabled, so its absence is fine — but if it exists, its `p` keys
    // must pass the same check.
    const ftRel =
      AppConfig.metaFolder + '/' + AppConfig.folderFullTextFile;
    let ftContent;
    try {
      ftContent = isS3
        ? await getS3File(ftRel)
        : await fse.readFile(pathLib.join(testDataDir, ftRel), 'utf-8');
    } catch (e) {
      ftContent = undefined;
    }
    if (ftContent) {
      const ftLines = ftContent.split('\n').filter((l) => l.trim());
      const ftOffenders = [];
      for (const line of ftLines) {
        let parsed;
        try {
          parsed = JSON.parse(line);
        } catch (e) {
          continue;
        }
        if (
          parsed &&
          typeof parsed.p === 'string' &&
          (absPathRegex.test(parsed.p) ||
            (!isS3 && parsed.p.includes(testDataDir)))
        ) {
          ftOffenders.push(parsed.p);
        }
      }
      if (ftOffenders.length > 0) {
        throw new Error(
          'tsft.jsonl contains absolute or location-prefixed keys: ' +
            JSON.stringify(ftOffenders.slice(0, 5)),
        );
      }
    }
  });
});
/*
describe.skip('TST03 - Testing locations - test Context Menu in Tree Directory', () => {
  beforeEach(async () => {
    const locationPath = defaultLocationPath; // to local path
    const locationName = 'test-data';
    await createLocation(locationPath, locationName);
  });

  afterEach(() => {
    // global.shouldClearLocaleStorage = true;
  });
});
*/
