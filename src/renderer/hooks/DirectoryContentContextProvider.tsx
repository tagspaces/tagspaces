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

import AppConfig from '-/AppConfig';
import LoadingLazy from '-/components/LoadingLazy';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useEditedEntryContext } from '-/hooks/useEditedEntryContext';
import { useEditedEntryMetaContext } from '-/hooks/useEditedEntryMetaContext';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import { useSelectedEntriesContext } from '-/hooks/useSelectedEntriesContext';
import { useSelectedEntriesRef } from '-/hooks/useSelectedEntriesRef';
import { getVisiblePerspectives, PerspectiveIDs } from '-/perspectives';
import { isUsable, resolvePerspective } from '-/perspectives/availability';
import { getBuiltInPerspectiveSettings } from '-/perspectives/defaultSettings';
import { Pro } from '-/pro';
import {
  actions as AppActions,
  AppDispatch,
  isOnline as getIsOnline,
} from '-/reducers/app';
import {
  actions as SettingsActions,
  getDefaultPerspective,
  getEnabledPerspectives,
  getShowSymbolicLinks,
  getShowUnixHiddenEntries,
  getTagDelimiter,
} from '-/reducers/settings';
import {
  cleanMetaData,
  instanceId,
  mergeByPath,
  mergeFsEntryMeta,
  resolveRelativePath,
  updateFsEntries,
} from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import { getS3HttpIssue, s3HttpBlockedKey } from '-/utils/localNetwork';
import { CommonLocation } from '-/utils/CommonLocation';
import { arrayBufferToDataURL, updateHistory } from '-/utils/dom';
import { isOfflineError } from '-/utils/OfflineError';
import { FolderLoad, loadFolder } from '-/utils/folderLoad';
import { createLatestGuard, NavToken } from '-/utils/latestGuard';
import { applyReloadedMeta } from '-/utils/reloadMeta';
import { runConcurrent } from '-/utils/runConcurrent';
import { findSelected } from '-/utils/selection';
import { makeCancelable } from '-/utils/useCancelablePerLocation';
import useFirstRender from '-/utils/useFirstRender';
import useBroadcastChannel from '-/utils/useBroadcastChannel';
import {
  cleanFrontDirSeparator,
  cleanTrailingDirSeparator,
  extractContainingDirectoryPath,
  extractParentDirectoryPath,
  extractTagsAsObjects,
  getMetaFileLocationForDir,
  getMetaFileLocationForFile,
  getThumbFileLocationForDirectory,
  getThumbFileLocationForFile,
  isMeta,
  extractFileName,
} from '@tagspaces/tagspaces-common/paths';
import { enhanceEntry, getUuid } from '@tagspaces/tagspaces-common/utils-io';
import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

/** Browsers send at most 6 requests at once to one host */
const MAX_REMOTE_META_REQUESTS = 6;
const MAX_LOCAL_META_REQUESTS = 50;

/** Whoever holds the link can see the thumbnail until it expires */
const THUMB_URL_VALID_SECONDS = 86400;

type MetaFiles = Map<string, { path: string; lmdt?: number }>;

type DirectoryContentContextData = {
  currentLocationPath: string;
  currentDirectoryEntries: TS.FileSystemEntry[];
  directoryMeta: TS.FileSystemEntryMeta;
  /**
   * @deprecated use currentDirectory instead
   */
  currentDirectoryPath: string;
  currentDirectory: TS.FileSystemEntry;
  /**
   * used for reorder files in KanBan
   */
  currentDirectoryFiles: TS.OrderVisibilitySettings[];
  /**
   * used for reorder dirs in KanBan
   */
  currentDirectoryDirs: TS.OrderVisibilitySettings[];
  //isMetaLoaded: boolean;
  //isMetaFolderExist: boolean;
  searchQuery: TS.SearchQuery;
  isSearchMode: boolean;
  sendDirMessage: (type: string, payload?: any) => void;
  isSearching: () => boolean;
  addDirectoryEntries: (entries: TS.FileSystemEntry[]) => void;
  //removeDirectoryEntries: (entryPaths: string[]) => void;
  //reflectRenameEntries: (paths: Array<string[]>) => Promise<boolean>;
  setSearchQuery: (sQuery: TS.SearchQuery) => void;
  loadParentDirectoryContent: () => void;
  loadDirectoryContent: (
    directoryPath: string,
    loadDirMeta?: boolean,
    showHiddenEntries?: boolean,
  ) => Promise<TS.FileSystemEntry[]>;
  enhanceDirectoryContent: (
    dirEntries,
    location: CommonLocation,
    showDirs?: boolean,
    limit?: number,
    getDirMeta?: boolean,
    generateThumbnails?: boolean,
  ) => any;
  openDirectory: (
    dirPath: string,
    showHiddenEntries?: boolean,
    location?: CommonLocation,
  ) => Promise<boolean>;
  openCurrentDirectory: (showHiddenEntries?: boolean) => Promise<boolean>;
  clearDirectoryContent: () => void;
  //perspective: TS.PerspectiveType;
  setManualDirectoryPerspective: (perspective: string, dir?: string) => void;
  setCurrentDirectoryColor: (color: string) => void;
  setCurrentDirectoryDirs: (dirs: TS.OrderVisibilitySettings[]) => void;
  getColumnsOfCurrentDirectory: (
    dirPath: string,
    locationID: string,
    withDefaults?: boolean,
  ) => TS.OrderVisibilitySettings[] | undefined;
  setCurrentDirectoryFiles: (files: TS.OrderVisibilitySettings[]) => void;
  updateCurrentDirEntry: (path: string, entry: TS.FileSystemEntry) => void;
  updateCurrentDirEntries: (
    dirEntries: TS.FileSystemEntry[],
    checkCurrentDir?: boolean,
  ) => void;
  //updateThumbnailUrl: (filePath: string, thumbUrl: string) => void;
  setDirectoryMeta: (meta: TS.FileSystemEntryMeta) => void;
  setSearchResults: (entries: TS.FileSystemEntry[]) => void;
  appendSearchResults: (entries: TS.FileSystemEntry[]) => void;
  enterSearchMode: () => void;
  exitSearchMode: (force?: boolean) => void;
  getDefaultPerspectiveSettings: (perspective: string) => TS.FolderSettings;
  currentPerspective: TS.PerspectiveType;
  getAllPropertiesPromise: (
    entryPath: string,
    locationID?: string,
    //useEncryption?: boolean,
  ) => Promise<TS.FileSystemEntry>;
  loadCurrentDirMeta: (
    directoryPath: string,
    dirEntries: TS.FileSystemEntry[],
    pageFiles?: TS.FileSystemEntry[],
    options?: {
      metaListing?: Promise<any[] | undefined>;
      signal?: AbortSignal;
      unread?: Set<string>;
    },
  ) => Promise<TS.FileSystemEntry[]>;
  takeMetaListing: (directoryPath: string) => Promise<any[] | undefined>;
  updateCurrentDirThumbs: (
    directoryPath: string,
    files: TS.FileSystemEntry[],
    signal?: AbortSignal,
  ) => Promise<void>;
  openIsTruncatedConfirmDialog: () => void;
  closeIsTruncatedConfirmDialog: () => void;
  setThumbnails: (
    fsEntries: TS.FileSystemEntry[],
  ) => Promise<TS.FileSystemEntry[]>;
  setThumbnail: (fsEntry: TS.FileSystemEntry) => Promise<TS.FileSystemEntry>;
  getMetaForEntry: (fsEntry: TS.FileSystemEntry) => Promise<TS.FileSystemEntry>;
  getEnhancedDir: (entry: TS.FileSystemEntry) => Promise<TS.FileSystemEntry>;
};

