const { test, expect } = require('@playwright/test');
const { collectActions } = require('-/utils/useActionQueue');

const rename = { action: 'update', oldEntryPath: 'a.ico' };
const thumb = { action: 'add', source: 'thumbgen' };

test.describe('collectActions', () => {
  test('keeps actions the receivers have not seen yet, in order', () => {
    const waiting = collectActions(undefined, undefined, [rename]);
    expect(collectActions(waiting, undefined, [thumb])).toEqual([
      rename,
      thumb,
    ]);
  });

  test('does not repeat delivered actions', () => {
    const delivered = [rename];
    const next = collectActions(delivered, delivered, [thumb]);
    expect(next).toEqual([thumb]);
    // delivered is still the previous list until the receivers see this one
    expect(collectActions(next, delivered, [rename])).toEqual([thumb, rename]);
  });

  test('sending nothing drops only delivered actions', () => {
    const actions = [rename];
    expect(collectActions(actions, undefined, [])).toEqual([rename]);
    expect(collectActions(actions, actions, [])).toBeUndefined();
  });

  test('does not change the given lists', () => {
    const waiting = [rename];
    collectActions(waiting, undefined, [thumb]);
    expect(waiting).toEqual([rename]);
  });
});
