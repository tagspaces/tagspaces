/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
import {
  registerPerspectives,
  setPerspectiveInSwitcher,
} from '-/perspectives/availability';
import { describe, expect, test } from '@playwright/test';

describe('perspective settings', () => {
  test('a perspective is hidden from the switch and shown again', () => {
    const initial = { enabledPerspectives: ['grid', 'kanban'] };
    const hidden = setPerspectiveInSwitcher(initial, 'kanban', false);
    expect(hidden).toEqual({
      enabledPerspectives: ['grid', 'kanban'],
      hiddenSwitcherPerspectives: ['kanban'],
    });
    expect(setPerspectiveInSwitcher(hidden, 'kanban', false)).toBe(hidden);
    expect(
      setPerspectiveInSwitcher(hidden, 'kanban', true)
        .hiddenSwitcherPerspectives,
    ).toEqual([]);
  });

  test('a new perspective is enabled once, disabling it stays after a restart', () => {
    const available = ['grid', 'stream'];
    const upgraded = registerPerspectives(
      { enabledPerspectives: ['grid'] },
      available,
    );
    expect(upgraded.enabledPerspectives).toEqual(['grid', 'stream']);
    expect(registerPerspectives(upgraded, available)).toBe(upgraded);

    const restarted = JSON.parse(
      JSON.stringify({ ...upgraded, enabledPerspectives: ['grid'] }),
    );
    expect(registerPerspectives(restarted, available)).toBe(restarted);
  });

  test('the known perspectives are saved also if nothing has to be enabled', () => {
    const state = registerPerspectives(
      { enabledPerspectives: ['grid', 'stream'] },
      ['grid', 'stream'],
    );
    expect(state.enabledPerspectives).toEqual(['grid', 'stream']);
    expect(state.knownPerspectives).toContain('stream');
  });

  test('an unusable saved value counts as nothing enabled', () => {
    expect(
      registerPerspectives({ enabledPerspectives: null }, ['grid', 'stream'])
        .enabledPerspectives,
    ).toEqual(['stream']);
  });
});
