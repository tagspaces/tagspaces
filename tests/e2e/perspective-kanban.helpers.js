/* Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved. */
import { expect } from './fixtures';
import { clickOn, expectElementExist, typeInputValue } from './general.helpers';
import { dataTidFormat } from '../../src/renderer/services/test';

export async function createColumn(columnName) {
  await clickOn('[data-tid=createKanBanColumnTID]');
  await typeInputValue('[data-tid=directoryName] input', columnName, 0);
  await clickOn('[data-tid=confirmCreateNewDirectory]');

  await expectElementExist(
    '[data-tid=' + columnName + 'KanBanColumnTID]',
    true,
    5000,
  );
}

export async function createMdCard(cardName, column = 'empty_folder') {
  await clickOn('[data-tid=createCard_' + column + ']');
  // The new-file dialog now opens on the template tile grid; pick the Markdown
  // template to reach the editable name/content form (produces an .md file).
  await clickOn('[data-tid=newFileTemplateTile_templateMd]');
  await expectElementExist('[data-tid=newEntryDialogInputTID]', true, 5000);
  // Shortly after opening, the dialog selects the suggested name without its
  // timestamp. If that happens while filling, the timestamp stays in the name.
  await expect(async () => {
    await typeInputValue('[data-tid=newEntryDialogInputTID] input', cardName);
    await expect(
      global.client.locator('[data-tid=newEntryDialogInputTID] input'),
    ).toHaveValue(cardName, { timeout: 500 });
  }).toPass({ timeout: 5000 });
  const newValue = await global.client.locator('[data-tid=newEntryDialogInputTID] input').inputValue();
  //console.log('newValue:'+dataTidFormat(newValue));
  await clickOn('[data-tid=createTID]');
  const colSelector = '[data-tid="' + column + 'CTID"]';
  const cardSelector = '[data-tid=fsEntryName_' + dataTidFormat(newValue) + '_md]';
  await expectElementExist(colSelector + ' ' + cardSelector, true, 5000);
  const card = await global.client.locator(colSelector).locator(cardSelector);
  const parent = await card.locator('..');
  const id = await parent.getAttribute('data-entry-id');
  return {id,name: newValue};
}

export async function getColumnEntries(column) {
  await global.client.waitForTimeout(2000); // wait for DOM to settle after reorder
  // grab a Locator for the container
  const container = global.client.locator('[data-tid="' + column + 'CTID"]');

  // then find all descendants with a data-entry-id attribute
  const entries = container.locator('[data-entry-id]');

  const count = await entries.count();
  const ids = [];
  for (let i = 0; i < count; i++) {
    const entry = entries.nth(i);
    const id = await entry.getAttribute('data-entry-id');
    ids.push(id);
    //console.log(`Entry ${i}: ${id}`);
  }
  return ids;
}

export async function dragKanBanColumn(sourceColumn, targetColumn) {
  const src = global.client.locator(
    '[data-tid="' + sourceColumn + 'KanBanColumnTID"]',
  ); //`[data-rfd-draggable-id="${sourceColumn}"]`);
  const tgt = global.client.locator(
    '[data-tid="' + targetColumn + 'KanBanColumnTID"]',
  );
  const from = await src.boundingBox();
  const to = await tgt.boundingBox();
  if (!from || !to) throw new Error('Could not resolve bounding boxes');

  await global.client.mouse.move(
    from.x + from.width / 2,
    from.y + from.height / 2,
  );
  await global.client.mouse.down();
  await global.client.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
    steps: 8,
  });
  await global.client.mouse.up();

  /* await src.hover();
  await global.client.mouse.down();
  await tgt.hover();
  await global.client.mouse.up();*/
}

export async function getColumnsIds() {
  const draggables = global.client.locator(
    '[data-tid="perspectiveGridFileTable"] [data-rfd-draggable-id]',
  );

  // 2. Count how many there are
  const count = await draggables.count();

  // 3. Loop and collect their IDs
  const ids = [];
  for (let i = 0; i < count; i++) {
    const id = await draggables.nth(i).getAttribute('data-rfd-draggable-id');
    if (id) ids.push(id);
  }

  return ids;
}
export async function expectFirstColumnElement(elId, column = 'empty_folder') {
  const el = await getColumnEntries(column);
  expect(elId).toBe(el[0]);
}
export async function expectLastColumnElement(elId, column = 'empty_folder') {
  const el = await getColumnEntries(column);
  expect(elId).toBe(el[el.length - 1]);
}

export async function expectColumnOrder(elIds, column) {
  await expect
    .poll(() => getColumnEntries(column), { timeout: 10000 })
    .toEqual(elIds);
}
