/*
 * E2E coverage for the Extensions tab in the settings.
 */
import proExtensions from '../../src/renderer/content/proExtensions.json';
import { expect, test } from './fixtures';
import { clickOn } from './general.helpers';
import { startTestingApp, stopApp } from './hook';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';

test.beforeAll(async ({ isWeb, isS3, webServerPort }, testInfo) => {
  const params = { isWeb, isS3, webServerPort, testInfo };
  if (isS3) {
    await startTestingApp(params);
  } else {
    await startTestingApp(params, 'extconfig.js');
  }
});

test.afterAll(async () => {
  await stopApp();
});

test.afterEach(async () => {
  await clearDataStorage();
});

test.beforeEach(async () => {
  await closeWelcomePlaywright();
  await clickOn('[data-tid=settings]');
  await clickOn('[data-tid=extensionsSettingsDialog]');
});

const tid = (id) => global.client.locator(`[data-tid="${id}"]`);

test.describe('Extensions settings', () => {
  test('TST9951 - An extension expands to its description and file types [web,s3,electron]', async () => {
    const row = tid('extensionRow_archive-viewer');
    const toggle = tid('expandExtension_archive-viewer');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(row.getByText('zip', { exact: true })).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(row.getByText('zip', { exact: true })).toBeVisible();

    await toggle.click();
    await expect(row.getByText('zip', { exact: true })).toHaveCount(0);

    // supports md files, but is not the default for them
    await tid('expandExtension_text-editor').click();
    await expect(
      tid('extensionRow_text-editor').getByText('mdx', { exact: true }),
    ).toBeVisible();
    await clickOn('[data-tid=closeSettingsDialog]');
  });

  test('TST9952 - Pro extensions are marked and lead to their slide without Pro [electron,_lite]', async () => {
    for (const { extensionId } of proExtensions) {
      const folder = extensionId.split('/')[2];
      await expect(tid('extensionRow_' + folder)).toContainText('PRO');
      await expect(tid('extensionTeaser_' + folder)).toHaveCount(1);
    }
    await tid('expandExtension_font-viewer').click();
    await expect(
      tid('extensionRow_font-viewer').getByText('ttf', { exact: true }),
    ).toBeVisible();

    await tid('extensionTeaser_font-viewer').click();
    await expect(
      global.client.getByText('More File Types with TagSpaces Pro'),
    ).toBeVisible();
    await global.client.keyboard.press('Escape');
    await clickOn('[data-tid=closeSettingsDialog]');
  });

  test('TST9953 - Pro extensions are marked and have no teaser with Pro [web,s3,electron,_pro]', async () => {
    await expect(tid('extensionRow_font-viewer')).toContainText('PRO');
    await expect(tid('extensionRow_archive-viewer')).not.toContainText('PRO');
    await expect(
      global.client.locator('[data-tid^="extensionTeaser_"]'),
    ).toHaveCount(0);
    await clickOn('[data-tid=closeSettingsDialog]');
  });

  test('TST9954 - A third-party extension cannot pass as a Pro extension [electron]', async () => {
    await global.app.evaluate(({ BrowserWindow }) => {
      const extension = {
        extensionId: '@tagspacespro/extensions/foo',
        extensionName: 'Foo Viewer',
        extensionTypes: ['viewer'],
        extensionExternal: true,
        extensionEnabled: false,
        version: '0.1.0',
        description: 'Opens foo files',
        fileTypes: ['foo'],
      };
      BrowserWindow.getAllWindows().forEach((win) =>
        win.webContents.send('set_extensions', {
          extensions: [extension],
          supportedFileTypes: [],
        }),
      );
    });
    const row = tid('extensionRow_foo');
    await expect(row).toContainText('Foo Viewer');
    await expect(row).not.toContainText('PRO');

    // the switch does not collapse the row
    await tid('expandExtension_foo').click();
    const enabled = row.locator('[data-tid=enableExtensionTID] input');
    await expect(enabled).not.toBeChecked();
    await enabled.click();
    await expect(enabled).toBeChecked();
    await expect(row.getByText('Opens foo files')).toBeVisible();
    await clickOn('[data-tid=closeSettingsDialog]');
  });
});
