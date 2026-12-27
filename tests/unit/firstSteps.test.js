/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
import {
  addCompletedStep,
  getFirstSteps,
  isTagSearch,
} from '-/utils/firstSteps';
import { describe, expect, test } from '@playwright/test';

const done = (steps) => steps.filter((s) => s.done).map((s) => s.id);

describe('first steps', () => {
  test('nothing is done without locations', () => {
    const steps = getFirstSteps(false, []);
    expect(steps.map((s) => s.id)).toEqual(['connect', 'open', 'tag', 'find']);
    expect(done(steps)).toEqual([]);
  });

  test('connect follows from the existing locations', () => {
    expect(done(getFirstSteps(true, []))).toEqual(['connect']);
    // all locations were removed later
    expect(done(getFirstSteps(false, ['open', 'tag']))).toEqual([
      'open',
      'tag',
    ]);
  });

  test('settings of older versions have no steps', () => {
    expect(done(getFirstSteps(true, undefined))).toEqual(['connect']);
    expect(addCompletedStep(undefined, 'open')).toEqual(['open']);
  });

  test('a repeated step keeps the reference, so nothing is saved again', () => {
    const completed = ['open'];
    expect(addCompletedStep(completed, 'open')).toBe(completed);
    expect(addCompletedStep(completed, 'tag')).toEqual(['open', 'tag']);
  });
});

describe('isTagSearch', () => {
  test('only an executed search with tags counts', () => {
    const tags = [{ title: 'todo' }];
    expect(isTagSearch({ tagsAND: tags, executeSearch: true })).toBe(true);
    expect(isTagSearch({ tagsOR: tags, executeSearch: true })).toBe(true);
    expect(isTagSearch({ tagsAND: tags, executeSearch: false })).toBe(false);
    expect(isTagSearch({ tagsNOT: tags, executeSearch: true })).toBe(false);
    expect(isTagSearch({ textQuery: 'todo', executeSearch: true })).toBe(false);
    expect(isTagSearch({ tagsAND: [], executeSearch: true })).toBe(false);
    expect(isTagSearch({})).toBe(false);
    expect(isTagSearch(undefined)).toBe(false);
  });
});
