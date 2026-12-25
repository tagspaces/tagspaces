import { afterEach, beforeEach, expect, test } from '@playwright/test';
import {
  notifyUser,
  setGlobalErrorNotifier,
} from '-/services/globalErrorHandlers';

// drops the notices queued by other tests of the same worker
beforeEach(() => {
  setGlobalErrorNotifier(() => {});
  setGlobalErrorNotifier(null);
});
afterEach(() => setGlobalErrorNotifier(null));

test('the text of a queued notice is created when it is shown', () => {
  // translations are not loaded yet while the persisted state is read
  let translated;
  notifyUser(() => translated, 'warning', 'someTID');
  translated = 'Translated text';
  const shown = [];
  setGlobalErrorNotifier((...args) => shown.push(args));
  expect(shown).toEqual([['Translated text', 'warning', true, 'someTID']]);
});

test('a notice is shown at once if possible', () => {
  const shown = [];
  setGlobalErrorNotifier((text) => shown.push(text));
  notifyUser(() => 'created');
  notifyUser('plain');
  expect(shown).toEqual(['created', 'plain']);
});
