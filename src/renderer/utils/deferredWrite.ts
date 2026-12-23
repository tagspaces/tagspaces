/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

export type DeferredWrite<T> = {
  /** Writes the value within the delay, unless a newer one replaces it */
  schedule(key: string, value: T): void;
  /** Forgets a value that is not written yet */
  discard(key: string): void;
  /** Writes all waiting values now, except those of keys that are on hold */
  flush(): Promise<void>;
  /**
   * Writes what is waiting, then keeps later values back until `release` is
   * called as often as `hold`
   */
  hold(key: string): Promise<void>;
  /** The last release writes the value kept back, if it is not discarded */
  release(key: string): Promise<void>;
};

/**
 * Combines many changes of one value into few writes. Only the last value per
 * key is written, and the writes of one key never overlap.
 */
export function createDeferredWrite<T>(
  write: (key: string, value: T) => Promise<unknown>,
  delayMs: number,
): DeferredWrite<T> {
  const waiting = new Map<
    string,
    { value: T; timer: ReturnType<typeof setTimeout> }
  >();
  const running = new Map<string, Promise<void>>();
  const holds = new Map<string, number>();

  function discard(key: string) {
    clearTimeout(waiting.get(key)?.timer);
    waiting.delete(key);
  }

  async function writeValue(key: string, value: T) {
    try {
      await write(key, value);
    } catch (e) {
      console.error('Deferred write failed: ' + key, e);
    }
  }

  async function run(key: string): Promise<void> {
    while (running.has(key)) {
      // eslint-disable-next-line no-await-in-loop
      await running.get(key);
    }
    const entry = waiting.get(key);
    if (!entry || holds.has(key)) {
      return;
    }
    discard(key);
    const task = writeValue(key, entry.value).finally(() =>
      running.delete(key),
    );
    running.set(key, task);
    await task;
  }

  return {
    schedule(key, value) {
      const entry = waiting.get(key);
      if (entry) {
        // the timer goes on, so ongoing changes cannot postpone the write
        entry.value = value;
      } else {
        waiting.set(key, { value, timer: setTimeout(() => run(key), delayMs) });
      }
    },
    discard,
    async hold(key) {
      do {
        // eslint-disable-next-line no-await-in-loop
        await run(key);
      } while (running.has(key));
      holds.set(key, (holds.get(key) ?? 0) + 1);
    },
    async release(key) {
      const count = (holds.get(key) ?? 0) - 1;
      if (count > 0) {
        holds.set(key, count);
        return;
      }
      holds.delete(key);
      await run(key);
    },
    async flush() {
      await Promise.all(
        [...new Set([...waiting.keys(), ...running.keys()])].map(run),
      );
    },
  };
}
