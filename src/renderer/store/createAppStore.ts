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

import AppConfig from '-/AppConfig';
import { AvailablePerspectives } from '-/perspectives';
import rootReducer, { persistedSlices } from '-/reducers';
import {
  actions as SettingsActions,
  getEncryptCredentialsAtRest,
} from '-/reducers/settings';
import { inferKeySource } from '-/services/credentialsBootstrap';
import { credentialsTransform } from '-/services/credentialsTransform';
import {
  setEncryptAtRestEnabled,
  setKeySource,
  setPersistorRef,
} from '-/services/encryptAtRestState';
import { notifyUser } from '-/services/globalErrorHandlers';
import i18n from '-/services/i18n';
import onlineListener from '-/services/onlineListener';
import {
  createStatePersistence,
  PersistenceProblem,
} from '-/services/statePersistence';
import { createStore, StoreEnhancer } from 'redux';

/**
 * Settings describing the layout and the state of one window. They are saved,
 * but a change is not applied in the other open windows. The language can also
 * be set for a single window with the `locale` URL parameter.
 */
const WINDOW_SETTINGS = [
  'interfaceLanguage',
  'zoomFactor',
  'entryContainerTab',
  'entrySplitSize',
  'mainVSplitSize',
  'leftPanelWidth',
  'tagGroupCollapsed',
  'storedSearchesVisible',
  'showBookmarks',
  'fileOpenHistory',
  'folderOpenHistory',
  'fileEditHistory',
];

function getLocalStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch (e) {
    console.error('localStorage is not available, settings are not saved', e);
    return undefined;
  }
}

function reportProblem(problem: PersistenceProblem) {
  const isCorrupt = problem === 'corrupt';
  notifyUser(
    () =>
      i18n.t(isCorrupt ? 'core:settingsUnreadable' : 'core:settingsNotSaved'),
    isCorrupt ? 'warning' : 'error',
    isCorrupt ? 'settingsUnreadableTID' : 'settingsNotSavedTID',
  );
}

/**
 * Creates the store with the persisted state already in it. The key source has
 * to be set before (see index.tsx), otherwise encrypted credentials are blank.
 */
export default function createAppStore(enhancer: StoreEnhancer) {
  const persistence = createStatePersistence({
    storage: getLocalStorage(),
    slices: persistedSlices,
    transform: credentialsTransform,
    onProblem: reportProblem,
  });
  const initialState = rootReducer(undefined, { type: '@@INIT' });
  const store = createStore(
    rootReducer,
    persistence.load(initialState) as typeof initialState,
    enhancer,
  );
  onlineListener(store.dispatch);

  const syncEncryptState = () => {
    try {
      const state: any = store.getState();
      const enabled = getEncryptCredentialsAtRest(state);
      // Read raw so an undefined value (shipped users without the new
      // field) takes the back-compat path inside `inferKeySource`.
      const explicit = state.settings?.encryptCredentialsKeySource;
      setEncryptAtRestEnabled(enabled);
      setKeySource(inferKeySource(enabled, explicit, AppConfig.isElectron));
    } catch (e) {
      /* ignore */
    }
  };
  syncEncryptState();
  store.subscribe(syncEncryptState);

  setPersistorRef(
    persistence.start(store, {
      eventTarget: window,
      syncedSlice: 'settings',
      windowKeys: WINDOW_SETTINGS,
      onExternalChange: (values) =>
        store.dispatch(SettingsActions.applyExternalSettings(values)),
    }),
  );
  // Has to follow the start of the persistence, which saves only the settings
  // changed after it.
  store.dispatch(
    SettingsActions.registerPerspectives(
      AvailablePerspectives.map((p) => p.id),
    ),
  );

  if (AppConfig.isElectron) {
    setTimeout(() => {
      window.electronIO.ipcRenderer.sendMessage(
        'set-language',
        // @ts-ignore
        store.getState().settings.interfaceLanguage,
      );
    }, 500);
  }
  return store;
}
