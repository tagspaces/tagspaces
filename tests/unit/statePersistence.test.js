import { afterEach, beforeEach, describe, expect, test } from '@playwright/test';
import { combineReducers, createStore } from 'redux';
import { createCredentialsTransform } from '-/services/credentialsTransform';
import {
  setCredentialKey,
  setEncryptAtRestEnabled,
  setKeySource,
} from '-/services/encryptAtRestState';
import {
  CORRUPT_BACKUP_KEY,
  createStatePersistence,
  PERSIST_KEY,
} from '-/services/statePersistence';
import fixtures from './fixtures/persistRoot.json';

const defaults = {
  settings: {
    interfaceLanguage: 'en',
    currentTheme: 'light',
    maxSearchResult: 1000,
    zoomFactor: 1,
    addedInNewVersion: 'default',
    mapTileServers: [],
  },
  locations: [],
  searches: [],
};
const SLICES = ['settings', 'locations', 'searches'];

const reducer = combineReducers({
  settings: (state = defaults.settings, action) =>
    action.type === 'settings' ? { ...state, ...action.values } : state,
  locations: (state = defaults.locations, action) =>
    action.type === 'locations' ? action.value : state,
  searches: (state = defaults.searches) => state,
  app: (state = { isOnline: true }) => state,
});

/** localStorage shared by several windows, incl. the `storage` event */
function createSharedStorage(initial = {}) {
  const data = { ...initial };
  const windows = [];
  return {
    data,
    writes: 0,
    failWrites: undefined, // (key) => boolean
    openWindow() {
      const shared = this;
      const target = new EventTarget();
      windows.push(target);
      return {
        target,
        storage: {
          get length() {
            return Object.keys(data).length;
          },
          key: (index) => Object.keys(data)[index] ?? null,
          getItem: (key) => data[key] ?? null,
          setItem(key, newValue) {
            if (shared.failWrites?.(key)) {
              throw new Error('QuotaExceededError');
            }
            const oldValue = data[key] ?? null;
            shared.writes += 1;
            data[key] = newValue;
            if (oldValue === newValue) return;
            windows
              .filter((other) => other !== target)
              .forEach((other) =>
                other.dispatchEvent(
                  Object.assign(new Event('storage'), {
                    key,
                    oldValue,
                    newValue,
                  }),
                ),
              );
          },
          removeItem: (key) => delete data[key],
        },
      };
    },
    slice: (name) => JSON.parse(JSON.parse(data[PERSIST_KEY])[name]),
  };
}

function openApp(shared, options = {}) {
  const { storage, target } = shared.openWindow();
  const problems = [];
  const persistence = createStatePersistence({
    storage,
    slices: SLICES,
    transform: createCredentialsTransform(options.sync),
    onProblem: (problem) => problems.push(problem),
    ...options.config,
  });
  const initialState = reducer(undefined, { type: '@@init' });
  const store = createStore(reducer, persistence.load(initialState));
  options.afterLoad?.();
  const persistor = persistence.start(store, {
    eventTarget: target,
    syncedSlice: 'settings',
    windowKeys: ['zoomFactor'],
    onExternalChange: (values) => store.dispatch({ type: 'settings', values }),
  });
  return {
    store,
    persistor,
    problems,
    settings: () => store.getState().settings,
    set: (values) => store.dispatch({ type: 'settings', values }),
    setLocations: (value) => store.dispatch({ type: 'locations', value }),
  };
}

function keychainSync(channel, values) {
  return {
    available: true,
    values: values.map((value) =>
      channel === 'encryptCredentials'
        ? `tsenc:v1:${Buffer.from(value).toString('base64')}`
        : Buffer.from(value.slice(9), 'base64').toString(),
    ),
  };
}

function usePasswordKey() {
  setKeySource('password');
  setCredentialKey(new Uint8Array(Buffer.from(fixtures.rawKey, 'base64')));
}

