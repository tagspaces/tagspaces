/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
import {
  addNewPerspectives,
  checkTurnOff,
  getEffectiveDefault,
  getSwitcherPerspectives,
  isUsable,
  resolvePerspective,
} from '-/perspectives/availability';
import { describe, expect, test } from '@playwright/test';

const grid = { id: 'grid' };
const list = { id: 'list' };
const kanban = { id: 'kanban', pro: true };
const all = [grid, list, kanban];
const ids = (perspectives) => perspectives.map((p) => p.id);

describe('perspective switch', () => {
  test('hidden perspectives have no button', () => {
    expect(ids(getSwitcherPerspectives(all, ['kanban'], [], true))).toEqual([
      'grid',
      'list',
    ]);
  });

  test('a hidden perspective used in the folder keeps its button and place', () => {
    expect(ids(getSwitcherPerspectives(all, ['list'], ['list'], true))).toEqual([
      'grid',
      'list',
      'kanban',
    ]);
  });

  test('the switch is never empty', () => {
    expect(ids(getSwitcherPerspectives([grid], ['grid'], [], true))).toEqual([
      'grid',
    ]);
  });

  test('a perspective used in the folder does not count as a filled switch', () => {
    expect(
      ids(getSwitcherPerspectives([grid, list], ['grid', 'list'], ['list'], true)),
    ).toEqual(['grid', 'list']);
  });

  test('advertised Pro perspectives do not count as a filled switch', () => {
    const hidden = ['grid', 'list', 'gallery'];
    const visible = [...all, { id: 'gallery', pro: true }];
    expect(
      ids(getSwitcherPerspectives(visible, hidden, ['grid'], false)),
    ).toEqual(['grid', 'list', 'kanban']);
    expect(
      ids(getSwitcherPerspectives(visible, hidden, ['grid'], true)),
    ).toEqual(['grid', 'kanban']);
  });
});

describe('usable perspectives', () => {
  test('Pro perspectives need Pro', () => {
    expect(isUsable(grid, false)).toBe(true);
    expect(isUsable(kanban, false)).toBe(false);
    expect(isUsable(kanban, true)).toBe(true);
  });

  test('the default is the one that really opens', () => {
    expect(getEffectiveDefault('list', all)).toBe('list');
    expect(getEffectiveDefault('gallery', all)).toBe('grid');
    expect(getEffectiveDefault('unspecified', [list, grid])).toBe('grid');
    expect(getEffectiveDefault('unspecified', [list])).toBe('list');
  });

  test('a folder opens in the default if its perspective is not usable', () => {
    expect(resolvePerspective('kanban', 'list', all)).toBe('kanban');
    expect(resolvePerspective('kanban', 'list', [grid, list])).toBe('list');
    expect(resolvePerspective(undefined, 'list', all)).toBe('list');
    expect(resolvePerspective('unspecified', 'unspecified', [list])).toBe(
      'list',
    );
    // nothing is enabled, which only an administrator can configure
    expect(resolvePerspective('kanban', 'list', [])).toBe('grid');
  });
});

describe('turning a perspective off', () => {
  test('the default cannot be disabled, but hidden from the switch', () => {
    const state = { usable: all, hiddenIds: [], defaultId: 'grid' };
    expect(checkTurnOff('grid', 'enabled', state)).toBe('isDefault');
    expect(checkTurnOff('grid', 'switch', state)).toBe('ok');
    expect(checkTurnOff('list', 'enabled', state)).toBe('ok');
  });

  test('one perspective stays enabled and in the switch', () => {
    expect(
      checkTurnOff('grid', 'enabled', {
        usable: [grid],
        hiddenIds: [],
        defaultId: 'grid',
      }),
    ).toBe('isLast');
    const state = {
      usable: [grid, list],
      hiddenIds: ['grid'],
      defaultId: 'grid',
    };
    expect(checkTurnOff('list', 'enabled', state)).toBe('isLast');
    expect(checkTurnOff('list', 'switch', state)).toBe('isLast');
  });
});

describe('perspectives new to an existing user', () => {
  test('are enabled once, disabled ones stay off', () => {
    const available = ['grid', 'list', 'stream', 'kanban'];
    // saved before the known ones were: kanban was turned off, stream was new
    const first = addNewPerspectives(['grid', 'list'], undefined, available);
    expect(first.enabled).toEqual(['grid', 'list', 'stream']);
    expect([...first.known].sort()).toEqual(
      expect.arrayContaining([...available].sort()),
    );
    expect(
      addNewPerspectives(['grid'], first.known, available).enabled,
    ).toEqual(['grid']);
  });

  test('ids missing in this build stay known', () => {
    expect(
      addNewPerspectives(['grid'], ['grid', 'timeline'], ['grid']).known,
    ).toEqual(['grid', 'timeline']);
  });

  test('the references are kept if nothing is new', () => {
    const enabled = ['grid'];
    const known = ['grid', 'list'];
    const result = addNewPerspectives(enabled, known, ['grid', 'list']);
    expect(result.enabled).toBe(enabled);
    expect(result.known).toBe(known);
  });
});
