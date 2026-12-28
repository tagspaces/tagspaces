/*
 * Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved.
 */
import fse from 'fs-extra';
import os from 'os';
import pathLib from 'path';
import { expect, test } from './fixtures';
import {
  clickOn,
  dnd,
  dropFromOutside,
  dropUntilVisible,
  expectElementExist,
  getGridFileSelector,
} from './general.helpers';
import { startTestingApp, stopApp } from './hook';
import { createPwLocation } from './location.helpers';
import { clearDataStorage } from './welcome.helpers';

let tmpDir;
let writableDir;
let readOnlyDir;
// the locations of a test stay in the sidebar for the next one
let writableName;
let readOnlyName;

test.beforeAll(async ({ isWeb, isS3, webServerPort }, testInfo) => {
  await startTestingApp(
    { isWeb, isS3, webServerPort, testInfo },
    'extconfig-without-locations.js',
  );
});

test.afterAll(async () => {
  await stopApp();
});

test.beforeEach(async () => {
  tmpDir = await fse.mkdtemp(pathLib.join(os.tmpdir(), 'ts-e2e-readonly-'));
  writableDir = pathLib.join(tmpDir, 'writable');
  readOnlyDir = pathLib.join(tmpDir, 'readonly');
  await fse.outputFile(pathLib.join(writableDir, 'rw.txt'), 'writable');
  await fse.outputFile(pathLib.join(readOnlyDir, 'ro.txt'), 'read only');
  writableName = 'rw-' + Date.now();
  readOnlyName = 'ro-' + Date.now();
  await createPwLocation(writableDir, writableName);
  await expectElementExist(locationRow(writableName), true, 10000);
  await createPwLocation(readOnlyDir, readOnlyName, false, false, true);
  await expectElementExist(locationRow(readOnlyName), true, 10000);
});

test.afterEach(async () => {
  await clearDataStorage();
  await fse.remove(tmpDir);
});

const locationRow = (name) =>
  '[data-tid=location_' + name + '] [data-tid=locationTitleElement]';

async function openLocation(name, fileName) {
  await clickOn('[data-tid=location_' + name + ']');
  await expectElementExist(getGridFileSelector(fileName), true, 10000);
}

test.describe('TST12 - Read-only locations', () => {
  test('TST1201 - Drag from a read-only location only copies [electron,_pro]', async () => {
    await openLocation(readOnlyName, 'ro.txt');
    // Move is the default mode, but it would delete the file from its location
    await dropUntilVisible(
      () => dnd(getGridFileSelector('ro.txt'), locationRow(writableName)),
      global.client.locator('[data-tid=confirmCopyFiles]'),
    );
    await expect(
      global.client.locator('[data-tid=mcfModeMove]'),
    ).toBeDisabled();
    await clickOn('[data-tid=confirmCopyFiles]');

    await expect
      .poll(() => fse.pathExists(pathLib.join(writableDir, 'ro.txt')))
      .toBe(true);
    expect(
      await fse.readFile(pathLib.join(readOnlyDir, 'ro.txt'), 'utf8'),
    ).toBe('read only');
  });

  test('TST1202 - Drop on a read-only location is refused [electron,_pro]', async () => {
    await openLocation(writableName, 'rw.txt');
    const outside = pathLib.join(tmpDir, 'outside.txt');
    await fse.outputFile(outside, 'outside');

    const target = locationRow(readOnlyName);
    const message = global.client.locator('[data-tid=notificationTID]', {
      hasText: 'read-only mode',
    });
    for (const drop of [
      () => dropFromOutside(target, [outside]),
      () => dnd(getGridFileSelector('rw.txt'), target),
    ]) {
      await dropUntilVisible(drop, message);
      await message.getByRole('button').click();
      await expect(message).toHaveCount(0);
      await expect(
        global.client.locator('[data-tid=mcfModeCopy]:visible'),
      ).toHaveCount(0);
    }
    const names = await fse.readdir(readOnlyDir);
    expect(names.filter((name) => name !== '.ts')).toEqual(['ro.txt']);
  });
});
