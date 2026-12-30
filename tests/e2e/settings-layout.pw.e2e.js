/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
import { expect, test } from './fixtures';
import { clickOn } from './general.helpers';
import { startTestingApp, stopApp } from './hook';
import { closeWelcomePlaywright } from './welcome.helpers';

test.beforeAll(async ({ isWeb, isS3, webServerPort }, testInfo) => {
  await startTestingApp(
    { isWeb, isS3, webServerPort, testInfo },
    'extconfig-without-locations.js',
  );
  await closeWelcomePlaywright();
});

test.afterAll(async () => {
  await stopApp();
});

test.describe('TST75 - Layout of the settings:', () => {
  test('TST7501 - The end of a tab is not covered by the footer [web,s3,electron]', async () => {
    await clickOn('[data-tid=settings]');
    for (const tab of [
      'templatesDialogTID',
      'extensionsSettingsDialog',
      'perspectivesSettingsDialog',
      'aiSettingsDialogTID',
    ]) {
      await clickOn('[data-tid=' + tab + ']');
      const getSpaces = () =>
        global.client.locator('[data-tid=settingsDialog]').evaluate((area) => {
          const content = area.firstElementChild;
          content.scrollTop = content.scrollHeight;
          const { bottom } = area.getBoundingClientRect();
          const getSpace = (element) =>
            Math.round(bottom - element.getBoundingClientRect().bottom);
          return {
            belowContent: getSpace(content),
            belowLastItem: getSpace(content.lastElementChild),
          };
        });
      // polled, sections are still opening
      await expect
        .poll(async () => (await getSpaces()).belowContent, { message: tab })
        .toBeGreaterThanOrEqual(0);
      await expect
        .poll(async () => (await getSpaces()).belowLastItem, { message: tab })
        .toBeGreaterThanOrEqual(10);
    }
    await clickOn('[data-tid=closeSettingsDialog]');
  });
});
