/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2024-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

export type NavToken = {
  signal: AbortSignal;
  /** false as soon as a newer token exists or the guard was cancelled */
  isCurrent: () => boolean;
};

export type LatestGuard = {
  /** Starts a new operation and aborts the previous one. */
  begin: () => NavToken;
  /** Aborts the current operation, `reason` is available as `signal.reason`. */
  cancel: (reason?: string) => void;
};

/**
 * Latest wins: of several overlapping operations only the last one started may
 * apply its result, no matter in which order they finish.
 */
export function createLatestGuard(): LatestGuard {
  let controller: AbortController | undefined;

  return {
    begin() {
      controller?.abort('superseded');
      const own = new AbortController();
      controller = own;
      return { signal: own.signal, isCurrent: () => !own.signal.aborted };
    },
    cancel(reason = 'cancelled') {
      controller?.abort(reason);
      controller = undefined;
    },
  };
}
