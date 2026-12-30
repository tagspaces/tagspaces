/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
import { getHistoryQuery } from '-/utils/historyQuery';
import { describe, expect, test } from '@playwright/test';

describe('getHistoryQuery', () => {
  test('opening the location removes the last subfolder', () => {
    expect(getHistoryQuery('?tslid=1&tsdpath=sub', '1', '')).toBe('?tslid=1');
    expect(getHistoryQuery('?tslid=1', '1', '')).toBeUndefined();
  });

  test('opening a subfolder adds it', () => {
    expect(getHistoryQuery('?tslid=1', '1', 'sub')).toBe(
      '?tslid=1&tsdpath=sub',
    );
    expect(getHistoryQuery('?tslid=1&tsdpath=sub', '1', 'sub')).toBeUndefined();
  });

  test('opening another location drops the folder and file', () => {
    expect(getHistoryQuery('?tslid=1&tsdpath=b&tsepath=b%2Fa', '2', '')).toBe(
      '?tslid=2',
    );
  });

  test('reloading the folder keeps the opened file', () => {
    expect(getHistoryQuery('?tslid=1&tsepath=a', '1', '')).toBeUndefined();
    expect(
      getHistoryQuery('?tslid=1&tsdpath=b&tsepath=b%2Fa', '1', 'b'),
    ).toBeUndefined();
  });

  test('a file opened before its folder is known keeps the folder', () => {
    // a link opens both at the same time
    expect(
      getHistoryQuery('?tslid=1&tsdpath=b&tsepath=b%2Fa', '1', undefined, 'b/a'),
    ).toBeUndefined();
  });

  test('opening a file adds it', () => {
    expect(getHistoryQuery('?tslid=1&tsdpath=b', '1', 'b', 'b/a')).toBe(
      '?tslid=1&tsdpath=b&tsepath=b%2Fa',
    );
  });

  test('the language stays', () => {
    expect(getHistoryQuery('?tslid=1&tsdpath=b&locale=de', '1', '')).toBe(
      '?tslid=1&locale=de',
    );
  });
});