export const DirectoryContentContext =
  createContext<DirectoryContentContextData>({
    currentLocationPath: undefined,
    currentDirectoryEntries: [],
    directoryMeta: undefined,
    //currentDirectoryPerspective: undefined,
    currentDirectoryPath: undefined,
    currentDirectory: undefined,
    currentDirectoryFiles: [],
    currentDirectoryDirs: [],
    //isMetaLoaded: undefined,
    //isMetaFolderExist: false,
    searchQuery: {},
    isSearchMode: false,
    sendDirMessage: undefined,
    isSearching: undefined,
    addDirectoryEntries: undefined,
    //removeDirectoryEntries: undefined,
    //reflectRenameEntries: undefined,
    setSearchQuery: () => {},
    loadParentDirectoryContent: undefined,
    loadDirectoryContent: undefined,
    enhanceDirectoryContent: undefined,
    openDirectory: undefined,
    openCurrentDirectory: undefined,
    clearDirectoryContent: () => {},
    //perspective: undefined,
    setManualDirectoryPerspective: undefined,
    setCurrentDirectoryColor: () => {},
    setCurrentDirectoryDirs: () => {},
    getColumnsOfCurrentDirectory: () => undefined,
    setCurrentDirectoryFiles: () => {},
    updateCurrentDirEntry: () => {},
    updateCurrentDirEntries: () => {},
    //updateThumbnailUrl: () => {},
    setDirectoryMeta: () => {},
    setSearchResults: () => {},
    appendSearchResults: () => {},
    enterSearchMode: () => {},
    exitSearchMode: () => {},
    getDefaultPerspectiveSettings: undefined,
    currentPerspective: undefined,
    getAllPropertiesPromise: undefined,
    loadCurrentDirMeta: undefined,
    takeMetaListing: undefined,
    updateCurrentDirThumbs: undefined,
    openIsTruncatedConfirmDialog: undefined,
    closeIsTruncatedConfirmDialog: undefined,
    setThumbnails: undefined,
    setThumbnail: undefined,
    getMetaForEntry: undefined,
    getEnhancedDir: undefined,
  });

function normalizeDirPath(dirPath: string | undefined): string {
  return cleanTrailingDirSeparator(cleanFrontDirSeparator(dirPath ?? ''));
}

export type DirectoryContentContextProviderProps = {
  children: React.ReactNode;
};

const IsTruncatedConfirmDialog = React.lazy(
  () =>
    import(
      /* webpackChunkName: "IsTruncatedConfirmDialog" */ '../components/dialogs/IsTruncatedConfirmDialog'
    ),
);

