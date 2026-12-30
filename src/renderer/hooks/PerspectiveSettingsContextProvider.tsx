/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2023-present TagSpaces GmbH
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

import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useDirectoryContentContext } from '-/hooks/useDirectoryContentContext';
import { useEditedEntryMetaContext } from '-/hooks/useEditedEntryMetaContext';
import { useIOActionsContext } from '-/hooks/useIOActionsContext';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import {
  loadDefaultOptions,
  subscribeDefaultOptions,
} from '-/perspectives/defaultOptions';
import { Pro } from '-/pro';
import { mergeFsEntryMeta } from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import { loadEntryMeta } from '-/utils/storedMeta';
import useFirstRender from '-/utils/useFirstRender';
import React, {
  createContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { useTranslation } from 'react-i18next';

type PerspectiveSettingsContextData = {
  settings: TS.FolderSettings;
  savedSettings: TS.FolderSettings;
  orderBy: boolean;
  sortBy: string;
  singleClickAction: string;
  entrySize: TS.EntrySizes;
  thumbnailMode: TS.ThumbnailMode;
  showDirectories: boolean;
  showDetails: boolean;
  showDescription: boolean;
  showEntriesDescription: boolean;
  showTags: boolean;
  gridPageLimit: number;
  maxVisibleTags: number;
  folderVizType: TS.FolderVizType;
  calendarType?: TS.CalendarType;
  calendarGroupByDateTags?: boolean;
  calendarGroupByFolderName?: boolean;
  calendarGroupByLastModifiedDate?: boolean;
  calendarGroupByCreationDate?: boolean;
  showFolderContent: boolean; //KanBan
  layoutType: string; //KanBan
  showSubFolderDetails: boolean; // KanBan
  filesLimit: number; // KanBan
  haveLocalSetting: () => boolean;
  resetLocalSetting: () => void;
  setSettings: (set: any) => void;
  saveSettings: (isDefaultSetting?: boolean) => void;
};

export const PerspectiveSettingsContext =
  createContext<PerspectiveSettingsContextData>({
    settings: undefined,
    savedSettings: undefined,
    orderBy: true,
    sortBy: 'byName',
    singleClickAction: 'openInternal', // openInternal openExternal
    entrySize: 'small',
    thumbnailMode: 'contain', // cover contain
    showDirectories: true,
    showDetails: true,
    showDescription: false,
    showEntriesDescription: true,
    showTags: true,
    gridPageLimit: 100,
    maxVisibleTags: 4,
    showFolderContent: false,
    layoutType: 'grid',
    folderVizType: 'tree',
    calendarType: 'year',
    calendarGroupByDateTags: true,
    calendarGroupByFolderName: true,
    calendarGroupByLastModifiedDate: false,
    calendarGroupByCreationDate: false,
    showSubFolderDetails: false,
    filesLimit: 15,
    haveLocalSetting: undefined,
    resetLocalSetting: undefined,
    setSettings: undefined,
    saveSettings: undefined,
  });

export type PerspectiveSettingsContextProviderProps = {
  children: React.ReactNode;
};

export const PerspectiveSettingsContextProvider = ({
  children,
}: PerspectiveSettingsContextProviderProps) => {
  const { t } = useTranslation();
  const { showNotification } = useNotificationContext();
  const { findLocation } = useCurrentLocationContext();
  const {
    currentDirectoryPath,
    directoryMeta,
    setDirectoryMeta,
    getDefaultPerspectiveSettings,
    currentPerspective,
  } = useDirectoryContentContext();
  const { metaActions } = useEditedEntryMetaContext();
  const { removeFolderCustomSettings, saveCurrentLocationMetaData } =
    useIOActionsContext();
  const [ignored, forceUpdate] = useReducer((x: number) => x + 1, 0, undefined);
  const settings = useRef<TS.FolderSettings>(
    getSettings(currentPerspective, directoryMeta),
  );
  // without the changes which are not saved yet
  const savedSettings = useRef<TS.FolderSettings>(settings.current);
  const firstRender = useFirstRender();

  useEffect(() => {
    if (!firstRender) {
      applySavedSettings(getSettings(currentPerspective, directoryMeta));
    }
    // currentPerspective is in deps so per-perspective settings reload on
    // perspective switch directly, instead of relying on the outer
    // RenderPerspective forceUpdate/remount cascade we removed.
  }, [currentDirectoryPath, directoryMeta, currentPerspective]);

  // default options changed in the settings
  useEffect(
    () =>
      subscribeDefaultOptions((settingsKey, changes) => {
        const { settingsKey: currentKey } =
          getDefaultPerspectiveSettings(currentPerspective);
        if (settingsKey === currentKey && !(Pro && haveLocalSetting())) {
          savedSettings.current = { ...savedSettings.current, ...changes };
          setSettings(changes);
        }
      }),
    [currentPerspective, directoryMeta],
  );

  useEffect(() => {
    if (!firstRender && metaActions && metaActions.length > 0) {
      for (const action of metaActions) {
        if (action.action === 'perspectiveChange') {
          applySavedSettings(getSettings(currentPerspective, directoryMeta));
        }
      }
    }
  }, [metaActions]);

  function getSettings(
    persp: string,
    directoryMeta: TS.FileSystemEntryMeta,
  ): TS.FolderSettings {
    const defaultSettings = getDefaultPerspectiveSettings(persp);
    let s: TS.FolderSettings = defaultSettings;
    if (
      Pro &&
      directoryMeta &&
      directoryMeta.perspectiveSettings &&
      directoryMeta.perspectiveSettings[persp]
    ) {
      const proSettings: TS.FolderSettings =
        directoryMeta.perspectiveSettings[persp];
      if (proSettings) {
        s = { ...s, ...proSettings };
      }
    } else if (defaultSettings.settingsKey) {
      // loading settings for not Pro
      s = { ...s, ...loadDefaultOptions(defaultSettings.settingsKey) };
    }

    return s;
  }

  function applySavedSettings(saved: TS.FolderSettings) {
    settings.current = saved;
    savedSettings.current = saved;
    forceUpdate();
  }

  function setSettings(newSettings) {
    settings.current = { ...settings.current, ...newSettings };
    forceUpdate();
  }

  function haveLocalSetting() {
    return (
      directoryMeta &&
      directoryMeta.perspectiveSettings &&
      directoryMeta.perspectiveSettings[currentPerspective]
    );
  }

  /**
   * remove custom folder settings
   */
  function resetLocalSetting() {
    removeFolderCustomSettings(currentDirectoryPath, currentPerspective)
      .then((fsEntryMeta: TS.FileSystemEntryMeta) => {
        setDirectoryMeta(fsEntryMeta);
        applySavedSettings(getSettings(currentPerspective, fsEntryMeta));
      })
      .catch((err) => {
        console.log(
          'Resetting the settings failed for ' + currentDirectoryPath,
          err,
        );
      });
  }

  /**
   * @param isDefaultSetting  true: save in default settings; false: save per folder settings;
   */
  function saveSettings(isDefaultSetting = undefined) {
    if (isDefaultSetting === undefined) {
      isDefaultSetting = !haveLocalSetting();
    }
    // Read-only locations can't persist perspective settings — any write
    // would surface as an "Error: read only Location" toast from
    // saveFsEntryMeta's error handler. Keep the in-memory settings (already
    // applied by setSettings) and skip the disk write.
    const loc = findLocation();
    if (loc?.isReadOnly) {
      return;
    }
    savedSettings.current = settings.current;
    forceUpdate();
    const { settingsKey, ...cleanSettings } = settings.current;
    if (Pro && !isDefaultSetting) {
      setPerspectiveSettings(
        currentDirectoryPath,
        currentPerspective,
        cleanSettings,
      )
        .then((updatedFsEntryMeta: TS.FileSystemEntryMeta) => {
          saveCurrentLocationMetaData(
            currentDirectoryPath,
            updatedFsEntryMeta,
          ).catch((err) => {
            console.log(
              'saveCurrentLocationMetaData failed for ' +
                currentDirectoryPath +
                ': ' +
                err,
            );
          });
          setDirectoryMeta(updatedFsEntryMeta);
        })
        .catch((err) => {
          console.log(
            'setPerspectiveSettings failed for ' +
              currentDirectoryPath +
              ': ' +
              err,
          );
        });
    } else {
      if (
        Pro &&
        directoryMeta &&
        directoryMeta.perspectiveSettings &&
        directoryMeta.perspectiveSettings[currentPerspective]
      ) {
        // clean custom settings for currentPerspective
        setPerspectiveSettings(
          currentDirectoryPath,
          currentPerspective,
          undefined,
        )
          .then((updatedFsEntryMeta: TS.FileSystemEntryMeta) => {
            saveCurrentLocationMetaData(
              currentDirectoryPath,
              updatedFsEntryMeta,
            ).catch((err) => {
              console.log(
                'saveCurrentLocationMetaData failed for ' +
                  currentDirectoryPath +
                  ': ' +
                  err,
              );
            });
            // otherwise the folder counts as one with custom settings
            setDirectoryMeta(updatedFsEntryMeta);
          })
          .catch((err) => {
            console.log(
              'setPerspectiveSettings cleanup failed for ' +
                currentDirectoryPath +
                ': ' +
                err,
            );
          });
      }
      const defaultSettings = getDefaultPerspectiveSettings(currentPerspective);
      localStorage.setItem(
        defaultSettings.settingsKey,
        JSON.stringify(cleanSettings),
      );
    }
  }

  /** Rejects if the stored metadata cannot be read; saving would replace it */
  async function setPerspectiveSettings(
    path: string,
    perspective: string,
    folderSettings?: TS.FolderSettings,
  ): Promise<TS.FileSystemEntryMeta> {
    let stored: TS.FileSystemEntryMeta | undefined;
    try {
      stored = await loadEntryMeta(findLocation(), path, false);
    } catch (err) {
      showNotification(
        t('core:genericError', { message: err?.message ?? err }),
        'error',
        true,
      );
      throw err;
    }
    const perspectiveSettings = {
      ...stored?.perspectiveSettings,
      [perspective]: folderSettings,
    };
    return stored
      ? { ...stored, perspectiveSettings }
      : mergeFsEntryMeta({ perspectiveSettings });
  }

  const context = useMemo(() => {
    return {
      settings: settings.current,
      savedSettings: savedSettings.current,
      showDirectories: settings.current.showDirectories,
      showDescription: settings.current.showDescription,
      showEntriesDescription: settings.current.showEntriesDescription,
      showDetails: settings.current.showDetails,
      showTags: settings.current.showTags,
      orderBy: settings.current.orderBy,
      sortBy: settings.current.sortBy,
      singleClickAction: settings.current.singleClickAction,
      entrySize: settings.current.entrySize,
      thumbnailMode: settings.current.thumbnailMode,
      gridPageLimit: settings.current.gridPageLimit,
      maxVisibleTags: settings.current.maxVisibleTags,
      folderVizType: settings.current.folderVizType,
      calendarType: settings.current.calendarType,
      calendarGroupByDateTags: settings.current.calendarGroupByDateTags,
      calendarGroupByFolderName: settings.current.calendarGroupByFolderName,
      calendarGroupByLastModifiedDate:
        settings.current.calendarGroupByLastModifiedDate,
      calendarGroupByCreationDate: settings.current.calendarGroupByCreationDate,
      showFolderContent: settings.current.showFolderContent,
      layoutType: settings.current.layoutType,
      showSubFolderDetails: settings.current.showSubFolderDetails,
      filesLimit: settings.current.filesLimit,
      resetLocalSetting: resetLocalSetting,
      haveLocalSetting: haveLocalSetting,
      setSettings: setSettings,
      saveSettings: saveSettings,
    };
  }, [
    settings.current,
    savedSettings.current,
    currentDirectoryPath,
    directoryMeta,
  ]);

  return (
    <PerspectiveSettingsContext.Provider value={context}>
      {children}
    </PerspectiveSettingsContext.Provider>
  );
};
