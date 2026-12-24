import { test, expect } from './fixtures';
import {
  createPwLocation,
  defaultLocationName,
  createS3Location,
} from './location.helpers';
import {
  clickOn,
  expectElementExist,
  expectFileContain,
  getGridFileSelector,
  writeTextInIframeInput,
} from './general.helpers';
import { startTestingApp, stopApp, testDataRefresh } from './hook';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';
import { dataTidFormat } from '../../src/renderer/services/test';

test.afterEach(async ({ page }, testInfo) => {
  /*if (testInfo.status !== testInfo.expectedStatus) {
    await takeScreenshot(testInfo);
  }*/
  await clearDataStorage();
  await stopApp();
});

test.beforeEach(
  async ({ isS3, isWeb, webServerPort, testDataDir }, testInfo) => {
    await startTestingApp(
      { isWeb, isS3, webServerPort, testInfo },
      isS3 ? undefined : 'extconfig.js',
    );
    // earlier tests rename sample.txt by adding tags to its name
    await testDataRefresh(isS3, testDataDir);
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
  },
);

test.describe('TST55 - Text viewer/editor', () => {
  test('TST5505 - Save text [web,s3,electron]', async () => {
    // open fileProperties
    const fileName = 'sample.txt';
    const newFileContent = 'etete5435newtextsaved';
    await clickOn(getGridFileSelector(fileName));
    await expectElementExist(
      '[data-tid=OpenedTID' + dataTidFormat(fileName) + ']',
      true,
      8000,
    );
    await clickOn('[data-tid=fileContainerEditFile]');
    await writeTextInIframeInput(newFileContent);
    await clickOn('[data-tid=fileContainerSaveFile]');
    // Wait for S3 write to complete before reloading
    await global.client.waitForTimeout(1500);
    await clickOn('[data-tid=cancelEditingTID]');
    await clickOn('[data-tid=propsActionsMenuTID]');
    await clickOn('[data-tid=reloadPropertiesTID]');
    await expectFileContain(newFileContent, 15000);
  });
});
