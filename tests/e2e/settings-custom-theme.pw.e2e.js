/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
import { expect, test } from './fixtures';
import {
  clickOn,
  expectElementExist,
  frameLocator,
  getGridFileSelector,
  writeTextInIframeInput,
} from './general.helpers';
import { startTestingApp, stopApp } from './hook';
import { createPwLocation, defaultLocationName } from './location.helpers';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';

const LEGACY = {
  primary: '#1dd19f',
  secondary: '#e22e60',
  background: '#ffffff',
};

// The file types tab keeps its own hidden color picker mounted
const CONFIRM_COLOR = '[data-tid=colorPickerConfirm]:visible';

function getCustomLightTheme() {
  return global.client.evaluate(
    () =>
      JSON.parse(JSON.parse(localStorage.getItem('persist:root')).settings)
        .customLightTheme,
  );
}

async function openSettings() {
  await clickOn('[data-tid=settings]');
  await expectElementExist('[data-tid=settingsCurrentRegularThemeTID]');
}

async function choose(tid, value) {
  await clickOn('[data-tid=' + tid + ']');
  await clickOn('li[data-value="' + value + '"]');
}

async function pickColor(tid, hex) {
  await clickOn('[data-tid=' + tid + ']');
  const input = global.client
    .locator('[data-tid=colorPickerDialogContent]:visible input')
    .first();
  await input.fill(hex.replace('#', ''));
  await input.press('Tab');
  await clickOn(CONFIRM_COLOR);
}

test.beforeEach(async ({ isWeb, isS3, webServerPort }, testInfo) => {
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

test.describe('TST97 - Custom theme:', () => {
  test('TST9701 - The colors of the custom theme are saved and applied [web,s3,electron]', async () => {
    await openSettings();
    await expectElementExist('[data-tid=customThemeLightPrimaryTID]', false);
    await choose('settingsCurrentRegularThemeTID', 'custom');
    for (const color of ['Primary', 'Background', 'Secondary']) {
      await expectElementExist(`[data-tid=customThemeLight${color}TID]`);
    }
    // starts with the colors of the theme used before
    await expect.poll(getCustomLightTheme).toEqual(LEGACY);

    await pickColor('customThemeLightPrimaryTID', '#4986e7');
    await expect
      .poll(getCustomLightTheme)
      .toEqual({ ...LEGACY, primary: '#4986e7' });

    await global.client.reload();
    await closeWelcomePlaywright();
    await openSettings();
    await expect(
      global.client.locator('[data-tid=customThemeLightPrimaryTID]'),
    ).toHaveCSS('background-color', 'rgb(73, 134, 231)');
  });

  test('TST9702 - Start from another theme, reset and contrast hint [web,s3,electron]', async () => {
    await openSettings();
    await choose('settingsCurrentRegularThemeTID', 'custom');
    await choose('customThemeLightStartFromTID', 'orange');
    await expect
      .poll(async () => (await getCustomLightTheme()).primary)
      .toBe('#ed7a13');

    // confirming the dialog without choosing a color
    await clickOn('[data-tid=customThemeLightPrimaryTID]');
    await clickOn(CONFIRM_COLOR);
    await expect(global.client.locator(CONFIRM_COLOR)).toHaveCount(0);
    expect((await getCustomLightTheme()).primary).toBe('#ed7a13');

    await clickOn('[data-tid=customThemeLightResetTID]');
    await expect.poll(getCustomLightTheme).toEqual(LEGACY);

    await expectElementExist('[data-tid=customThemeLightContrastTID]', false);
    await pickColor('customThemeLightBackgroundTID', '#000000');
    await expectElementExist('[data-tid=customThemeLightContrastTID]');
  });

  test('TST9703 - Changing the colors keeps the unsaved text of an opened editor [web,electron]', async ({
    testDataDir,
  }) => {
    await createPwLocation(testDataDir, defaultLocationName, true);
    await clickOn('[data-tid=location_' + defaultLocationName + ']');
    await clickOn(getGridFileSelector('sample.md'));
    await clickOn('[data-tid=fileContainerEditFile]');
    const text = 'unsaved_text_of_the_editor';
    await writeTextInIframeInput(
      text,
      '.milkdown div[contenteditable=true]',
    );
    const iframe = global.client.locator('iframe').first();
    const src = await iframe.getAttribute('src');
    const getContainerColor = () =>
      iframe.evaluate(
        (element) => getComputedStyle(element.parentElement).backgroundColor,
      );
    expect(await getContainerColor()).toBe('rgb(255, 255, 255)');

    await openSettings();
    await choose('settingsCurrentRegularThemeTID', 'custom');
    await pickColor('customThemeLightPrimaryTID', '#4986e7');
    await expect
      .poll(async () => (await getCustomLightTheme()).primary)
      .toBe('#4986e7');
    await pickColor('customThemeLightBackgroundTID', '#eeeeee');
    await expect
      .poll(async () => (await getCustomLightTheme()).background)
      .toBe('#eeeeee');
    await clickOn('[data-tid=closeSettingsDialog]');

    expect(await iframe.getAttribute('src')).toBe(src);
    // the area around the editor keeps its color together with the editor
    expect(await getContainerColor()).toBe('rgb(255, 255, 255)');
    const frame = await frameLocator();
    await expect(frame.locator('body')).toContainText(text);
    await clickOn('[data-tid=cancelEditingTID]');
  });

  test('TST9704 - Unsupported theme colors from the extconfig do not break the app [web,electron]', async ({
    testDataDir,
  }) => {
    await global.client.addInitScript(() => {
      window.ExtLightThemeLightColor = 'lightgreen';
    });
    await global.client.reload();
    await closeWelcomePlaywright();
    await createPwLocation(testDataDir, defaultLocationName, true);
    const location = '[data-tid=location_' + defaultLocationName + ']';
    await clickOn(location);
    await clickOn(location);
    await expectElementExist('[data-tid=folderTree]', true, 10000);
  });
});
