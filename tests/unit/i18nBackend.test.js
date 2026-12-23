import { localesBackend } from '-/services/i18nOptions';
import { describe, expect, test } from '@playwright/test';
import enCore from '../../src/renderer/locales/en/core.json';
import enPeri from '../../src/renderer/locales/en/peri.json';

// Loading an existing locale is not covered here: webpack resolves that import,
// plain Node refuses JSON without an import attribute.
describe('localesBackend', () => {
  test('falls back to English of the same namespace', async () => {
    expect(await localesBackend.read('xx', 'core')).toEqual(enCore);
    expect(await localesBackend.read('xx', 'peri')).toEqual(enPeri);
  });
});
