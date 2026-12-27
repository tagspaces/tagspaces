/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
import { expect, test } from './fixtures';
import {
  clickOn,
  closeOpenedFile,
  expectElementExist,
  getGridFileSelector,
  openFile,
} from './general.helpers';
import { startTestingApp, stopApp } from './hook';
import {
  closeLocation,
  createPwLocation,
  createS3Location,
} from './location.helpers';
import { AddRemoveTagsToSelectedFiles } from './perspective-grid.helpers';
import { addSearchCommand } from './search.helpers';
import { clearDataStorage } from './welcome.helpers';

// with characters which must not be shown HTML escaped
const locationName = 'Welcome & test';
const tagName = 'welcome-tag';

test.beforeEach(async ({ isWeb, isS3, webServerPort }, testInfo) => {
  await startTestingApp(
    { isWeb, isS3, webServerPort, testInfo },
    'extconfig-without-locations.js',
  );
});

test.afterEach(async ({ isWeb }) => {
  await clearDataStorage(isWeb);
  await stopApp();
});

async function connectLocation(isS3, testDataDir) {
  if (isS3) {
    await createS3Location('', locationName, false);
  } else {
    await createPwLocation(testDataDir, locationName, false);
  }
}

async function returnToWelcomeScreen() {
  // "Show me" may have opened another panel
  await clickOn('[data-tid=locationManager]');
  await closeLocation();
  await expectElementExist('[data-tid=WelcomePanelTID]', true);
}

async function expectDoneSteps(...expected) {
  await expect
    .poll(() =>
      global.client.$$eval('[data-tid^=firstStep_][data-done=true]', (steps) =>
        steps.map((step) => step.getAttribute('data-tid').split('_')[1]),
      ),
    )
    .toEqual(expected);
}

/** The stored steps, also while the welcome screen is not shown */
async function expectStoredSteps(...expected) {
  await expect
    .poll(() =>
      global.client.evaluate(() => {
        const root = JSON.parse(localStorage.getItem('persist:root') || '{}');
        return JSON.parse(root.settings || '{}').firstSteps;
      }),
    )
    .toEqual(expected);
}

async function reloadApp() {
  await global.client.reload();
  await expectElementExist('[data-tid=WelcomePanelTID]', true, 15000);
  // shown to returning users on every start
  await global.client
    .click('[data-tid=closeMobileTeaserTID]', { timeout: 2000 })
    .catch(() => {});
}

test.describe('TST98 - Welcome screen', () => {
  test('TST9801 - First steps complete themselves [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    test.setTimeout(120000);
    // without a location there is nothing to open or to show
    await expectElementExist('[data-tid=welcomeIntroTID]', true, 10000);
    await expectElementExist('[data-tid=welcomeOpenLocationTID]', false);
    await expectDoneSteps();
    await expect(
      global.client.locator('[data-tid=showStep_tag]'),
    ).toBeDisabled();

    // a new location is opened at once
    await connectLocation(isS3, testDataDir);
    await returnToWelcomeScreen();
    await expectDoneSteps('connect', 'open');
    await expect(
      global.client.locator('[data-tid=welcomeOpenLocationTID]'),
    ).toHaveText('Open ' + locationName);
    await expect(
      global.client.locator('[data-tid=firstStep_tag]'),
    ).toContainText('"Add / Remove Tags"');

    // "Show me" opens the location, points at the tags and explains the step
    await clickOn('[data-tid=showStep_tag]');
    // the tag renames the file, the other tests use sample.txt
    const file = getGridFileSelector('sample.csv');
    await expectElementExist(file, true, 15000);
    await expectElementExist('[data-tid=tagLibraryTagGroupList]', true);
    await expectElementExist('[data-tid=firstStepHelpTID]', true);
    // loading the folder must not hide it again
    await global.client.waitForTimeout(2000);
    await expect(
      global.client.locator('[data-tid=firstStepHelpTID]'),
    ).toBeVisible();
    await expectStoredSteps('open');

    await clickOn(file);
    await AddRemoveTagsToSelectedFiles('grid', [tagName]);
    await expectStoredSteps('open', 'tag');

    await addSearchCommand('+' + tagName, true);
    await expectStoredSteps('open', 'tag', 'find');

    // everything is done
    await returnToWelcomeScreen();
    await expectElementExist('[data-tid=firstStepsTID]', false);
  });

  test('TST9802 - Hidden first steps can be shown again from the help [web,s3,electron]', async () => {
    await clickOn('[data-tid=hideFirstStepsTID]');
    await expectElementExist('[data-tid=firstStepsTID]', false);
    await reloadApp();
    await expectElementExist('[data-tid=firstStepsTID]', false);

    await clickOn('[data-tid=welcomeHelpTID]');
    await clickOn('[data-tid=showHowToStartTID]');
    await expectElementExist('[data-tid=firstStepsTID]', true);
  });

  test('TST9803 - Returning users see their recent files, also in a small window [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    await connectLocation(isS3, testDataDir);
    await expectElementExist(getGridFileSelector('sample.txt'), true, 15000);
    await openFile('sample.txt');
    await expectElementExist('[data-tid=OpenedTIDsample_txt]', true, 10000);

    await closeOpenedFile();
    await returnToWelcomeScreen();
    await global.client.setViewportSize({ width: 1024, height: 700 });
    const recent = global.client.locator(
      '[data-tid=welcomeRecentTID] [data-tid^=tsLastOpenedFilesHistory]',
    );
    await expect(recent).toBeInViewport();
    await expectElementExist('[data-tid=welcomeIntroTID]', false);
    await recent.click();
    await expectElementExist('[data-tid=OpenedTIDsample_txt]', true, 15000);
  });
});