function resetEncryption() {
  setEncryptAtRestEnabled(false);
  setKeySource('off');
  setCredentialKey(null);
}
beforeEach(resetEncryption);
afterEach(resetEncryption);

describe('loading what redux-persist stored', () => {
  function expectFixtureLoaded(app) {
    expect(app.settings()).toMatchObject(fixtures.expected.settings);
    expect(app.store.getState().locations).toEqual(fixtures.expected.locations);
    expect(app.store.getState().searches).toEqual(fixtures.expected.searches);
    expect(app.problems).toEqual([]);
  }

  test('plain data', () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    expectFixtureLoaded(openApp(shared));
  });

  test('keychain encrypted credentials', () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.keychain });
    expectFixtureLoaded(openApp(shared, { sync: keychainSync }));
  });

  test('password encrypted credentials', () => {
    usePasswordKey();
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.password });
    expectFixtureLoaded(openApp(shared));
  });

  test('settings missing in the stored data keep their default', () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    expect(openApp(shared).settings().addedInNewVersion).toBe('default');
  });

  test('empty storage gives the defaults', () => {
    const app = openApp(createSharedStorage());
    expect(app.store.getState()).toMatchObject(defaults);
    expect(app.problems).toEqual([]);
  });

  test('slices of redux-persist v4 are used when persist:root is missing', () => {
    const shared = createSharedStorage({
      'reduxPersist:settings': JSON.stringify({ currentTheme: 'dark' }),
      'reduxPersist:locations': JSON.stringify([{ uuid: 'v4' }]),
    });
    const app = openApp(shared);
    expect(app.settings()).toEqual({
      ...defaults.settings,
      currentTheme: 'dark',
    });
    expect(app.store.getState().locations).toEqual([{ uuid: 'v4' }]);
  });

  test('a slice which is not persisted is neither loaded nor kept', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    const app = openApp(shared, { config: { slices: ['settings'] } });
    expect(app.store.getState().locations).toEqual([]);
    app.set({ maxSearchResult: 1 });
    await app.persistor.flush();
    expect(Object.keys(JSON.parse(shared.data[PERSIST_KEY]))).toEqual([
      'settings',
      '_persist',
    ]);
  });
});

describe('saving', () => {
  test('writes the format of redux-persist', async () => {
    const shared = createSharedStorage();
    const app = openApp(shared);
    app.set({ currentTheme: 'dark' });
    app.setLocations([{ uuid: 'a' }]);
    await app.persistor.flush();
    expect(JSON.parse(shared.data[PERSIST_KEY])).toEqual({
      settings: JSON.stringify({ ...defaults.settings, currentTheme: 'dark' }),
      locations: '[{"uuid":"a"}]',
      searches: '[]',
      _persist: '{"version":2,"rehydrated":true}',
    });
  });

  test('changes are written without an explicit flush, in one go', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    const app = openApp(shared);
    app.set({ maxSearchResult: 1 });
    app.set({ maxSearchResult: 2 });
    await expect.poll(() => shared.slice('settings').maxSearchResult).toBe(2);
    expect(shared.writes).toBe(1);
  });

  test('changes of not persisted slices are not written', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    const app = openApp(shared);
    app.store.dispatch({ type: 'unrelated' });
    await app.persistor.flush();
    expect(shared.writes).toBe(0);
  });

  test('credentials are written encrypted', async () => {
    usePasswordKey();
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.password });
    const app = openApp(shared, {
      afterLoad: () => setEncryptAtRestEnabled(true),
    });
    app.setLocations([{ uuid: 'n', name: 'N', secretAccessKey: 'top-secret' }]);
    await app.persistor.flush();
    expect(shared.data[PERSIST_KEY]).not.toContain('top-secret');
    expect(shared.slice('locations')[0].secretAccessKey).toMatch(/^tsenc:p1:/);
    expect(openApp(shared).store.getState().locations[0].secretAccessKey).toBe(
      'top-secret',
    );
  });

  test('rewriteAll encrypts and decrypts unchanged slices', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    const app = openApp(shared);
    usePasswordKey();
    setEncryptAtRestEnabled(true);
    await app.persistor.rewriteAll();
    expect(shared.slice('locations')[1].secretAccessKey).toMatch(/^tsenc:p1:/);
    expect(shared.slice('settings').mapTileServers[0].serverURL).toMatch(
      /^tsenc:p1:/,
    );
    resetEncryption();
    await app.persistor.rewriteAll();
    expect(shared.slice('locations')).toEqual(fixtures.expected.locations);
    expect(shared.data[PERSIST_KEY]).not.toContain('tsenc:');
  });

  test('plain credentials are encrypted at the start when encryption is on', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    usePasswordKey();
    const app = openApp(shared, {
      afterLoad: () => setEncryptAtRestEnabled(true),
    });
    await app.persistor.flush();
    expect(shared.slice('locations')[1].secretAccessKey).toMatch(/^tsenc:p1:/);
    expect(shared.data[PERSIST_KEY]).not.toContain('AKIATEST');
  });

  test('a failed write is reported and repeated with the next change', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    const app = openApp(shared);
    shared.failWrites = () => true;
    app.setLocations([{ uuid: 'kept' }]);
    await expect(app.persistor.flush()).rejects.toThrow('QuotaExceededError');
    await expect.poll(() => app.problems).toEqual(['write-failed']);
    shared.failWrites = undefined;
    app.set({ maxSearchResult: 7 });
    await app.persistor.flush();
    expect(shared.slice('locations')).toEqual([{ uuid: 'kept' }]);
    expect(shared.slice('settings').maxSearchResult).toBe(7);
  });
});

