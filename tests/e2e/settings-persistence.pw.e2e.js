/*
 * Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved.
 */
import { expect, test } from './fixtures';
import { expectElementExist } from './general.helpers';
import { startTestingApp, stopApp } from './hook';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';

const PERSIST_KEY = 'persist:root';

function readSettings() {
  return global.client.evaluate(
    (key) => JSON.parse(JSON.parse(localStorage.getItem(key)).settings),
    PERSIST_KEY,
  );
}

async function openSecondWindow(isWeb, webServerPort) {
  if (isWeb) {
    const page = await global.context.newPage();
    await page.goto(`http://localhost:${webServerPort}`);
    return page;
  }
  const [page] = await Promise.all([
    global.app.waitForEvent('window'),
    global.client.evaluate(() =>
      window.electronIO.ipcRenderer.sendMessage('create-new-window'),
    ),
  ]);
  return page;
}

async function openSettings(page) {
  await page.locator('[data-tid=settings]').click();
  await getSwitch(page, 'settingsSetShowUnixHiddenEntries').waitFor({
    state: 'attached',
  });
}

function getSwitch(page, tid) {
  return page.locator(`[data-tid=${tid}] input, input[data-tid=${tid}]`);
}

test.beforeEach(async ({ isWeb, isS3, webServerPort }, testInfo) => {
  // Needed also for S3: without an extconfig the second window belongs to a
  // returning user and the mobile apps teaser opens there above the settings
  await startTestingApp(
    { isWeb, isS3, webServerPort, testInfo },
    'extconfig-without-locations.js',
  );
  await closeWelcomePlaywright();
});

test.afterEach(async ({ isWeb }) => {
  await clearDataStorage();
  await stopApp(isWeb);
});

test.describe('TST96 - Saving the settings:', () => {
  test('TST9601 - Settings are shared by the open windows and none reverts the changes of another [web,s3,electron]', async ({
    isWeb,
    webServerPort,
  }) => {
    const second = await openSecondWindow(isWeb, webServerPort);
    await openSettings(global.client);
    await openSettings(second);
    const hiddenEntries = 'settingsSetShowUnixHiddenEntries';
    const symbolicLinks = 'settingsSetShowSymbolicLinks';
    await expect(getSwitch(second, hiddenEntries)).not.toBeChecked();
    await expect(getSwitch(global.client, symbolicLinks)).toBeChecked();

    await getSwitch(global.client, hiddenEntries).click();
    await expect(getSwitch(second, hiddenEntries)).toBeChecked();

    await getSwitch(second, symbolicLinks).click();
    await expect(getSwitch(global.client, symbolicLinks)).not.toBeChecked();
    await expect(getSwitch(second, hiddenEntries)).toBeChecked();
    await expect
      .poll(readSettings)
      .toMatchObject({ showUnixHiddenEntries: true, showSymbolicLinks: false });

    await second.close();
    await global.client.reload();
    await closeWelcomePlaywright();
    await openSettings(global.client);
    await expect(getSwitch(global.client, hiddenEntries)).toBeChecked();
    await expect(getSwitch(global.client, symbolicLinks)).not.toBeChecked();
  });

  test('TST9602 - Unreadable settings are backed up and the user is notified [web,s3,electron]', async () => {
    const broken = '{"settings":"{\\"currentTheme\\":\\"da';
    await global.client.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [PERSIST_KEY, broken],
    );
    await global.client.reload();
    await expectElementExist('[data-tid=settingsUnreadableTID]', true, 10000);
    await expect(
      global.client.locator('[data-tid=settingsUnreadableTID]'),
    ).toContainText('could not be read');
    expect(
      await global.client.evaluate(() =>
        localStorage.getItem('persist:root:corrupt'),
      ),
    ).toBe(broken);
    await expect
      .poll(async () => (await readSettings()).currentTheme)
      .toBe('light');
  });
});
