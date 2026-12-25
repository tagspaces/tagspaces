/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 *
 */

/**
 * Keeps the persisted slices of the store in localStorage.
 *
 * The data is stored in the format of redux-persist v5, which was used here
 * before: the key `persist:root` holds a JSON object with every slice as its
 * own JSON string. credentialsBootstrap.ts reads it before the store exists
 * and older app versions have to be able to read it, so do not change it.
 *
 * All windows share the same localStorage entry. A window writes only what has
 * changed in it, on top of what is currently stored, so it can not revert
 * changes of another window with its own older state.
 */

export const PERSIST_KEY = 'persist:root';
/** Copy of stored data which could not be read, before it gets replaced */
export const CORRUPT_BACKUP_KEY = 'persist:root:corrupt';

const V4_KEY_PREFIX = 'reduxPersist:';
const PERSIST_META = JSON.stringify({ version: 2, rehydrated: true });

type Slices = Record<string, any>;
type WebStorage = Pick<Storage, 'getItem' | 'setItem'>;

export type SliceTransform = {
  /** store → storage; returns the same reference if there is nothing to do */
  in: (slice: any, name: string) => any;
  /** storage → store */
  out: (slice: any, name: string) => any;
};

/**
 * - `corrupt` stored data could not be read, defaults are used instead of it
 * - `write-failed` the last changes are not saved
 */
export type PersistenceProblem = 'corrupt' | 'write-failed';

export type Persistor = {
  /** Writes pending changes now, rejects if this fails */
  flush: () => Promise<void>;
  /**
   * Writes all slices again, also the unchanged ones. Needed after switching
   * the encryption on or off. Must be used only if no other window is open.
   */
  rewriteAll: () => Promise<void>;
};

type Store = {
  getState: () => any;
  subscribe: (listener: () => void) => unknown;
};

type PersistenceConfig = {
  storage: WebStorage | undefined;
  /** Names of the persisted slices, all others are never stored */
  slices: string[];
  transform: SliceTransform;
  onProblem?: (problem: PersistenceProblem) => void;
};

type SyncConfig = {
  eventTarget?: EventTarget;
  /** The slice whose changes in other windows are applied in this one */
  syncedSlice?: string;
  /** Properties of this slice which every window has for itself */
  windowKeys?: string[];
  onExternalChange?: (values: Slices) => void;
};

function parse(text: unknown): any {
  if (typeof text !== 'string') {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    return undefined;
  }
}

function isObject(value: any): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isSameKind(a: any, b: any): boolean {
  return isObject(a) ? isObject(b) : Array.isArray(a) && Array.isArray(b);
}

function pick(source: Slices, keys: string[]): Slices {
  return Object.fromEntries(keys.map((key) => [key, source[key]]));
}