describe('data which can not be read', () => {
  test('is backed up before it is replaced', async () => {
    const broken = fixtures.plain.slice(0, 200);
    const shared = createSharedStorage({ [PERSIST_KEY]: broken });
    const app = openApp(shared);
    expect(app.store.getState()).toMatchObject(defaults);
    expect(app.problems).toEqual(['corrupt']);
    app.set({ currentTheme: 'dark' });
    await app.persistor.flush();
    expect(shared.data[CORRUPT_BACKUP_KEY]).toBe(broken);
    expect(shared.slice('settings').currentTheme).toBe('dark');
  });

  test('does not affect the other slices', async () => {
    const root = { ...JSON.parse(fixtures.plain), settings: '{"broken' };
    const broken = JSON.stringify(root);
    const shared = createSharedStorage({ [PERSIST_KEY]: broken });
    const app = openApp(shared);
    expect(app.settings()).toEqual(defaults.settings);
    expect(app.store.getState().locations).toEqual(fixtures.expected.locations);
    expect(shared.data[CORRUPT_BACKUP_KEY]).toBe(broken);
    app.set({ currentTheme: 'dark' });
    await app.persistor.flush();
    expect(shared.slice('settings').currentTheme).toBe('dark');
    expect(shared.slice('locations')).toEqual(fixtures.expected.locations);
  });

  test('a slice of the wrong type counts as unreadable', () => {
    const root = { ...JSON.parse(fixtures.plain), locations: 'null' };
    const shared = createSharedStorage({ [PERSIST_KEY]: JSON.stringify(root) });
    const app = openApp(shared);
    expect(app.store.getState().locations).toEqual([]);
    expect(app.problems).toEqual(['corrupt']);
  });

  test('is never overwritten when the backup fails', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: '{"broken' });
    shared.failWrites = (key) => key === CORRUPT_BACKUP_KEY;
    const app = openApp(shared);
    app.set({ currentTheme: 'dark' });
    await expect(app.persistor.flush()).rejects.toThrow();
    expect(shared.data[PERSIST_KEY]).toBe('{"broken');
  });

  test('locked credentials stay stored until the user changes them', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.password });
    const app = openApp(shared); // without the key
    expect(app.store.getState().locations[1].secretAccessKey).toBe('');
    app.set({ currentTheme: 'light' });
    await app.persistor.flush();
    const before = JSON.parse(JSON.parse(fixtures.password).settings);
    expect(shared.slice('settings').currentTheme).toBe('light');
    expect(shared.slice('settings').mapTileServers).toEqual(
      before.mapTileServers,
    );
    expect(JSON.parse(shared.data[PERSIST_KEY]).locations).toBe(
      JSON.parse(fixtures.password).locations,
    );
  });
});

