/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */
import type { AppNotification } from '-/hooks/NotificationContextProvider';

/**
 * Starts the exit animation of the toasts
 * @returns the same list if there is nothing to close, so nothing is rendered
 */
export function closeNotifications(
  notifications: AppNotification[],
  excludeTypes: string[] = [],
): AppNotification[] {
  const isAffected = (n: AppNotification) =>
    !n.closing && !excludeTypes.includes(n.notificationType);
  return notifications.some(isAffected)
    ? notifications.map((n) => (isAffected(n) ? { ...n, closing: true } : n))
    : notifications;
}
