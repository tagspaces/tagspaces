import { describe, expect, test } from '@playwright/test';
import { getStartPanel } from '-/services/defaultPanel';

describe('getStartPanel', () => {
  const locations = { panel: 'locationManagerPanel', sidebarOpened: true };

  test('opens the configured panel', () => {
    expect(getStartPanel('locations')).toEqual(locations);
    expect(getStartPanel('taglibrary')).toEqual({
      panel: 'tagLibraryPanel',
      sidebarOpened: true,
    });
    expect(getStartPanel('search')).toEqual({
      panel: 'searchPanel',
      sidebarOpened: true,
    });
  });

  test('none closes the sidebar, the locations are shown once it is opened', () => {
    expect(getStartPanel('none')).toEqual({
      panel: 'locationManagerPanel',
      sidebarOpened: false,
    });
  });

  test('missing and unknown values open the locations', () => {
    expect(getStartPanel(undefined)).toEqual(locations);
    expect(getStartPanel('unknown')).toEqual(locations);
    expect(getStartPanel('constructor')).toEqual(locations);
    expect(getStartPanel(42)).toEqual(locations);
  });
});
