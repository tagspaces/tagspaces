/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
import fs from 'fs';
import path from 'path';
import { getTourStops, TOUR_STOPS } from '-/utils/guidedTour';
import { describe, expect, test } from '@playwright/test';

const ids = (stops) => stops.map((stop) => stop.id);

describe('guided tour', () => {
  test('shows all stops in an open folder', () => {
    expect(ids(getTourStops(true, true))).toEqual([
      'locations',
      'new',
      'tagLibrary',
      'quickAccess',
      'perspectives',
      'search',
      'settings',
    ]);
  });

  test('leaves out the perspectives without a folder', () => {
    expect(ids(getTourStops(true, false))).toEqual([
      'locations',
      'new',
      'tagLibrary',
      'quickAccess',
      'search',
      'settings',
    ]);
  });

  test('leaves out what the first steps have shown', () => {
    expect(ids(getTourStops(true, true, true))).toEqual([
      'new',
      'quickAccess',
      'perspectives',
      'search',
      'settings',
    ]);
  });

  test('leaves out the sidebar if it is an overlay', () => {
    expect(ids(getTourStops(false, true))).toEqual(['perspectives', 'search']);
  });

  test('every explained element still exists in the code', () => {
    const dir = path.join(__dirname, '../../src/renderer/components');
    const code = fs
      .readdirSync(dir)
      .filter((file) => file.endsWith('.tsx'))
      .map((file) => fs.readFileSync(path.join(dir, file), 'utf8'))
      .join('\n');
    const tids = TOUR_STOPS.flatMap((stop) => [
      ...stop.targets,
      ...(stop.highlight ? [stop.highlight] : []),
    ]);
    expect(tids.filter((tid) => !code.includes(`data-tid="${tid}"`))).toEqual(
      [],
    );
  });
});
