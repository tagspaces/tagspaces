/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
import { expect, test } from './fixtures';
import {
  clickOn,
  expectElementExist,
  getGridFileSelector,
} from './general.helpers';
import { startTestingApp, stopApp } from './hook';
import {
  closeLocation,
  createPwLocation,
  createS3Location,
} from './location.helpers';
import { clearDataStorage } from './welcome.helpers';

const locationName = 'tour-test';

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

/** Connects a location and closes it again, a new location is opened at once */
async function connectAndReturn(isS3, testDataDir) {
  if (isS3) {
    await createS3Location('', locationName, false);
  } else {
    await createPwLocation(testDataDir, locationName, false);
  }
  await expectElementExist(getGridFileSelector('sample.txt'), true, 15000);
  await closeLocation();
  await expectElementExist('[data-tid=WelcomePanelTID]', true);
}

/** Restarts the app with changed settings */
async function reloadWith(changes) {
  await global.client.evaluate((changed) => {
    const root = JSON.parse(localStorage.getItem('persist:root'));
    const settings = { ...JSON.parse(root.settings), ...changed };
    root.settings = JSON.stringify(settings);
    localStorage.setItem('persist:root', JSON.stringify(root));
  }, changes);
  await global.client.reload();
  await expectElementExist('[data-tid=WelcomePanelTID]', true, 15000);
  // shown to returning users on every start
  await global.client
    .click('[data-tid=closeMobileTeaserTID]', { timeout: 2000 })
    .catch(() => {});
}

const bubble = () => global.client.locator('[data-tid=guidedTourTID]');

async function expectStop(id, progress) {
  await expect(bubble()).toHaveAttribute('data-stop', id);
  await expect(
    global.client.locator('[data-tid=guidedTourProgressTID]'),
  ).toHaveText(progress);
  await expect(bubble()).toBeInViewport({ ratio: 1 });
}

const next = () => clickOn('[data-tid=guidedTourNextTID]');

test.describe('TST99 - Guided tour', () => {
  test('TST9901 - Tour from the welcome screen runs in an open folder [web,s3,electron]', async ({
    isS3,
    testDataDir,
  }) => {
    test.setTimeout(90000);
    await connectAndReturn(isS3, testDataDir);
    await clickOn('[data-tid=welcomeTourTID]');
    await expectElementExist(getGridFileSelector('sample.txt'), true, 15000);
    await expectStop('locations', '1 of 7');
    await expectElementExist('[data-tid=guidedTourBackTID]', false);
    await next();
    await expectStop('new', '2 of 7');
    await next();
    await expectStop('tagLibrary', '3 of 7');
    await expectElementExist('[data-tid=tagLibraryTagGroupList]', true);
    await next();
    await expectStop('quickAccess', '4 of 7');
    await expectElementExist('[data-tid=quickAccessArea]', true);
    await next();
    await expectStop('perspectives', '5 of 7');
    await clickOn('[data-tid=guidedTourBackTID]');
    await expectStop('quickAccess', '4 of 7');
    await clickOn('[data-tid=guidedTourBackTID]');
    await expectStop('tagLibrary', '3 of 7');
    await next();
    await next();
    await next();
    await expectStop('search', '6 of 7');
    await next();
    await expectStop('settings', '7 of 7');
    await next();
    await expect(bubble()).toHaveCount(0);
    // the panel from before the tour
    await expectElementExist('[data-tid=locationList]', true);
  });

  test('TST9902 - Tour from the help without a location, closed with Escape [web,s3,electron]', async () => {
    await clickOn('[data-tid=helpFeedback]');
    await clickOn('[data-tid=helpTourTID]');
    // there is no folder to show in another perspective
    await expectStop('locations', '1 of 6');
    await next();
    await expectStop('new', '2 of 6');
    await global.client.keyboard.press('Escape');
    await expect(bubble()).toHaveCount(0);
    await expectElementExist('[data-tid=helpTourTID]', true);
  });

  test('TST9903 - Tour ends if its element is used [web,s3,electron]', async () => {
    await clickOn('[data-tid=welcomeTourTID]');
    for (let i = 0; i < 4; i += 1) {
      await next();
    }
    await expectStop('search', '5 of 6');
    await clickOn('[data-tid=toggleSearch]');
    await expect(bubble()).toHaveCount(0);
  });

  test('TST9904 - Tour is offered once after the first steps [web,s3,electron]', async ({
    isS3,
    isWeb,
    testDataDir,
  }) => {
    test.setTimeout(90000);
    await expectElementExist('[data-tid=tourOfferTID]', false);
    // web does not keep the locations over a reload
    test.skip(isWeb, 'needs a stored location');
    await connectAndReturn(isS3, testDataDir);
    await expectElementExist('[data-tid=firstStepsTID]', true);
    await expectElementExist('[data-tid=tourOfferTID]', false);
    await reloadWith({ firstSteps: ['open', 'tag', 'find'] });
    await expectElementExist('[data-tid=firstStepsTID]', false);
    await expectElementExist('[data-tid=tourOfferTID]', true);
    await expectElementExist('[data-tid=welcomeTourTID]', false);
    // without what the first steps have shown
    await clickOn('[data-tid=startOfferedTourTID]');
    await expectStop('new', '1 of 5');
    await clickOn('[data-tid=guidedTourCloseTID]');
    await expect(bubble()).toHaveCount(0);
    await closeLocation();
    await reloadWith({ guidedTourSeen: false });
    await clickOn('[data-tid=closeTourOfferTID]');
    await expectElementExist('[data-tid=tourOfferTID]', false);
    await reloadWith({});
    await expectElementExist('[data-tid=tourOfferTID]', false);
    await expectElementExist('[data-tid=welcomeTourTID]', true);
  });

  test('TST9905 - Tour leaves out the sidebar in the mobile layout [electron]', async ({
    isS3,
    testDataDir,
  }) => {
    test.setTimeout(90000);
    await connectAndReturn(isS3, testDataDir);
    await reloadWith({ desktopMode: false });
    await global.client.setViewportSize({ width: 420, height: 800 });
    // the sidebar covers the welcome screen
    await global.client.keyboard.press('Escape');
    await clickOn('[data-tid=welcomeTourTID]');
    await expectStop('perspectives', '1 of 2');
    await next();
    await expectStop('search', '2 of 2');
    await next();
    await expect(bubble()).toHaveCount(0);
  });
});
