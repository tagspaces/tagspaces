import { expect, test } from '@playwright/test';
import { closeNotifications } from '-/utils/notifications';

const toast = (key, notificationType, closing = false) => ({
  key,
  text: 'text' + key,
  tid: 'tid',
  notificationType,
  autohide: false,
  count: 1,
  stamp: key,
  closing,
});

test.describe('closeNotifications', () => {
  test('closes all but the excluded types', () => {
    const closed = closeNotifications(
      [toast(1, 'info'), toast(2, 'error'), toast(3, 'default')],
      ['error'],
    );
    expect(closed.map((n) => n.closing)).toEqual([true, false, true]);
  });

  test('returns the same list if there is nothing to close', () => {
    const lists = [[], [toast(1, 'error')], [toast(1, 'info', true)]];
    for (const list of lists) {
      expect(closeNotifications(list, ['error'])).toBe(list);
    }
  });
});