export function createStatePersistence({
  storage,
  slices,
  transform,
  onProblem,
}: PersistenceConfig) {
  // unreadable data without a backup must not be overwritten
  let writeBlocked = false;

  function readStoredSlices(): Slices | undefined {
    const text = storage?.getItem(PERSIST_KEY);
    if (text) {
      const root = parse(text);
      return isObject(root) ? root : {};
    }
    const v4Slices = slices
      .map((name) => [name, storage?.getItem(V4_KEY_PREFIX + name)])
      .filter(([, slice]) => typeof slice === 'string');
    return v4Slices.length > 0 ? Object.fromEntries(v4Slices) : undefined;
  }

  function backupUnreadableData() {
    const text = storage?.getItem(PERSIST_KEY);
    if (!text) {
      return;
    }
    try {
      storage?.setItem(CORRUPT_BACKUP_KEY, text);
      onProblem?.('corrupt');
    } catch (e) {
      console.error('statePersistence: backup of unreadable data failed', e);
      writeBlocked = true;
    }
  }

  /** Returns the initial state together with the stored slices */
  function load(initialState: Slices): Slices {
    const stored = readStoredSlices();
    if (!stored) {
      return initialState;
    }
    const state = { ...initialState };
    // an empty root is the result of an unreadable one
    let unreadable = Object.keys(stored).length === 0;
    slices
      .filter((name) => stored[name] !== undefined)
      .forEach((name) => {
        const slice = parse(stored[name]);
        if (!isSameKind(initialState[name], slice)) {
          unreadable = true;
          return;
        }
        const loaded = transform.out(slice, name);
        state[name] = isObject(loaded)
          ? { ...initialState[name], ...loaded }
          : loaded;
      });
    if (unreadable) {
      backupUnreadableData();
    }
    return state;
  }

  /** Saves the changes of the store, which has to contain the loaded state */
  function start(store: Store, sync: SyncConfig = {}): Persistor {
    const {
      eventTarget,
      syncedSlice,
      windowKeys = [],
      onExternalChange,
    } = sync;
    // what is known to be stored; everything different has to be written
    let saved: Slices = pick(store.getState(), slices);
    let firstWrite = true;
    let failureReported = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function serializeSlice(name: string, current: any, storedText: unknown) {
      const changed = current !== saved[name];
      if (!changed && !firstWrite && typeof storedText === 'string') {
        return storedText;
      }
      const stored = parse(storedText);
      if (!isSameKind(current, stored)) {
        return JSON.stringify(transform.in(current, name));
      }
      if (!changed) {
        // Encrypts credentials stored as plain text while the key was not
        // available. Uses the stored data, as credentials which could not be
        // decrypted are blank in the state.
        const encrypted = transform.in(stored, name);
        return encrypted === stored ? storedText : JSON.stringify(encrypted);
      }
      if (!isObject(current)) {
        return JSON.stringify(transform.in(current, name));
      }
      const changedKeys = Object.keys(current).filter(
        (key) => current[key] !== saved[name][key] || !(key in stored),
      );
      const merged = {
        ...(firstWrite ? transform.in(stored, name) : stored),
        ...transform.in(pick(current, changedKeys), name),
      };
      Object.keys(saved[name])
        .filter((key) => !(key in current))
        .forEach((key) => delete merged[key]);
      return JSON.stringify(merged);
    }

    function write(rewrite: boolean) {
      clearTimeout(timer);
      timer = undefined;
      if (!storage) {
        return;
      }
      const state = store.getState();
      try {
        const storedText = storage.getItem(PERSIST_KEY);
        const root = parse(storedText);
        const next: Slices = {};
        slices.forEach((name) => {
          next[name] = serializeSlice(
            name,
            state[name],
            rewrite || !isObject(root) ? undefined : root[name],
          );
        });
        next._persist = PERSIST_META;
        const text = JSON.stringify(next);
        if (text !== storedText) {
          if (writeBlocked) {
            throw new Error('The unreadable stored data has no backup');
          }
          storage.setItem(PERSIST_KEY, text);
        }
      } catch (e) {
        console.error('statePersistence: saving failed', e);
        if (!failureReported) {
          failureReported = true;
          onProblem?.('write-failed');
        }
        throw e;
      }
      saved = pick(state, slices);
      firstWrite = false;
      failureReported = false;
    }

    function scheduleWrite() {
      timer ??= setTimeout(() => {
        try {
          write(false);
        } catch (e) {
          // reported in write, the next change tries it again
        }
      }, 0);
    }

    function handleStorageEvent(event: Event) {
      const { key, oldValue, newValue, storageArea } = event as StorageEvent;
      if (
        !syncedSlice ||
        key !== PERSIST_KEY ||
        (storageArea && storageArea !== storage)
      ) {
        return;
      }
      const incoming = parse(parse(newValue)?.[syncedSlice]);
      if (!isObject(incoming)) {
        return;
      }
      const previous = parse(parse(oldValue)?.[syncedSlice]) ?? {};
      const current = store.getState()[syncedSlice];
      const changedKeys = Object.keys(incoming).filter(
        (name) =>
          !windowKeys.includes(name) &&
          JSON.stringify(incoming[name]) !== JSON.stringify(previous[name]) &&
          // a change of this window, which is not saved yet, wins
          current[name] === saved[syncedSlice][name],
      );
      if (changedKeys.length > 0) {
        const values = transform.out(pick(incoming, changedKeys), syncedSlice);
        saved = {
          ...saved,
          [syncedSlice]: { ...saved[syncedSlice], ...values },
        };
        onExternalChange?.(values);
      }
    }

    store.subscribe(() => {
      const state = store.getState();
      if (slices.some((name) => state[name] !== saved[name])) {
        scheduleWrite();
      }
    });
    eventTarget?.addEventListener('storage', handleStorageEvent);
    scheduleWrite();

    return {
      flush: async () => write(false),
      rewriteAll: async () => write(true),
    };
  }

  return { load, start };
}
