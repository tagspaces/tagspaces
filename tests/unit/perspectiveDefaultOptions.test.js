/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
import {
  getChoices,
  getPerspectiveOptions,
  loadDefaultOptions,
  saveDefaultOptions,
  subscribeDefaultOptions,
} from '-/perspectives/defaultOptions';
import { describe, expect, test } from '@playwright/test';

const KEY = 'tsPerspectiveGrid';

function createStorage(value) {
  const items = new Map(value === undefined ? [] : [[KEY, value]]);
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, text) => items.set(key, text),
  };
}

describe('saved default options', () => {
  test('saving one keeps the others', () => {
    const storage = createStorage('{"sortBy":"byFileSize","showTags":false}');
    saveDefaultOptions(KEY, { entrySize: 'big' }, storage);
    expect(loadDefaultOptions(KEY, storage)).toEqual({
      sortBy: 'byFileSize',
      showTags: false,
      entrySize: 'big',
    });
  });

  [undefined, '{broken', 'null', '[]', '"text"'].forEach((stored) => {
    test(`${stored} counts as nothing saved and is replaced`, () => {
      const storage = createStorage(stored);
      expect(loadDefaultOptions(KEY, storage)).toEqual({});
      saveDefaultOptions(KEY, { orderBy: false }, storage);
      expect(loadDefaultOptions(KEY, storage)).toEqual({ orderBy: false });
    });
  });

  test('listeners get the changed options until they unsubscribe', () => {
    const calls = [];
    const unsubscribe = subscribeDefaultOptions((...args) => calls.push(args));
    saveDefaultOptions(KEY, { orderBy: false }, createStorage());
    expect(calls).toEqual([[KEY, { orderBy: false }]]);
    unsubscribe();
    saveDefaultOptions(KEY, { orderBy: true }, createStorage());
    expect(calls).toHaveLength(1);
  });
});

describe('choices of an option', () => {
  const sortBy = getPerspectiveOptions('grid').find((o) => o.key === 'sortBy');
  const values = (current) => getChoices(sortBy, current).map((c) => c.value);

  test('sorting by relevance is only listed if it was saved', () => {
    // offered in search results, which can save it as the default sorting
    expect(values('byName')).not.toContain('byRelevance');
    expect(values('byRelevance')).toEqual(['byRelevance', ...values('byName')]);
  });
});

describe('options of the perspectives', () => {
  const sorting = ['sortBy', 'orderBy', 'entrySize', 'showDirectories'];
  Object.entries({
    grid: sorting,
    list: sorting,
    kanban: ['filesLimit'],
    calendar: ['calendarType'],
    folderviz: ['folderVizType'],
    gallery: [],
    timeline: [],
  }).forEach(([id, keys]) => {
    test(`${id}: ${keys.join(', ') || 'none'}`, () => {
      expect(getPerspectiveOptions(id).map((o) => o.key)).toEqual(keys);
    });
  });

  test('the links graph needs an index, so it is not offered', () => {
    const [chart] = getPerspectiveOptions('folderviz');
    expect(chart.choices.map((c) => c.value)).toEqual([
      'tree',
      'radial',
      'tagsgraph',
      'treemap',
    ]);
  });
});