describe('several windows', () => {
  test('a window does not revert settings changed in another one', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    const a = openApp(shared);
    const b = openApp(shared);
    a.set({ maxSearchResult: 42, zoomFactor: 2 });
    await a.persistor.flush();
    b.set({ currentTheme: 'light' });
    await b.persistor.flush();
    expect(shared.slice('settings')).toMatchObject({
      maxSearchResult: 42,
      zoomFactor: 2,
      currentTheme: 'light',
    });
  });

  test('a settings change keeps the locations saved by another window', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    const a = openApp(shared);
    const b = openApp(shared);
    a.setLocations([{ uuid: 'new' }]);
    await a.persistor.flush();
    b.set({ currentTheme: 'light' });
    await b.persistor.flush();
    expect(shared.slice('locations')).toEqual([{ uuid: 'new' }]);
  });

  test('changed settings are applied in the other windows', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    const a = openApp(shared);
    const b = openApp(shared);
    a.set({ maxSearchResult: 42 });
    await a.persistor.flush();
    expect(b.settings().maxSearchResult).toBe(42);
  });

  test('applying a change does not write it again', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    const a = openApp(shared);
    const b = openApp(shared);
    a.set({ maxSearchResult: 42 });
    await a.persistor.flush();
    const writes = shared.writes;
    await b.persistor.flush();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(shared.writes).toBe(writes);
  });

  test('settings of the window itself are not applied', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    const a = openApp(shared);
    const b = openApp(shared);
    a.set({ zoomFactor: 3 });
    await a.persistor.flush();
    expect(b.settings().zoomFactor).toBe(1.2);
  });

  test('credentials are decrypted before they are applied', async () => {
    usePasswordKey();
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.password });
    const options = { afterLoad: () => setEncryptAtRestEnabled(true) };
    const a = openApp(shared, options);
    const b = openApp(shared, options);
    const mapTileServers = [{ uuid: 'm2', name: 'M', serverURL: 'https://x' }];
    a.set({ mapTileServers });
    await a.persistor.flush();
    expect(shared.data[PERSIST_KEY]).not.toContain('https://x');
    expect(b.settings().mapTileServers).toEqual(mapTileServers);
  });

  test('a not yet saved local change wins over the other window', async () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    const a = openApp(shared);
    const b = openApp(shared);
    b.set({ maxSearchResult: 2 });
    a.set({ maxSearchResult: 1, currentTheme: 'light' });
    await a.persistor.flush();
    expect(b.settings()).toMatchObject({
      maxSearchResult: 2,
      currentTheme: 'light',
    });
    await b.persistor.flush();
    expect(shared.slice('settings').maxSearchResult).toBe(2);
    expect(a.settings().maxSearchResult).toBe(2);
  });

  test('other storage keys and unreadable values are ignored', () => {
    const shared = createSharedStorage({ [PERSIST_KEY]: fixtures.plain });
    const app = openApp(shared);
    const { storage } = shared.openWindow();
    const before = app.store.getState();
    storage.setItem('something', 'else');
    storage.setItem(PERSIST_KEY, '{"broken');
    expect(app.store.getState()).toBe(before);
  });
});

test('works without a storage', async () => {
  const persistence = createStatePersistence({
    storage: undefined,
    slices: SLICES,
    transform: createCredentialsTransform(),
  });
  const initialState = reducer(undefined, { type: '@@init' });
  expect(persistence.load(initialState)).toMatchObject(defaults);
  const store = createStore(reducer, initialState);
  const persistor = persistence.start(store);
  store.dispatch({ type: 'settings', values: { currentTheme: 'dark' } });
  await persistor.flush();
});
