const { test, expect } = require('@playwright/test');
const { createLatestGuard } = require('-/utils/latestGuard');

test.describe('createLatestGuard', () => {
  test('a new token replaces and aborts the previous one', () => {
    const guard = createLatestGuard();
    const a = guard.begin();
    expect(a.isCurrent()).toBe(true);
    expect(a.signal.aborted).toBe(false);

    const b = guard.begin();

    expect(a.isCurrent()).toBe(false);
    expect(a.signal.aborted).toBe(true);
    expect(b.isCurrent()).toBe(true);
    expect(b.signal.aborted).toBe(false);
  });

  test('cancel ends the current token and passes on the reason', () => {
    const guard = createLatestGuard();
    const token = guard.begin();

    guard.cancel('offline');

    expect(token.isCurrent()).toBe(false);
    expect(token.signal.aborted).toBe(true);
    expect(token.signal.reason).toBe('offline');
  });

  test('a token begun after cancel is current', () => {
    const guard = createLatestGuard();
    guard.cancel();
    expect(guard.begin().isCurrent()).toBe(true);
  });
});
