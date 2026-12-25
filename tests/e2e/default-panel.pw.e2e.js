/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
import { expect, test } from './fixtures';
import { clickOn } from './general.helpers';
import { startTestingApp, stopApp } from './hook';
import { clearDataStorage } from './welcome.helpers';

/**
 * ExtDefaultVerticalPanel in the external configuration sets which panel of
 * the sidebar is opened on startup, or closes the sidebar.
 */
const MENU_BUTTON = '#mobileMenuButton';
const NAVIGATION = '[data-tid=locationManager]';
const LOCATIONS = '[data-tid=locationList]';
const TAG_LIBRARY = '[data-tid=tagLibraryMenu]';
const HELP = '[data-tid=aboutDialog]';

const visible = (selector) => expect(global.client.locator(selector));

test.afterEach(async () => {
  await clearDataStorage();
  await stopApp();
});

test.describe('TST97 - Default panel from the external configuration', () => {
  [
    ['TST9701', 'extconfig-panel-none.js', 'desktop'],
    ['TST9702', 'extconfig-panel-none-mobile.js', 'mobile'],
  ].forEach(([id, extconfig, layout]) => {
    test(`${id} - Sidebar is closed on startup, ${layout} layout [web,s3,electron]`, async ({
      isWeb,
      isS3,
      webServerPort,
    }, testInfo) => {
      await startTestingApp({ isWeb, isS3, webServerPort, testInfo }, extconfig);

      await visible(MENU_BUTTON).toBeVisible({ timeout: 15000 });
      await visible(NAVIGATION).toBeHidden();

      // can still be opened by the user
      await clickOn(MENU_BUTTON);
      await visible(NAVIGATION).toBeVisible();
      await visible(LOCATIONS).toBeVisible();
    });
  });

  test('TST9703 - Tag library is opened on startup [web,s3,electron]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    await startTestingApp(
      { isWeb, isS3, webServerPort, testInfo },
      'extconfig-panel-taglibrary.js',
    );

    await visible(TAG_LIBRARY).toBeVisible({ timeout: 15000 });
    await visible(LOCATIONS).toBeHidden();
  });

  test('TST9704 - Application menu opens the closed sidebar with the panel [electron]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    // what the menu items send to the focused window
    const sendMenuCommand = (command) =>
      global.app.evaluate(
        ({ BrowserWindow }, arg) =>
          BrowserWindow.getAllWindows()[0].webContents.send('panels', arg),
        command,
      );
    await startTestingApp(
      { isWeb, isS3, webServerPort, testInfo },
      'extconfig-panel-none.js',
    );
    await visible(MENU_BUTTON).toBeVisible({ timeout: 15000 });

    for (const [command, panel] of [
      ['open-tag-library-panel', TAG_LIBRARY],
      ['open-help-feedback-panel', HELP],
      ['open-location-manager-panel', LOCATIONS],
    ]) {
      await visible(NAVIGATION).toBeHidden();
      await sendMenuCommand(command);
      await visible(NAVIGATION).toBeVisible();
      await visible(panel).toBeVisible();
      await clickOn(MENU_BUTTON); // closes the sidebar
    }

    // switches the panel if the sidebar is already opened
    await clickOn(MENU_BUTTON);
    await visible(LOCATIONS).toBeVisible();
    await sendMenuCommand('open-tag-library-panel');
    await visible(TAG_LIBRARY).toBeVisible();
    await visible(LOCATIONS).toBeHidden();
  });
});
