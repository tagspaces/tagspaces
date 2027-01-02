/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
require('./helpers/rendererEnv');
const { test, expect } = require('@playwright/test');
const { toTsLocation } = require('-/services/utils-io');
const { CommonLocation } = require('-/utils/CommonLocation');
const { prepareLocationForExport } = require('-/services/locations-transfer');

const saved = {
  uuid: '1',
  name: 'Docs',
  type: '0',
  path: '/docs',
  isDefault: false,
  description: '# Invoices\nby year',
};

test('the description survives saving and loading', () => {
  expect(toTsLocation(new CommonLocation(saved)).description).toBe(
    '# Invoices\nby year',
  );
});

test('a removed description is not stored', () => {
  expect(
    toTsLocation(new CommonLocation({ ...saved, description: '' })),
  ).not.toHaveProperty('description');
});

test('locations with different descriptions are not equal', () => {
  const location = new CommonLocation(saved);
  const changed = new CommonLocation({ ...saved, description: 'Photos' });
  changed.creationDate = location.creationDate;
  expect(location.equal(changed)).toBe(false);
});

test('the description is exported', () => {
  expect(prepareLocationForExport(saved).description).toBe(
    '# Invoices\nby year',
  );
});

test('no description key is exported without a description', () => {
  expect(
    prepareLocationForExport({ ...saved, description: '' }),
  ).not.toHaveProperty('description');
});