export const DirectoryContentContextProvider = ({
  children,
}: DirectoryContentContextProviderProps) => {
  const dispatch: AppDispatch = useDispatch();
  const { t } = useTranslation();
  const {
    closeAllLocations,
    currentLocation,
    findLocation,
    skipInitialDirList,
    getLocationPath,
    changeLocation,
  } = useCurrentLocationContext();
  const { actions } = useEditedEntryContext();
  const { metaActions, setReflectMetaActions } = useEditedEntryMetaContext();
  const { showNotification, hideNotifications } = useNotificationContext();
  const { selectedEntries, setSelectedEntries } = useSelectedEntriesContext();
  const selectedEntriesRef = useSelectedEntriesRef();

  const currentLocationPath = useRef<string>('');
  //const useGenerateThumbnails = useSelector(getUseGenerateThumbnails);
  const showUnixHiddenEntries = useSelector(getShowUnixHiddenEntries);
  const showSymbolicLinks = useSelector(getShowSymbolicLinks);
  const defaultPerspective = useSelector(getDefaultPerspective);
  const enabledPerspectives: string[] = useSelector(getEnabledPerspectives);
  const tagDelimiter: string = useSelector(getTagDelimiter);
  const isOnline = useSelector(getIsOnline);

  const currentDirectoryEntries = useRef<TS.FileSystemEntry[]>([]);
  // Every load of a folder begins a new token, so a slow answer for a folder
  // opened earlier can never replace the folder opened last.
  const navigation = useRef(createLatestGuard());
  // .ts listing requested by the last navigation, see takeMetaListing
  const loadedMetaListing = useRef<
    | { path: string; locationID: string; listing: FolderLoad['metaListing'] }
    | undefined
  >(undefined);
  const searchQuery = useRef<TS.SearchQuery>({});
  const isSearchMode = useRef<boolean>(false);
  const manualPerspective = useRef<TS.PerspectiveType>('unspecified');
  const directoryMeta = useRef<TS.FileSystemEntryMeta>(getDefaultDirMeta());
  const open = useRef<boolean>(false);
  /**
   * isMetaLoaded boolean if thumbs and description from meta are loaded
   * is using why directoryMeta can be loaded but empty
   * undefined means no .ts folder exist
   */
  const isMetaLoaded = useRef<boolean>(undefined);
  //const isLoading = useRef<boolean>(false);
  //const isMetaFolderExist = useRef<boolean>(undefined);
  const currentDirectory = useRef<TS.FileSystemEntry>(undefined);
  // when thumbnails were replaced in this session, by file path
  const updatedThumbs = useRef(new Map<string, number>());
  const currentDirectoryFiles = useRef<TS.OrderVisibilitySettings[]>([]);
  const currentDirectoryDirs = useRef<TS.OrderVisibilitySettings[]>([]);
  const firstRender = useFirstRender();
  const [ignored, forceUpdate] = useReducer((x: number) => x + 1, 0, undefined);
  // Listen for messages from other instance
  const broadcast = useBroadcastChannel('ts-directory-channel', (action) => {
    if (AppConfig.isElectron && instanceId !== action.uuid) {
      if (action.type === 'moveFiles') {
        const filePaths = action.payload as string[];
        setCurrentDirectoryEntries(
          currentDirectoryEntries.current.filter(
            (entry) => !filePaths.includes(entry.path),
          ),
        );
        //openDirectory(currentDirectoryPath.current);
      }
    }
  });

  const defaultColumnsToShow = 3; //KanBan

  useEffect(() => {
    if (AppConfig.isElectron) {
      window.electronIO.ipcRenderer.on('cmd', (arg) => {
        if (arg === 'open-search') {
          setSearchQuery({ textQuery: '' });
        } else if (arg === 'exit-fullscreen') {
          try {
            if (document.fullscreenElement) {
              document.exitFullscreen();
            }
          } catch (e) {
            console.log('Failed to exit fullscreen mode:', e);
          }
        } else if (arg === 'set-zoom-reset-app') {
          dispatch(SettingsActions.setZoomResetApp());
        } else if (arg === 'set-zoom-in-app') {
          dispatch(SettingsActions.setZoomInApp());
        } else if (arg === 'set-zoom-out-app') {
          dispatch(SettingsActions.setZoomOutApp());
        }
      });

      return () => {
        if (window.electronIO.ipcRenderer) {
          window.electronIO.ipcRenderer.removeAllListeners('cmd');
        }
      };
    }
  }, []);

  useEffect(() => {
    if (!currentLocation) {
      navigation.current.cancel('closed');
      currentLocationPath.current = '';
      clearDirectoryContent();
      exitSearchMode();
      return;
    }
    // A folder of the previous location may still be loading. With
    // skipInitialDirList openDirectory switched the location itself, and the
    // running navigation is the one to keep.
    if (!skipInitialDirList) {
      navigation.current.cancel();
    }
    // The navigation guard covers openDirectory, this flag covers the time
    // until getLocationPath has settled.
    let cancelled = false;
    getLocationPath(currentLocation).then((locationPath) => {
      if (cancelled) return;
      currentLocationPath.current = locationPath;
      if (skipInitialDirList) {
        forceUpdate(); // for the users of currentLocationPath
        return;
      }
      openDirectory(locationPath)
        .then((success) => {
          if (cancelled) return success;
          manualPerspective.current = 'unspecified';
          return success;
        })
        .catch((ex) => {
          if (cancelled) return;
          console.log('Error openDirectory:', ex);
          // saved by an earlier version or imported, see CommonLocation
          if (
            currentLocation.haveObjectStoreSupport() &&
            getS3HttpIssue(currentLocation.endpointURL) === 'blocked'
          ) {
            showNotification(t(s3HttpBlockedKey), 'error', false);
          }
        });
    });
    return () => {
      cancelled = true;
    };
  }, [currentLocation]);

  // When the device transitions to offline, abort any in-flight directory
  // listing so the user doesn't sit through the AWS SDK timeout. Per the V1
  // plan, only listings subscribe to this signal — in-flight saves keep
  // running (S3 PutObject is atomic; cancelling defensively could discard
  // work that the SDK's internal retry would have committed).
  const wasOnline = useRef<boolean>(isOnline);
  useEffect(() => {
    if (wasOnline.current && !isOnline) {
      // Only abort when the current location is remote — local listings
      // don't care about network state.
      if (
        currentLocation &&
        (currentLocation.haveObjectStoreSupport() ||
          currentLocation.haveWebDavSupport())
      ) {
        navigation.current.cancel('offline');
      }
    }
    wasOnline.current = isOnline;
  }, [isOnline, currentLocation]);

  useEffect(() => {
    return () => navigation.current.cancel();
  }, []);

  useEffect(() => {
    if (!firstRender && metaActions && metaActions.length > 0) {
      for (const action of metaActions) {
        if (
          action.entry &&
          cleanTrailingDirSeparator(currentDirectory.current?.path) ===
            cleanTrailingDirSeparator(action.entry.path)
        ) {
          if (action.action === 'perspectiveChange') {
            if (action.entry.meta.perspective !== undefined) {
              manualPerspective.current =
                action.entry.meta.perspective === PerspectiveIDs.UNSPECIFIED
                  ? defaultPerspective
                  : action.entry.meta.perspective;
              setDirectoryMeta(action.entry.meta);
            }
            //setManualDirectoryPerspective(action.entry.meta.perspective);
          } else if (
            action.action === 'bgdColorChange' ||
            action.action === 'thumbChange' ||
            action.action === 'bgdImgChange' ||
            action.action === 'descriptionChange'
          ) {
            directoryMeta.current = { ...action.entry.meta };
            forceUpdate();
          }
        }
      }
    }
  }, [metaActions]);

  useEffect(() => {
    if (!firstRender) {
      reflectActions(actions)
        .then(() => {
          reflectSelection(actions);
        })
        .catch(console.error);
    }
  }, [actions]);

  function sendDirMessage(type: string, payload?: any) {
    broadcast({ uuid: instanceId, type, payload });
  }

  const reflectActions = async (actions) => {
    if (actions && actions.length > 0) {
      let updateEntries = undefined;
      for (const action of actions) {
        const pathParts = action.entry?.path?.split(
          currentLocation.getDirSeparator(),
        );
        if (
          updateEntries === undefined &&
          pathParts.includes(AppConfig.metaFolder)
        ) {
          // skip metaFolder changes
          updateEntries = false;
        } else {
          updateEntries = true;
        }
        if (action.action === 'add') {
          await reflectAddAction(action.entry);
        } else if (action.action === 'delete') {
          reflectDeleteAction(action.entry);
          /// RENAME
        } else if (action.action === 'update') {
          let index = currentDirectoryEntries.current.findIndex(
            (e) =>
              cleanTrailingDirSeparator(cleanFrontDirSeparator(e.path)) ===
              cleanTrailingDirSeparator(
                cleanFrontDirSeparator(action.oldEntryPath),
              ),
          );
          if (index !== -1) {
            const merged = {
              ...currentDirectoryEntries.current[index],
              ...action.entry,
            };
            // The old entry's parsedNameTags would be stale after a rename
            // (filename-tag add/remove). Always recompute on update — the
            // shallow merge above would otherwise carry the old value forward
            // because action.entry doesn't include parsedNameTags.
            refreshParsedNameTags(merged);
            currentDirectoryEntries.current[index] = merged;
          }
          if (
            action.entry &&
            cleanTrailingDirSeparator(currentDirectory.current?.path) ===
              cleanTrailingDirSeparator(action.entry.path)
          ) {
            directoryMeta.current = {
              ...directoryMeta.current,
              ...action.entry.meta,
              tags: action.entry.meta?.tags || [],
            };
          }
        } else if (action.action === 'move') {
          await reflectAddAction(action.entry);
          reflectDeleteAction(
            currentLocation.toFsEntry(action.oldEntryPath, action.entry.isFile),
          );
        }
      }
      if (updateEntries) {
        // create a shallow copy to publish changes
        currentDirectoryEntries.current = [...currentDirectoryEntries.current];
        forceUpdate();
      }
    }
  };

  function reflectSelection(actions: TS.EditAction[]) {
    let updated = false;
    if (actions && actions.length > 0) {
      let selected = [...selectedEntries];
      for (const action of actions) {
        if (
          action.source !== 'fsWatcher' &&
          action.source !== 'upload' &&
          action.source !== 'thumbgen' &&
          action.entry &&
          !isMeta(action.entry.path)
        ) {
          if (action.action === 'add') {
            if (
              currentDirectoryEntries.current.some(
                (entry) => entry.path === action.entry.path,
              ) &&
              !action.skipSelection
            ) {
              selected = [action.entry];
              updated = true;
            }
          } else if (action.action === 'delete') {
            let index = selectedEntries.findIndex(
              (e) => e.path === action.entry.path,
            );
            if (index !== -1) {
              selected.splice(index, 1);
              updated = true;
            }
          } else if (action.action === 'update') {
            let index = selectedEntries.findIndex(
              (e) => e.path === action.oldEntryPath,
            );
            if (index !== -1) {
              selected[index] = action.entry;
              updated = true;
            }
          }
        }
      }
      if (updated) {
        setSelectedEntries([]);
        setSelectedEntries(selected);
      }
    }
  }

  function setThumbUrl(loc, fsEntry): Promise<TS.FileSystemEntry | undefined> {
    if (loc) {
      return loc
        .getThumbPath(fsEntry.meta.thumbPath, fsEntry.meta.lastUpdated)
        .then((tmbPath) => {
          if (tmbPath !== fsEntry.meta.thumbPath) {
            //thumbPath.current) {
            const meta = { ...fsEntry.meta, thumbPath: tmbPath };
            return { ...fsEntry, meta };
          }
        });
    }
    return Promise.resolve(undefined);
  }

  async function setThumbnails(
    fsEntries: TS.FileSystemEntry[],
  ): Promise<TS.FileSystemEntry[]> {
    const promises = fsEntries.map((fsEntry) =>
      setThumbnail(fsEntry).then((entry) => {
        if (entry !== undefined) {
          return entry;
        }
        return fsEntry;
      }),
    );
    const updated = await Promise.all(promises);
    return updated;
  }

  function setThumbnail(
    fsEntry: TS.FileSystemEntry,
  ): Promise<TS.FileSystemEntry | undefined> {
    const loc = findLocation(fsEntry.locationID);
    if (loc && fsEntry.meta) {
      if (fsEntry.meta.thumbPath) {
        if (loc.encryptionKey) {
          let thumbFilePath = getThumbFileLocationForFile(
            fsEntry.path,
            loc.getDirSeparator(),
            false,
          );
          return loc
            .getFileContentPromise(thumbFilePath, 'arraybuffer')
            .then((arrayBuffer) => {
              if (arrayBuffer) {
                return arrayBufferToDataURL(arrayBuffer, 'image/jpeg').then(
                  (dataURL) => {
                    const meta = { ...fsEntry.meta, thumbPath: dataURL };
                    return { ...fsEntry, meta };
                  },
                );
              } else if (arrayBuffer === undefined) {
                return setThumbUrl(loc, fsEntry);
              }
              return undefined;
            });
        } else {
          return setThumbUrl(loc, fsEntry);
        }
      }
    }
    return Promise.resolve(undefined);
  }

  async function reflectAddAction(entry: TS.FileSystemEntry) {
    const entryExist = currentDirectoryEntries.current.some(
      (e) => e.path === entry.path,
    );
    if (entryExist) {
      currentDirectoryEntries.current = currentDirectoryEntries.current.map(
        (e) => (e.path === entry.path ? entry : e),
      );
    } else {
      const dirPath = extractContainingDirectoryPath(
        entry.path,
        currentLocation?.getDirSeparator(),
      );
      if (
        cleanTrailingDirSeparator(
          cleanFrontDirSeparator(currentDirectory.current?.path),
        ) === cleanTrailingDirSeparator(cleanFrontDirSeparator(dirPath))
      ) {
        currentDirectoryEntries.current.push(entry);
      }
    }
  }

  function reflectDeleteAction(entry: TS.FileSystemEntry) {
    if (!entry.isFile) {
      if (entry.path === currentDirectory.current?.path) {
        loadParentDirectoryContent();
        return;
      }
    }
    let index = currentDirectoryEntries.current.findIndex(
      (e) =>
        cleanTrailingDirSeparator(cleanFrontDirSeparator(e.path)) ===
        cleanTrailingDirSeparator(cleanFrontDirSeparator(entry.path)),
    );
    if (index !== -1) {
      currentDirectoryEntries.current.splice(index, 1);
    }
  }

  /**
   * Has no perspectiveSettings: they would count as custom settings of the
   * folder and hide the default options chosen by the user.
   */
  function getDefaultDirMeta(): TS.FileSystemEntryMeta {
    return { id: getUuid() };
  }

  // Parse filename-encoded tags once per entry at load time. Cells used to
  // call extractTagsAsObjects() in their render path; doing it here means
  // 100 rendered cells skip 100 regex passes per re-render cycle.
  function parseEntryNameTags(entry: TS.FileSystemEntry): TS.Tag[] {
    if (!entry.isFile) return [];
    const loc = entry.locationID ? findLocation(entry.locationID) : undefined;
    const dirSep = loc?.getDirSeparator() ?? AppConfig.dirSeparator;
    try {
      return extractTagsAsObjects(entry.name, tagDelimiter, dirSep);
    } catch {
      return [];
    }
  }

  // Set/refresh parsedNameTags on a single entry. Always recomputes — used
  // when an entry's `name` may have changed (rename / filename-tag update),
  // where caching the old value would be stale.
  function refreshParsedNameTags(entry: TS.FileSystemEntry): void {
    if (!entry) return;
    entry.parsedNameTags = parseEntryNameTags(entry);
  }

  // Enrich an array of entries with parsedNameTags (only computes for entries
  // that don't have it yet — keep existing values untouched).
  function ensureParsedNameTags(
    dirEntries: TS.FileSystemEntry[],
  ): TS.FileSystemEntry[] {
    if (!dirEntries || dirEntries.length === 0) return dirEntries;
    for (const entry of dirEntries) {
      if (!entry || entry.parsedNameTags !== undefined) continue;
      entry.parsedNameTags = parseEntryNameTags(entry);
    }
    return dirEntries;
  }

  /**
   * Layer the previously-loaded sidecar meta (tags, color, description,
   * thumbnail) of surviving entries onto a fresh directory listing, matched by
   * path. The fresh entry keeps its own identity/size/timestamps; the
   * previously-displayed meta wins so the visible state (and crucially the
   * thumbnail's `thumbPath`/`lastUpdated` cache-bust key) does not change at
   * this stage — loadCurrentDirMeta re-resolves the authoritative meta right
   * afterwards. New files stay bare and removed files drop out (membership
   * follows the fresh listing). Used to avoid a flash where that meta (and the
   * thumbnails) briefly disappears when reloading the directory already on
   * screen.
   */
  function carryForwardMeta(
    freshEntries: TS.FileSystemEntry[],
    prevEntries: TS.FileSystemEntry[],
  ): TS.FileSystemEntry[] {
    if (!prevEntries || prevEntries.length === 0) {
      return freshEntries;
    }
    const prevByPath = new Map(prevEntries.map((e) => [e.path, e]));
    return freshEntries.map((e) => {
      const prev = prevByPath.get(e.path);
      if (prev && prev.meta) {
        return { ...e, meta: { ...(e.meta || {}), ...prev.meta } };
      }
      return e;
    });
  }

  function setCurrentDirectoryEntries(dirEntries: TS.FileSystemEntry[]) {
    if (dirEntries && dirEntries.length > 0) {
      currentDirectoryEntries.current = ensureParsedNameTags(dirEntries);
      forceUpdate();
    } else if (currentDirectoryEntries.current.length > 0) {
      currentDirectoryEntries.current = [];
      forceUpdate();
    }
  }

  function exitSearchMode(force = true) {
    isSearchMode.current = false;
    dispatch(AppActions.setSearchFilter(undefined));
    if (force) {
      searchQuery.current = {};
    }
    forceUpdate();
  }

  function enterSearchMode() {
    searchQuery.current = {};
    if (!isSearchMode.current) {
      isSearchMode.current = true;
      forceUpdate();
    }
  }

  function setSearchResults(searchResults: TS.FileSystemEntry[]) {
    if (isSearchMode.current) {
      setCurrentDirectoryEntries(searchResults);
    }
  }

  function appendSearchResults(searchResults: TS.FileSystemEntry[]) {
    const newSearchResults = searchResults.filter(
      (result) =>
        !currentDirectoryEntries.current.some(
          (entry) => entry.path === result.path,
        ),
    );
    if (newSearchResults.length > 0) {
      setSearchResults([
        ...currentDirectoryEntries.current,
        ...newSearchResults,
      ]);
    }
  }

  function loadParentDirectoryContent() {
    if (isSearchMode.current) {
      exitSearchMode();
      return openCurrentDirectory();
    }

    if (currentDirectory.current !== undefined) {
      const loc = findLocation(currentDirectory.current.locationID);

      if (loc) {
        const parentDirectory = extractParentDirectoryPath(
          currentDirectory.current.path,
        );
        resolveRelativePath(loc.path).then((locationPath) => {
          const normalizedLocationPath = cleanFrontDirSeparator(
            cleanTrailingDirSeparator(locationPath),
          );
          const normalizedParentDir = cleanFrontDirSeparator(parentDirectory);
          if (
            !normalizedLocationPath ||
            normalizedParentDir.startsWith(normalizedLocationPath)
          ) {
            //limit opening only from location
            return openDirectory(parentDirectory, undefined, loc);
          } else {
            // don't open dirs parent to location
            showNotification(t('core:parentDirNotInLocation'), 'warning', true);
          }
        });
      }
    } else {
      showNotification(t('core:firstOpenaFolder'), 'warning', true);
    }
  }

  function updateCurrentDirEntry(path: string, entry: any) {
    if (path === currentDirectory.current?.path) {
      directoryMeta.current = directoryMeta.current
        ? { ...directoryMeta.current, ...entry }
        : entry;
    }
    const entryUpdated = { ...entry, ...(!entry.path && { path: path }) };

    setCurrentDirectoryEntries(
      updateFsEntries(currentDirectoryEntries.current, [entryUpdated]),
    );
  }

  /*const getMergedEntries = (entries1, entries2) => {
    if (entries1 && entries1.length > 0) {
      return entries1.map((currentEntry) => {
        const updatedEntries = entries2.filter(
          (newEntry) => newEntry && newEntry.path === currentEntry.path,
        );
        if (updatedEntries && updatedEntries.length > 0) {
          const updatedEntry = updatedEntries.reduce(
            (prevValue, currentValue) =>
              merge(currentValue, prevValue) as TS.FileSystemEntry,
          );
          return merge(updatedEntry, { ...currentEntry, tags: [] });
        }
        return currentEntry;
      });
    }
    return entries2;
  };*/

  function updateCurrentDirEntries(
    dirEntries: TS.FileSystemEntry[],
    checkCurrentDir = true,
  ) {
    if (dirEntries) {
      //const entries = dirEntries.filter((e) => e !== undefined);
      const isNotFromCurrentDir =
        checkCurrentDir &&
        dirEntries.some(
          (e) =>
            !cleanFrontDirSeparator(e.path).startsWith(
              cleanFrontDirSeparator(currentDirectory.current?.path),
            ),
        );
      if (
        dirEntries.length > 0 &&
        !isNotFromCurrentDir //entries[0].path.startsWith(currentDirectoryPath.current)
      ) {
        if (
          currentDirectoryEntries.current &&
          currentDirectoryEntries.current.length > 0
        ) {
          setCurrentDirectoryEntries(
            mergeByPath(dirEntries, currentDirectoryEntries.current),
          );
          /* currentDirectoryEntries.current.map((e) => {
            const eUpdated = entries.filter((u) => u.path === e.path);
            if (eUpdated.length > 0) {
              const mergedMeta = eUpdated.reduce((merged, obj) => {
                return { ...merged, ...obj.meta };
              }, {});
              return { ...e, meta: { ...e.meta, ...mergedMeta } };
            }
            return e;
            })
          ); */
        } else {
          setCurrentDirectoryEntries(dirEntries);
        }
      }
    }
  }

  function getDefaultColumnsToShow(
    entries: TS.FileSystemEntry[],
  ): TS.OrderVisibilitySettings[] {
    return entries
      .filter((entry) => entry && !entry.isFile)
      .slice(0, defaultColumnsToShow)
      .map((dir) => ({
        uuid: dir.uuid,
        name: dir.name,
      }));
  }

  /**
   * Loads and shows a directory. All state of the current directory changes in
   * one step at the end, and only if no newer navigation has begun meanwhile.
   * @returns undefined if nothing is shown, because the directory cannot be
   * listed or the navigation is outdated
   */
  async function loadMetaDirectoryContent(
    directoryPath: string,
    location: CommonLocation,
    nav: NavToken,
    showHiddenEntries: boolean | undefined = undefined,
    reloadMeta = false,
  ): Promise<TS.FileSystemEntry[] | undefined> {
    const loadMeta = !isMeta(directoryPath);
    const loaded = await listDirectory(directoryPath, location, nav, loadMeta);
    if (!loaded || !nav.isCurrent()) {
      return undefined;
    }
    if (!loaded.exists) {
      return handleMissingDirectory(directoryPath, location, nav);
    }

    // until the .ts folder is listed, a reload keeps the thumbnail on screen
    const oldThumbPath = reloadMeta
      ? directoryMeta.current?.thumbPath
      : undefined;
    const entries = applyLoadedDirectory(
      directoryPath,
      loaded.entries,
      location,
      showHiddenEntries,
    );
    // selectedEntries is the selection from when the loading started, it ends
    // here. Entries selected since then stay selected if they are still listed.
    // All others have to go: they would not be visible as selected, but the
    // next delete or move would still include them.
    const stillSelected =
      selectedEntries.length > 0
        ? []
        : findSelected(entries, selectedEntriesRef.current);
    setSelectedEntries([]); // the same paths alone are not seen as a change
    setSelectedEntries(stillSelected);
    if (loadMeta) {
      applyDirectoryMeta(
        oldThumbPath
          ? { id: '', ...loaded.meta, thumbPath: oldThumbPath }
          : loaded.meta,
        entries,
      );
      updateDirectoryThumb(directoryPath, location, nav, loaded);
    }
    loadedMetaListing.current = {
      path: directoryPath,
      locationID: location.uuid,
      listing: loaded.metaListing,
    };
    // On a reload of the directory that's already on screen, keep the
    // already-loaded sidecar meta of surviving entries so it doesn't flash away
    // before loadCurrentDirMeta re-resolves it. loadCurrentDirMeta still runs
    // afterwards and its on-disk meta replaces this one, see applyReloadedMeta.
    setCurrentDirectoryEntries(
      reloadMeta
        ? carryForwardMeta(entries, currentDirectoryEntries.current)
        : entries,
    );

    return entries;
  }

  /**
   * The folder on screen stays, but a location which is not on screen yet has
   * nothing to show. Its root folder is opened instead, e.g. if the folder
   * opened last was deleted before a restart.
   */
  async function handleMissingDirectory(
    directoryPath: string,
    location: CommonLocation,
    nav: NavToken,
  ): Promise<TS.FileSystemEntry[] | undefined> {
    const locationPath = await getLocationPath(location);
    if (!nav.isCurrent()) {
      return undefined;
    }
    const isLocationRoot =
      normalizeDirPath(directoryPath) === normalizeDirPath(locationPath);
    const isOnScreen = currentDirectory.current?.locationID === location.uuid;
    const entries =
      isLocationRoot || isOnScreen
        ? undefined
        : await loadMetaDirectoryContent(locationPath, location, nav);
    if (nav.isCurrent()) {
      if (!entries) {
        hideNotifications(['error']); // the loading message
      }
      showNotification(
        t('core:noFileFolderFound') + ': ' + directoryPath,
        'warning',
        true,
      );
    }
    return entries;
  }

  /** Shows the folder thumbnail once the content of the .ts folder is known. */
  async function updateDirectoryThumb(
    directoryPath: string,
    location: CommonLocation,
    nav: NavToken,
    { meta, metaListing }: FolderLoad,
  ) {
    const listing = await metaListing;
    if (!listing) {
      return;
    }
    const thumbPath =
      (await getDirThumbPath(directoryPath, location, listing)) ??
      meta?.thumbPath;
    if (nav.isCurrent() && directoryMeta.current?.thumbPath !== thumbPath) {
      directoryMeta.current = { ...directoryMeta.current, thumbPath };
      forceUpdate();
    }
  }

  /** @returns undefined if there is no thumbnail in the listed .ts folder */
  async function getDirThumbPath(
    dirPath: string,
    location: CommonLocation,
    metaListing: any[],
  ): Promise<string | undefined> {
    const thumbDirPath = getThumbFileLocationForDirectory(
      dirPath,
      location.getDirSeparator(),
    );
    const thumbFile = metaListing.find((metaFile) =>
      thumbDirPath.endsWith(metaFile.path),
    );
    return thumbFile
      ? location.getThumbPath(thumbDirPath, thumbFile.lmdt)
      : undefined;
  }

  function applyDirectoryMeta(
    meta: TS.FileSystemEntryMeta | undefined,
    entries: TS.FileSystemEntry[],
  ) {
    if (meta?.id) {
      directoryMeta.current = meta;
      currentDirectoryDirs.current = meta.customOrder?.folders || [];
      currentDirectoryFiles.current = meta.customOrder?.files || [];
      return;
    }
    // Set default directory metadata, in memory only. Opening a folder must
    // never write: the metadata may exist but be unreadable at the moment.
    // saveMetaDataPromise creates the meta file on the first real edit.
    // Without a meta file, meta is undefined or holds only the folder thumbnail.
    // add defaultColumnsToShow for KanBan
    const folders =
      meta?.customOrder?.folders ?? getDefaultColumnsToShow(entries);
    currentDirectoryDirs.current = folders;
    currentDirectoryFiles.current = meta?.customOrder?.files ?? [];
    const defaults = cleanMetaData(
      mergeFsEntryMeta({ ...getDefaultDirMeta(), customOrder: { folders } }),
    );
    directoryMeta.current = {
      ...defaults,
      ...meta,
      id: defaults.id,
      customOrder: { ...meta?.customOrder, folders },
    };
  }

  /**
   * @deprecated for loadDirMeta=true use loadMetaDirectoryContent instead
   * @param directoryPath
   * @param loadDirMeta
   * @param showHiddenEntries
   */
  async function loadDirectoryContent(
    directoryPath: string,
    loadDirMeta = false,
    showHiddenEntries = undefined,
  ): Promise<TS.FileSystemEntry[]> {
    if (selectedEntries.length > 0) {
      setSelectedEntries([]);
    }
    const nav = navigation.current.begin();
    try {
      const meta = loadDirMeta
        ? await makeCancelable(
            getDirMeta(directoryPath, currentLocation),
            nav.signal,
          )
        : undefined;
      const loaded = await listDirectory(
        directoryPath,
        currentLocation,
        nav,
        false,
      );
      if (!loaded || !nav.isCurrent()) {
        return [];
      }
      if (!loadDirMeta) {
        isMetaLoaded.current = false;
      }
      directoryMeta.current = meta || getDefaultDirMeta();
      const entries = applyLoadedDirectory(
        directoryPath,
        loaded.entries,
        currentLocation,
        showHiddenEntries,
      );
      setCurrentDirectoryEntries(entries);
      return entries;
    } catch (e) {
      if (nav.signal.aborted) {
        handleCancelledNavigation(nav);
        return [];
      }
      throw e;
    }
  }

  /**
   * Loads a directory without changing the state of the current directory.
   * @returns undefined if the listing failed, the user is already notified
   */
  async function listDirectory(
    directoryPath: string,
    location: CommonLocation,
    nav: NavToken,
    loadMeta: boolean,
  ): Promise<FolderLoad | undefined> {
    showNotification(t('core:loading'), 'info', false);

    const resultsLimit = {
      maxLoops: location?.maxLoops ?? AppConfig.maxLoops,
      IsTruncated: false,
    };

    try {
      const loaded = await makeCancelable(
        loadFolder(location, directoryPath, resultsLimit, loadMeta),
        nav.signal,
      );
      if (resultsLimit.IsTruncated && nav.isCurrent()) {
        openIsTruncatedConfirmDialog();
      }
      return loaded;
    } catch (error) {
      if (nav.signal.aborted) {
        throw error;
      }
      loadDirectoryFailure(directoryPath, location, error);
      return undefined;
    }
  }

  function handleCancelledNavigation(nav: NavToken) {
    if (nav.signal.reason === 'offline') {
      // surface it explicitly, otherwise the user just sees that nothing happens
      showNotification(t('core:offlineLocationUnavailable'), 'warning', true);
    } else if (nav.signal.reason === 'closed') {
      // no newer navigation follows that would replace the loading message
      hideNotifications(['error']);
    }
  }

  function clearDirectoryContent() {
    currentDirectory.current = undefined;
    setCurrentDirectoryEntries([]);
  }

  function openCurrentDirectory(
    showHiddenEntries = undefined,
  ): Promise<boolean> {
    if (currentDirectory.current !== undefined) {
      return openDirectory(currentDirectory.current.path, showHiddenEntries);
    }
    return Promise.resolve(false);
  }

  function openDirectory(
    dirPath: string,
    showHiddenEntries = undefined,
    location: CommonLocation = undefined,
  ): Promise<boolean> {
    if (dirPath !== undefined) {
      manualPerspective.current = 'unspecified';
      /*if (
        location &&
        currentLocation &&
        currentLocation.type !== location.type
      ) {*/
      changeLocation(location, true);
      const cLocation = location || findLocation();
      if (cLocation) {
        const nav = navigation.current.begin();
        return showDirectory(dirPath, cLocation, nav, showHiddenEntries).catch(
          (e) => {
            if (nav.signal.aborted) {
              handleCancelledNavigation(nav);
              return false;
            }
            throw e;
          },
        );
      }
    }
    return Promise.resolve(false);
  }

  async function showDirectory(
    dirPath: string,
    location: CommonLocation,
    nav: NavToken,
    showHiddenEntries = undefined,
  ): Promise<boolean> {
    // the root folders of two S3 locations can have the same path
    const reloadMeta =
      currentDirectory.current?.locationID === location.uuid &&
      cleanTrailingDirSeparator(currentDirectory.current?.path) ===
        cleanTrailingDirSeparator(dirPath);
    const dirEntries = await loadMetaDirectoryContent(
      dirPath,
      location,
      nav,
      showHiddenEntries,
      reloadMeta,
    );
    if (!dirEntries) {
      return false;
    }
    if (reloadMeta) {
      // load meta files (reload of the same directory is not handled from ThumbGenerationContextProvider)
      const carriedMeta = new Map(
        currentDirectoryEntries.current.map((e) => [e.path, e.meta]),
      );
      const unread = new Set<string>();
      const entries = await makeCancelable(
        loadCurrentDirMeta(dirPath, dirEntries, undefined, {
          metaListing: loadedMetaListing.current?.listing,
          signal: nav.signal,
          unread,
        }),
        nav.signal,
      );
      setCurrentDirectoryEntries(
        applyReloadedMeta(
          currentDirectoryEntries.current,
          entries,
          carriedMeta,
          unread,
        ),
      );
    }
    setReflectMetaActions({
      action: 'thumbGenerate',
    });
    return true;
  }

  /** Makes a listed directory the current one. */
  function applyLoadedDirectory(
    directoryPath: string,
    dirEntries: TS.FileSystemEntry[],
    location: CommonLocation,
    showHiddenEntries = undefined,
  ): TS.FileSystemEntry[] {
    hideNotifications(['error']);

    if (isSearchMode.current) {
      isSearchMode.current = false;
      dispatch(AppActions.setSearchFilter(undefined));
    }

    const directoryContent = enhanceDirectoryContent(
      dirEntries,
      location,
      true,
      undefined,
      showHiddenEntries,
    );

    //setCurrentDirectoryEntries(directoryContent);
    currentDirectory.current = location.toFsEntry(
      cleanTrailingDirSeparator(directoryPath),
      false,
    );
    resolveRelativePath(location.path).then((locationPath) => {
      updateHistory(location.uuid, locationPath, directoryPath); //currentLocationPath.current
    });
    return directoryContent;
  }

  function loadDirectoryFailure(
    directoryPath: string,
    location: CommonLocation,
    error?: any,
  ) {
    console.log('Error loading directory: ', error);
    hideNotifications(['error']); // the loading message

    // OfflineError: don't close locations — they'll be usable again when the
    // device reconnects. Show a clear offline-specific message instead.
    if (isOfflineError(error)) {
      showNotification(t('core:offlineLocationUnavailable'), 'warning', true);
      return;
    }

    showNotification(
      t('core:errorLoadingFolder') + ': ' + (error?.message ?? error),
      'warning',
      false,
    );
    // The folder on screen stays usable if only a subfolder cannot be listed.
    getLocationPath(location).then((locationPath) => {
      const isLocationRoot =
        normalizeDirPath(directoryPath) === normalizeDirPath(locationPath);
      const isOnScreen = currentDirectory.current?.locationID === location.uuid;
      if (isLocationRoot || !isOnScreen) {
        closeAllLocations();
      }
    });
  }

  function setCurrentDirectoryColor(color: string) {
    if (directoryMeta) {
      directoryMeta.current.color = color;
    }
  }

  function enhanceDirectoryContent(
    dirEntries: TS.FileSystemEntry[],
    location: CommonLocation,
    showDirs = true,
    limit = undefined,
    showHiddenEntries = undefined,
  ): TS.FileSystemEntry[] {
    const directoryContent: TS.FileSystemEntry[] = [];
    const showHidden =
      showHiddenEntries !== undefined
        ? showHiddenEntries
        : showUnixHiddenEntries;

    dirEntries.forEach((entry) => {
      if (!showHidden && entry.name.startsWith('.')) {
        return;
      }

      if (!showSymbolicLinks && entry.isSymbolicLink) {
        return;
      }

      if (!showDirs && !entry.isFile) {
        return;
      }

      if (limit !== undefined && directoryContent.length >= limit) {
        return;
      }

      const enhancedEntry: TS.FileSystemEntry = enhanceEntry(
        entry,
        tagDelimiter,
        location?.getDirSeparator(),
      );
      directoryContent.push({
        ...enhancedEntry,
        locationID: location.uuid,
      });
    });

    return directoryContent;
  }

  function isSearching(): boolean {
    return Object.keys(searchQuery.current).length > 0;
  }

  const currentPerspective: TS.PerspectiveType = useMemo(() => {
    // The preference of the folder is left untouched: if its perspective is
    // enabled again, the folder reverts to it.
    const wanted =
      manualPerspective.current === 'unspecified'
        ? directoryMeta.current?.perspective
        : manualPerspective.current;
    const usable = getVisiblePerspectives(
      enabledPerspectives,
      false,
      Pro,
    ).filter((p) => isUsable(p, !!Pro));
    return resolvePerspective(
      wanted,
      defaultPerspective,
      usable,
    ) as TS.PerspectiveType;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ignored, defaultPerspective, enabledPerspectives]);

  function setManualDirectoryPerspective(
    perspective: TS.PerspectiveType,
    directory: string = undefined,
  ) {
    const shown =
      perspective === PerspectiveIDs.UNSPECIFIED
        ? defaultPerspective
        : perspective;
    manualPerspective.current = shown;
    // Not after reading the properties: S3 can be slow or not reachable
    forceUpdate();
    getAllPropertiesPromise(
      directory ? directory : currentDirectory.current?.path,
    )
      .then((entry: TS.FileSystemEntry) => {
        if (manualPerspective.current !== shown) {
          // another perspective or folder was opened in the meantime
          return;
        }
        const action: TS.EditMetaAction = {
          action: 'perspectiveChange',
          entry: {
            ...entry,
            meta: { ...(entry.meta && entry.meta), perspective },
          },
        };
        setReflectMetaActions(action);
      })
      .catch((error) => {
        console.log('Error getting properties for entry: ' + directory, error);
      });
  }

  function setCurrentDirectoryDirs(dirs: TS.OrderVisibilitySettings[]) {
    currentDirectoryDirs.current = dirs;
    forceUpdate();
  }

  /**
   * The KanBan columns picked or loaded when the current directory was opened.
   * @param withDefaults if there are none, return those shown instead
   * @returns undefined if dirPath is not the current directory
   */
  function getColumnsOfCurrentDirectory(
    dirPath: string,
    locationID: string,
    withDefaults = false,
  ): TS.OrderVisibilitySettings[] | undefined {
    if (
      !currentDirectory.current ||
      currentDirectory.current.locationID !== locationID ||
      normalizeDirPath(currentDirectory.current.path) !==
        normalizeDirPath(dirPath)
    ) {
      return undefined;
    }
    if (
      currentDirectoryDirs.current?.length > 0 ||
      !withDefaults ||
      isSearchMode.current
    ) {
      return currentDirectoryDirs.current;
    }
    // these are on screen, see currentDirectoryDirs in the context
    return getDefaultColumnsToShow(currentDirectoryEntries.current);
  }

  function setCurrentDirectoryFiles(files: TS.OrderVisibilitySettings[]) {
    currentDirectoryFiles.current = files;
    forceUpdate();
  }

  function addDirectoryEntries(entries: TS.FileSystemEntry[]) {
    setCurrentDirectoryEntries([
      ...currentDirectoryEntries.current,
      ...entries,
    ]);
  }

  function setDirectoryMeta(meta: TS.FileSystemEntryMeta) {
    directoryMeta.current = meta;
    isMetaLoaded.current = true;
    currentDirectoryDirs.current =
      directoryMeta.current?.customOrder?.folders || [];
    currentDirectoryFiles.current =
      directoryMeta.current?.customOrder?.files || [];
    forceUpdate();
  }

  function setSearchQuery(sQuery: TS.SearchQuery) {
    if (Object.keys(sQuery).length === 0) {
      exitSearchMode();
    } else {
      isSearchMode.current = true;
      searchQuery.current = sQuery;
      forceUpdate();
    }
  }

  /**
   *  get full entry properties - with full description
   */
  function getAllPropertiesPromise(
    entryPath: string,
    locationID: string = undefined,
  ): Promise<TS.FileSystemEntry> {
    const location = findLocation(locationID);
    return location.checkFileEncryptedPromise(entryPath).then((encrypted) =>
      location
        .getPropertiesPromise(entryPath, encrypted)
        .then((entryProps: TS.FileSystemEntry) => {
          if (entryProps) {
            if (typeof entryProps === 'boolean') {
              /*if(entryProps){
              showNotification('Can\'t get '+entryPath+' maybe the file is encrypted?');
            }*/
            } else {
              const entry = { ...entryProps, locationID: location.uuid };
              if (!entryProps.isFile) {
                return getEnhancedDir(entry);
              }
              return getEnhancedFile(entry, encrypted);
            }
          }
          console.log('Error getting props for ' + entryPath);
          return undefined;
        }),
    );
  }

  // meta-loader
  function getMetaForEntry(
    entry: TS.FileSystemEntry,
  ): Promise<TS.FileSystemEntry> {
    const location = findLocation(entry.locationID);
    if (!location) {
      return Promise.resolve(entry);
    }
    const metaPromise = entry.isFile
      ? loadMetaForFile(entry.path, location, entry.meta)
      : loadMetaForDir(entry.path, location, entry.meta);
    return metaPromise.then((meta) => {
      if (meta) {
        return enhanceEntry(
          {
            ...entry,
            meta: {
              ...(entry.meta && entry.meta),
              ...meta,
            },
          },
          tagDelimiter,
          location?.getDirSeparator(),
        );
      }
      return entry;
    });
  }

  function loadMetaForDir(
    dirPath: string,
    location: CommonLocation,
    metaAdd?,
  ): Promise<TS.FileSystemEntryMeta> {
    return location
      .loadJSONFile(
        getMetaFileLocationForDir(dirPath, location.getDirSeparator()),
      )
      .then((meta: TS.FileSystemEntryMeta) => {
        if (meta) {
          return {
            ...(metaAdd && metaAdd),
            ...meta,
          };
        }
        return undefined;
      });
  }

  function loadMetaForFile(
    filePath: string,
    location: CommonLocation,
    metaAdd?,
  ): Promise<TS.FileSystemEntryMeta> {
    return location
      .loadJSONFile(
        getMetaFileLocationForFile(filePath, location.getDirSeparator()),
      )
      .then((meta: TS.FileSystemEntryMeta) => {
        if (meta) {
          return {
            ...(metaAdd && metaAdd),
            ...meta,
          };
        }
        return undefined;
      });
  }

  /**
   * The .ts listing of the current directory. Loaded together with the
   * directory, the first caller after that gets it without a new request.
   * Resolves with undefined if the folder cannot be listed.
   */
  function takeMetaListing(directoryPath: string): Promise<any[] | undefined> {
    const loaded = loadedMetaListing.current;
    loadedMetaListing.current = undefined;
    // directoryPath is undefined after the location was closed
    if (
      loaded &&
      loaded.path === directoryPath &&
      loaded.locationID === currentLocation?.uuid
    ) {
      return loaded.listing;
    }
    if (!currentLocation) {
      return Promise.resolve(undefined);
    }
    return currentLocation
      .listMetaDirectoryPromise(directoryPath)
      .catch((e) => {
        console.warn('Error listing metadata folder: ' + directoryPath, e);
        return undefined;
      });
  }

  /**
   * Loads the metadata of files and subfolders: first the files, a few at once.
   * @param options.metaListing content of the .ts folder, if already requested
   * @param options.signal stops loading, the result is then incomplete
   * @param options.unread gets the paths whose metadata could not be read, to
   * tell them from those without metadata
   */
  async function loadCurrentDirMeta(
    directoryPath: string,
    dirEntries: TS.FileSystemEntry[],
    pageFiles?: TS.FileSystemEntry[],
    options: {
      metaListing?: Promise<any[] | undefined>;
      signal?: AbortSignal;
      unread?: Set<string>;
    } = {},
  ): Promise<TS.FileSystemEntry[]> {
    if (!currentLocation) {
      return [];
    }
    try {
      const metaListing =
        (await options.metaListing) ??
        (await currentLocation
          .listMetaDirectoryPromise(directoryPath)
          .catch((e) => {
            console.warn('Error listing metadata folder: ' + directoryPath, e);
            return undefined;
          }));
      // without a listing it is unknown which files have metadata
      const metaFiles = getMetaFilesByName(metaListing ?? []);
      const files = pageFiles ?? dirEntries.filter((entry) => entry.isFile);
      if (!metaListing) {
        files.forEach((entry) => options.unread?.add(entry.path));
      }
      const isRemote =
        currentLocation.haveObjectStoreSupport() ||
        currentLocation.haveWebDavSupport();

      const results = await runConcurrent(
        [
          ...files
            .filter((entry) => hasMetaFile(entry, metaFiles))
            .map((entry) => async () => {
              const withMeta = await getMetaForEntry(entry);
              if (withMeta === entry) {
                // the file is listed, but nothing could be read from it
                options.unread?.add(entry.path);
              }
              return withMeta;
            }),
          ...dirEntries
            .filter((entry) => !entry.isFile)
            .map(
              (entry) => () =>
                getEnhancedDir(entry, options.unread).catch((e) => {
                  options.unread?.add(entry.path);
                  throw e;
                }),
            ),
        ],
        (load) => load(),
        isRemote ? MAX_REMOTE_META_REQUESTS : MAX_LOCAL_META_REQUESTS,
        undefined,
        options.signal,
      );
      const loaded = results.flatMap((result) => {
        if (result?.status === 'rejected') {
          console.warn('Error loading metadata', result.reason);
        }
        return result?.status === 'fulfilled' ? [result.value] : [];
      });
      const thumbs = await Promise.all(getThumbs(files, metaFiles));
      return mergeByPath([...loaded, ...thumbs], dirEntries);
    } catch (ex) {
      console.log(ex);
      dirEntries.forEach((entry) => options.unread?.add(entry.path));
      return dirEntries;
    }
  }

  /** Files of a .ts folder by name; local listings hold names, S3 full paths */
  function getMetaFilesByName(metaListing: any[]): MetaFiles {
    return new Map(
      metaListing.map((metaFile) => [
        extractFileName(metaFile.path, currentLocation?.getDirSeparator()),
        metaFile,
      ]),
    );
  }

  function hasMetaFile(
    entry: TS.FileSystemEntry,
    metaFiles: MetaFiles,
  ): boolean {
    const dirSeparator = currentLocation?.getDirSeparator();
    const metaFilePath = getMetaFileLocationForFile(entry.path, dirSeparator);
    return (
      metaFiles.has(extractFileName(metaFilePath, dirSeparator)) &&
      entry.path.indexOf(AppConfig.metaFolder + dirSeparator) === -1
    );
  }

  /**
   * Shows the thumbnails generated for some files of the current directory.
   * Only the thumbnail is changed, so edits made in the meantime are kept.
   */
  async function updateCurrentDirThumbs(
    directoryPath: string,
    files: TS.FileSystemEntry[],
    signal?: AbortSignal,
  ): Promise<void> {
    if (!currentLocation || files.length === 0) {
      return;
    }
    const meta = await currentLocation.listMetaDirectoryPromise(directoryPath);
    files.forEach((file) => updatedThumbs.current.set(file.path, Date.now()));
    const entries = await Promise.all(
      getThumbs(files, getMetaFilesByName(meta ?? [])),
    );
    if (signal?.aborted) {
      return;
    }
    const thumbs = new Map(
      entries
        .filter((entry) => entry.meta?.thumbPath)
        .map((entry) => [
          entry.path,
          {
            thumbPath: entry.meta.thumbPath,
            lastUpdated: entry.meta.lastUpdated,
          },
        ]),
    );
    if (thumbs.size > 0) {
      setCurrentDirectoryEntries(
        currentDirectoryEntries.current.map((entry) =>
          thumbs.has(entry.path)
            ? {
                ...entry,
                meta: { ...entry.meta, ...thumbs.get(entry.path) },
              }
            : entry,
        ),
      );
    }
  }

  function getThumbs(
    pageFiles: TS.FileSystemEntry[],
    metaFiles: MetaFiles,
  ): Promise<TS.FileSystemEntry>[] {
    return pageFiles.map((entry) => setThumbForEntry(entry, metaFiles));
  }

  async function setThumbForEntry(
    entry: TS.FileSystemEntry,
    metaFiles: MetaFiles,
  ): Promise<TS.FileSystemEntry> {
    const thumbEntry = { ...entry, tags: [] };
    const dirSeparator = currentLocation?.getDirSeparator();
    let thumbPath = getThumbFileLocationForFile(
      entry.path,
      dirSeparator,
      false,
    );
    const thumbFile =
      thumbPath && metaFiles.get(extractFileName(thumbPath, dirSeparator));
    if (!thumbFile) {
      return thumbEntry;
    }
    if (
      currentLocation?.haveObjectStoreSupport() ||
      currentLocation?.haveWebDavSupport()
    ) {
      thumbPath = await currentLocation.getURLforPathInt(
        cleanFrontDirSeparator(thumbPath),
        THUMB_URL_VALID_SECONDS,
        thumbFile.lmdt,
      );
    }
    if (thumbPath) {
      // Carry only thumbPath. A fresh getUuid() here would clobber the
      // entry's stable id during mergeByPath (meta.id -> uuid), churning
      // the React key on every reload and remounting the cell — which
      // makes the thumbnail blank and reload. Keep the entry's own id.
      thumbEntry.meta = {
        ...(entry.meta?.id && { id: entry.meta.id }),
        thumbPath,
        // the path stays the same, so the image would come from the cache
        ...(updatedThumbs.current.has(entry.path) && {
          lastUpdated: updatedThumbs.current.get(entry.path),
        }),
      };
    }
    return thumbEntry;
  }

  function getEnhancedDir(
    entry: TS.FileSystemEntry,
    unread?: Set<string>,
  ): Promise<TS.FileSystemEntry> {
    if (!entry) {
      return Promise.resolve(undefined);
    }
    if (entry.isFile) {
      return Promise.reject(
        new Error('getEnhancedDir accept dir only:' + entry.path),
      );
    }
    if (entry.name === AppConfig.metaFolder) {
      return Promise.resolve(entry);
    }
    const location = findLocation(entry.locationID);
    return getDirMeta(entry.path, location, unread).then((meta) => ({
      ...entry,
      meta,
    }));
  }

  function getEnhancedFile(
    entry: TS.FileSystemEntry,
    useEncryption: boolean = true,
  ): Promise<TS.FileSystemEntry> {
    if (!entry) {
      return Promise.resolve(undefined);
    }
    if (!entry.isFile) {
      return Promise.reject(
        new Error('getEnhancedFile accept file only:' + entry.path),
      );
    }

    const location = findLocation(entry.locationID);

    const thumbFilePath = getThumbFileLocationForFile(
      entry.path,
      location.getDirSeparator(),
      false,
    );

    return location
      .checkFileExist(thumbFilePath, useEncryption)
      .then((exist) => {
        const metaProps = exist ? { thumbPath: thumbFilePath } : {};

        const metaFilePath = getMetaFileLocationForFile(
          entry.path,
          location.getDirSeparator(),
        );

        try {
          return location
            .loadJSONFile(metaFilePath, useEncryption)
            .then((meta: TS.FileSystemEntryMeta) => {
              if (meta) {
                return enhanceEntry(
                  { ...entry, meta: { ...meta, ...metaProps } },
                  tagDelimiter,
                  location.getDirSeparator(),
                );
              }
              return enhanceEntry(
                { ...entry, meta: { ...metaProps } },
                tagDelimiter,
                location.getDirSeparator(),
              );
            });
        } catch (e) {
          return enhanceEntry(
            { ...entry, meta: { ...metaProps } },
            tagDelimiter,
            location.getDirSeparator(),
          );
        }
      });
  }

  /** @param unread gets dirPath if there is metadata that cannot be read */
  async function getDirMeta(
    dirPath: string,
    location: CommonLocation,
    unread?: Set<string>,
  ): Promise<TS.FileSystemEntryMeta> {
    const metaListing = await location
      .listMetaDirectoryPromise(dirPath)
      .catch((e) => {
        console.warn('Error listing metadata folder: ' + dirPath, e);
        return undefined;
      });
    if (!metaListing) {
      // listing can be refused although the files are readable
      const meta = await location.loadDirMetaFile(dirPath);
      if (!meta) {
        unread?.add(dirPath);
      }
      return meta;
    }
    const metaFilePath = getMetaFileLocationForDir(
      dirPath,
      location?.getDirSeparator(),
    );
    const thumbPath = await getDirThumbPath(dirPath, location, metaListing);
    if (
      metaListing.some((metaFile) => metaFilePath.endsWith(metaFile.path)) &&
      dirPath.indexOf(AppConfig.metaFolder + location?.getDirSeparator()) === -1
    ) {
      const meta = await loadMetaForDir(dirPath, location, { thumbPath });
      if (!meta) {
        unread?.add(dirPath);
      }
      return meta;
    }
    if (thumbPath) {
      return { id: '', thumbPath, lastUpdated: new Date().getTime() };
    }
    return undefined;
  }

  function openIsTruncatedConfirmDialog() {
    open.current = true;
    forceUpdate();
  }

  function closeIsTruncatedConfirmDialog() {
    open.current = false;
    forceUpdate();
  }

  function IsTruncatedConfirmDialogAsync(props) {
    return (
      <React.Suspense fallback={<LoadingLazy />}>
        <IsTruncatedConfirmDialog {...props} />
      </React.Suspense>
    );
  }

  const context = useMemo(() => {
    return {
      currentLocationPath: currentLocationPath.current,
      currentDirectoryEntries: currentDirectoryEntries.current,
      directoryMeta: directoryMeta.current,
      currentDirectoryPath: currentDirectory.current?.path,
      currentDirectory: currentDirectory.current,
      currentDirectoryFiles: currentDirectoryFiles.current,
      currentDirectoryDirs:
        currentDirectoryDirs.current?.length > 0
          ? currentDirectoryDirs.current
          : getDefaultColumnsToShow(currentDirectoryEntries.current),
      //isMetaFolderExist: isMetaFolderExist.current,
      searchQuery: searchQuery.current,
      isSearchMode: isSearchMode.current,
      isSearching,
      sendDirMessage,
      currentPerspective,
      updateCurrentDirEntry,
      setSearchQuery,
      loadDirectoryContent,
      loadParentDirectoryContent,
      enhanceDirectoryContent,
      openDirectory,
      openCurrentDirectory,
      clearDirectoryContent,
      setManualDirectoryPerspective,
      setCurrentDirectoryColor,
      setCurrentDirectoryDirs,
      getColumnsOfCurrentDirectory,
      setCurrentDirectoryFiles,
      addDirectoryEntries,
      //removeDirectoryEntries,
      //reflectRenameEntries,
      updateCurrentDirEntries,
      //updateThumbnailUrl,
      setDirectoryMeta,
      setSearchResults,
      appendSearchResults,
      enterSearchMode,
      exitSearchMode,
      getDefaultPerspectiveSettings: getBuiltInPerspectiveSettings,
      getAllPropertiesPromise,
      loadCurrentDirMeta,
      takeMetaListing,
      updateCurrentDirThumbs,
      openIsTruncatedConfirmDialog,
      closeIsTruncatedConfirmDialog,
      setThumbnails,
      setThumbnail,
      getMetaForEntry,
      getEnhancedDir,
    };
  }, [
    currentLocation,
    currentLocationPath.current,
    currentDirectoryEntries.current,
    currentDirectory.current,
    directoryMeta.current,
    currentDirectoryFiles.current,
    currentDirectoryDirs.current,
    isSearchMode.current,
    searchQuery.current,
    currentPerspective,
  ]);

  return (
    <DirectoryContentContext.Provider value={context}>
      <IsTruncatedConfirmDialogAsync
        open={open.current}
        onClose={closeIsTruncatedConfirmDialog}
      />
      {children}
    </DirectoryContentContext.Provider>
  );
};
