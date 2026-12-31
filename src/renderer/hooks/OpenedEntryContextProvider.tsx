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
import { TabNames } from '-/hooks/EntryPropsTabsContextProvider';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useDirectoryContentContext } from '-/hooks/useDirectoryContentContext';
import { useEditedEntryContext } from '-/hooks/useEditedEntryContext';
import { useEditedEntryMetaContext } from '-/hooks/useEditedEntryMetaContext';
import { useFilePropertiesContext } from '-/hooks/useFilePropertiesContext';
import { useIOActionsContext } from '-/hooks/useIOActionsContext';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import { usePlatformFacadeContext } from '-/hooks/usePlatformFacadeContext';
import { useSelectedEntriesContext } from '-/hooks/useSelectedEntriesContext';
import { AppDispatch } from '-/reducers/app';
import {
  actions as SettingsActions,
  getNewHTMLFileContent,
  getSupportedFileTypes,
} from '-/reducers/settings';
import { extractPDFcontent } from '-/services/thumbsgenerator';
import {
  findExtensionPathForId,
  getDirProperties,
  getNextFile,
  getPrevFile,
  getRelativeEntryPath,
  openURLExternally,
} from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import { CommonLocation } from '-/utils/CommonLocation';
import { clearURLParam, getURLParameter, updateHistory } from '-/utils/dom';
import { isOfflineError } from '-/utils/OfflineError';
import { isPathEscape, parseTsLink, resolveRelativePath } from '-/utils/tsLink';
import useFirstRender from '-/utils/useFirstRender';
import versionMeta from '-/version.json';
import {
  formatDateTime4Tag,
  locationType,
} from '@tagspaces/tagspaces-common/misc';
import {
  cleanFrontDirSeparator,
  cleanRootPath,
  cleanTrailingDirSeparator,
  extractContainingDirectoryPath,
  extractFileExtension,
  generateSharingLink,
  getMetaContentFileLocation,
  isMeta,
  joinPaths,
  normalizePath,
} from '@tagspaces/tagspaces-common/paths';
import React, {
  createContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

type OpenedEntryContextData = {
  haveOpenedEntry: boolean;
  openedEntry: TS.OpenedEntry;
  fileChanged: boolean;
  isEntryInFullWidth: boolean;
  sharingLink: string;
  sharingParentFolderLink: string;
  setEntryInFullWidth: (fullWidth: boolean) => void;
  setFileChanged: (isChanged: boolean) => void;
  addToEntryContainer: (fsEntry: TS.OpenedEntry) => void;
  /**
   * don't use this direct. In FilePropertiesContextProvider have wrapper function closeOpenedEntries that check for unsaved changes before close file
   */
  actuallyCloseFiles: () => void;
  reflectUpdateOpenedFileContent: (entry: TS.FileSystemEntry) => void;
  reloadOpenedFile: () => Promise<boolean>;
  /*updateOpenedFile: (
    entryPath: string,
    fsEntryMeta: TS.FileSystemEntryMeta,
  ) => Promise<boolean>;*/
  openEntry: (
    path?: string,
    tabSelected?: string,
    overrideExtensionId?: string,
    openInEditMode?: boolean,
  ) => Promise<boolean>;
  openFsEntry: (
    fsEntry?: TS.FileSystemEntry,
    tabSelected?: (typeof TabNames)[keyof typeof TabNames],
    overrideExtensionId?: string,
    openInEditMode?: boolean,
  ) => Promise<boolean>;
  openEntryInternal: (
    fsEntry: TS.FileSystemEntry,
    tabSelected?: string,
  ) => Promise<boolean>;
  openNextFile: (entries: TS.FileSystemEntry[]) => Promise<TS.FileSystemEntry>;
  openPrevFile: (entries: TS.FileSystemEntry[]) => Promise<TS.FileSystemEntry>;
  toggleEntryFullWidth: () => void;
  openLink: (url: string, options?) => void;
  //goForward: () => void;
  //goBack: () => void;
  createFileAdvanced: (
    targetPath: string,
    fileName: string,
    content: string,
    fileType?: TS.FileType,
    createMeta?: string,
  ) => void;
  createFile: () => void;
  getOpenedDirProps: () => Promise<TS.DirProp>;
};

export const OpenedEntryContext = createContext<OpenedEntryContextData>({
  haveOpenedEntry: false,
  openedEntry: undefined,
  fileChanged: false,
  isEntryInFullWidth: false,
  sharingLink: undefined,
  sharingParentFolderLink: undefined,
  setEntryInFullWidth: undefined,
  setFileChanged: undefined,
  addToEntryContainer: () => {},
  actuallyCloseFiles: () => {},
  reflectUpdateOpenedFileContent: () => {},
  reloadOpenedFile: undefined,
  //updateOpenedFile: () => Promise.resolve(false),
  openEntry: undefined,
  openFsEntry: undefined,
  openEntryInternal: undefined,
  openNextFile: undefined,
  openPrevFile: undefined,
  toggleEntryFullWidth: () => {},
  openLink: () => {},
  //goForward: () => {},
  //goBack: () => {},
  createFile: () => {},
  createFileAdvanced: () => {},
  getOpenedDirProps: undefined,
});

export type OpenedEntryContextProviderProps = {
  children: React.ReactNode;
};

export const OpenedEntryContextProvider = ({
  children,
}: OpenedEntryContextProviderProps) => {
  const dispatch: AppDispatch = useDispatch();
  const { t } = useTranslation();

  const {
    findLocation,
    findLocationByPath,
    findLocalLocation,
    openLocation,
    getLocationPath,
  } = useCurrentLocationContext();
  const { getMetadata } = useIOActionsContext();
  const {
    currentDirectoryPath,
    currentLocationPath,
    openDirectory,
    getAllPropertiesPromise,
    setSearchQuery,
  } = useDirectoryContentContext();

  const { selectedEntries, setSelectedEntries } = useSelectedEntriesContext();
  const { showNotification, openConfirmDialog } = useNotificationContext();
  const { actions } = useEditedEntryContext();
  const { metaActions } = useEditedEntryMetaContext();
  const { saveFilePromise } = usePlatformFacadeContext();
  const { setEditMode } = useFilePropertiesContext();

  const supportedFileTypes = useSelector(getSupportedFileTypes);
  //const locations: CommonLocation[] = useSelector(getLocations);
  const newHTMLFileContent = useSelector(getNewHTMLFileContent);
  const currentEntry = useRef<TS.OpenedEntry>(undefined);
  const fileChanged = useRef<boolean>(false);
  const isEntryInFullWidth = useRef<boolean>(false);
  const sharingLink = useRef<string>(undefined);
  const sharingParentFolderLink = useRef<string>(undefined);
  const firstRender = useFirstRender();
  const [ignored, forceUpdate] = useReducer((x: number) => x + 1, 0, undefined);
  const currentLocation = findLocation();

  /**
   * Handle openLink from initApp
   */
  useEffect(() => {
    if (firstRender && currentEntry.current === undefined) {
      const lid = getURLParameter('tslid');
      const dPath = getURLParameter('tsdpath');
      const ePath = getURLParameter('tsepath');
      const cmdOpen = getURLParameter('cmdopen');
      if (lid || dPath || ePath) {
        setTimeout(() => {
          openLink(window.location.href);
        }, 1000);
      } else if (cmdOpen) {
        setTimeout(() => {
          // Re-encode: cmdOpen is an already-decoded absolute path and may
          // contain characters (#, &, ?, =, spaces) that would otherwise break
          // URL parsing in parseTsLink and truncate the path.
          openLink('ts://?cmdopen=' + encodeURIComponent(cmdOpen), {
            fullWidth: true,
          });
        }, 1000);
      }
    }
  }, []);

  useEffect(() => {
    if (!firstRender && actions && actions.length > 0) {
      for (const action of actions) {
        if (action.action === 'add') {
          if (
            action.open &&
            action.entry.isFile &&
            !isMeta(action.entry.path)
          ) {
            //&& action.entry.isNewFile) {
            openFsEntry(action.entry);
          }
        } else if (action.action === 'delete') {
          // Close the viewer/editor when the opened entry itself is deleted, or
          // when a deleted folder contains it. Normalize both paths first:
          // a raw `startsWith` breaks when the opened entry's path and the
          // deleted entry's path differ by a leading/trailing separator (S3
          // locations, entries opened via links/search) and also matches
          // siblings by accident (e.g. '/a/bc.txt'.startsWith('/a/b')). See the
          // path-handling notes in CLAUDE.md.
          if (currentEntry.current && action.entry?.path !== undefined) {
            const normPath = (p: string) =>
              cleanTrailingDirSeparator(
                cleanFrontDirSeparator(p).replaceAll('\\', '/'),
              );
            const openedNorm = normPath(currentEntry.current.path);
            const deletedNorm = normPath(action.entry.path);
            if (
              openedNorm === deletedNorm ||
              openedNorm.startsWith(deletedNorm + '/')
            ) {
              actuallyCloseFiles();
            }
          }
        } else if (action.action === 'update' || action.action === 'move') {
          if (
            currentEntry.current &&
            action.oldEntryPath &&
            currentEntry.current.path === action.oldEntryPath
          ) {
            openFsEntry({ ...action.entry, uuid: currentEntry.current.uuid });
          }
        }
      }
    }
  }, [actions]);

  useEffect(() => {
    if (!firstRender && metaActions && metaActions.length > 0) {
      let isChanged = false;
      for (const action of metaActions) {
        if (
          currentEntry.current &&
          action.entry &&
          currentEntry.current.path === action.entry.path
        ) {
          if (
            action.action === 'bgdColorChange' ||
            action.action === 'thumbChange' ||
            action.action === 'bgdImgChange' ||
            action.action === 'autoSaveChange' ||
            (action.action === 'descriptionChange' &&
              currentEntry.current.meta?.description !==
                action.entry.meta?.description)
          ) {
            currentEntry.current = {
              ...currentEntry.current,
              meta: action.entry.meta,
            };
            isChanged = true;
          }
        }
      }
      if (isChanged) {
        forceUpdate();
      }
    }
  }, [metaActions]);

  useEffect(() => {
    if (
      currentLocation &&
      currentLocation.autoOpenedFilename &&
      currentLocation.autoOpenedFilename.length > 0
    ) {
      const autoOpenedFilePath = joinPaths(
        currentLocation?.getDirSeparator(),
        currentDirectoryPath,
        currentLocation.autoOpenedFilename,
      );
      currentLocation.checkFileExist(autoOpenedFilePath).then((exist) => {
        if (exist) {
          openEntry(autoOpenedFilePath);
        }
      });
    }
  }, [currentDirectoryPath]);

  function setLinkFromSearchConfirmDialogOpened(query: string) {
    if (query) {
      openConfirmDialog(
        t('core:invalidSharingLink'),
        t('core:confirmSearchById'),
        (result) => {
          if (result) {
            setSearchQuery({
              textQuery: query,
              searchBoxing: 'location',
              searchType: 'strict',
              maxSearchResults: 1,
              forceIndexing: true,
              executeSearch: true,
            });
          }
        },
        'linkFromSearchDialogCancel',
        'linkFromSearchDialogConfirm',
        'linkFromSearchDialogContent',
      );
    }
  }

  function openNextFile(
    entries: TS.FileSystemEntry[],
  ): Promise<TS.FileSystemEntry> {
    const nextFile: TS.FileSystemEntry = getNextFile(
      currentEntry.current?.path,
      selectedEntries && selectedEntries.length > 0
        ? selectedEntries[selectedEntries.length - 1].path
        : undefined,
      entries,
    );
    if (nextFile !== undefined) {
      return currentLocation
        .checkFileEncryptedPromise(nextFile.path)
        .then((encrypted) => {
          const file = { ...nextFile, isEncrypted: encrypted };
          return openFsEntry(file).then(() => {
            setSelectedEntries([file]);
            return file;
          });
        });
    }
    return Promise.resolve(undefined);
  }

  function openPrevFile(
    entries: TS.FileSystemEntry[],
  ): Promise<TS.FileSystemEntry> {
    const prevFile = getPrevFile(
      currentEntry.current?.path,
      selectedEntries && selectedEntries.length > 0
        ? selectedEntries[selectedEntries.length - 1].path
        : undefined,
      entries,
    );
    if (prevFile !== undefined) {
      return currentLocation
        .checkFileEncryptedPromise(prevFile.path)
        .then((encrypted) => {
          const file = { ...prevFile, isEncrypted: encrypted };
          return openFsEntry(file).then(() => {
            setSelectedEntries([file]);
            return file;
          });
        });
    }
    return Promise.resolve(undefined);
  }

  function getOpenedDirProps(): Promise<TS.DirProp> {
    if (currentEntry.current && !currentEntry.current.isFile) {
      const location = findLocation(currentEntry.current.locationID);
      if (
        location &&
        !location.haveObjectStoreSupport() &&
        !location.haveWebDavSupport()
      ) {
        return getDirProperties(currentEntry.current.path).catch((ex) => {
          console.debug('getDirProperties:', ex.message);
          return Promise.resolve(undefined);
        });
      }
    }
    return Promise.resolve(undefined);
  }

  async function setSharedLinks(openedFile?) {
    if (openedFile) {
      const folderLocation = findLocation(openedFile.locationID);
      const locationPath = await getLocationPath(folderLocation);
      const folderPath = extractContainingDirectoryPath(openedFile.path);
      if (folderPath.indexOf(cleanTrailingDirSeparator(locationPath)) === 0) {
        sharingParentFolderLink.current = generateSharingLink(
          openedFile.locationID,
          undefined,
          cleanRootPath(
            folderPath,
            locationPath,
            folderLocation?.getDirSeparator(),
          ),
        );
      }

      if (openedFile.isFile) {
        const relativePath = getRelativeEntryPath(
          locationPath,
          openedFile.path,
        );
        const relativeDirPath = getRelativeEntryPath(locationPath, folderPath);
        sharingLink.current = generateSharingLink(
          openedFile.locationID,
          relativePath,
          relativeDirPath,
          openedFile.uuid,
        );
      } else {
        const relativePath = getRelativeEntryPath(
          locationPath,
          openedFile.path,
        );

        sharingLink.current = generateSharingLink(
          openedFile.locationID,
          undefined,
          relativePath,
          openedFile.uuid,
        );
      }
    } else {
      sharingLink.current = undefined;
      sharingParentFolderLink.current = undefined;
    }
  }

  function addToEntryContainer(fsEntry: TS.OpenedEntry) {
    setSharedLinks(fsEntry).then(() => {
      currentEntry.current = { ...fsEntry };
      forceUpdate();
    });
    // setOpenedEntries([fsEntry]); // [...openedEntries, fsEntry] // TODO uncomment for multiple file support
  }

  function closeOpenedEntries() {
    setSharedLinks().then(() => {
      currentEntry.current = undefined;
      fileChanged.current = false;
      forceUpdate();
    });
  }

  function actuallyCloseFiles() {
    const appName = versionMeta.name;
    document.title = appName;
    if (currentLocation) {
      document.title = currentLocation.name + ' | ' + appName;
    }
    clearURLParam('tsepath');
    closeOpenedEntries(); // [...openedEntries, fsEntry] // TODO uncomment for multiple file support
    if (isEntryInFullWidth.current) {
      isEntryInFullWidth.current = false;
      forceUpdate();
    }
  }

  /**
   * update openedEntry lmdt after save file
   * @param entry
   */
  function reflectUpdateOpenedFileContent(entry: TS.FileSystemEntry) {
    if (currentEntry.current) {
      if (currentEntry.current.path === entry.path) {
        currentEntry.current = { ...currentEntry.current, lmdt: entry.lmdt };
        forceUpdate();
      }
    }
  }

  function reloadOpenedFile(): Promise<boolean> {
    if (currentEntry.current) {
      //currentEntry.current.editMode = false;
      //return openEntry(currentEntry.current.path); //true);
      return getAllPropertiesPromise(
        currentEntry.current.path,
        currentEntry.current.locationID,
      )
        .then((fsEntry: TS.FileSystemEntry) =>
          openFsEntry({
            ...currentEntry.current,
            ...fsEntry,
            isNewFile: false,
          }),
        )
        .catch((error) => {
          console.log(
            'Error getting properties for entry: ' +
              currentEntry.current.path +
              ' - ' +
              error,
          );
          return false;
        });
    }
    return Promise.resolve(false);
  }

  function openEntry(
    path?: string,
    tabSelected: string = undefined,
    overrideExtensionId?: string,
    openInEditMode?: boolean,
  ): Promise<boolean> {
    if (path === undefined) {
      return openFsEntry(
        undefined,
        tabSelected,
        overrideExtensionId,
        openInEditMode,
      );
    }
    return getAllPropertiesPromise(path)
      .then((fsEntry: TS.FileSystemEntry) =>
        openFsEntry(fsEntry, tabSelected, overrideExtensionId, openInEditMode),
      )
      .catch((error) => {
        console.log(
          'Error getting properties for entry: ' + path + ' - ' + error,
        );
        return false;
      });
  }

  function openEntryInternal(
    fsEntry: TS.FileSystemEntry,
    tabSelected = undefined,
  ): Promise<boolean> {
    /**
     * used for encryption check
     */
    return getAllPropertiesPromise(fsEntry.path, fsEntry.locationID)
      .then((entry: TS.FileSystemEntry) => {
        if (entry) {
          return openFsEntry(entry, tabSelected);
        } else {
          if (typeof entry === 'boolean') {
            if (!entry) {
              showNotification(
                'File ' + fsEntry.path + ' not exist on filesystem!',
                'warning',
                true,
              );
            }
          }
          return openFsEntry(fsEntry, tabSelected);
        }
      })
      .catch((error) => {
        console.log(
          'Error getting properties for entry: ' + fsEntry.path + ' - ' + error,
        );
        return false;
      });
  }

  async function openFsEntry(
    fsEntry?: TS.FileSystemEntry,
    tabSelected: (typeof TabNames)[keyof typeof TabNames] = undefined,
    overrideExtensionId?: string,
    openInEditMode?: boolean,
  ): Promise<boolean> {
    if (!fsEntry) {
      if (selectedEntries && selectedEntries.length > 0) {
        const lastSelectedEntry = selectedEntries[selectedEntries.length - 1];
        if (!lastSelectedEntry.isFile) {
          return openDirectory(lastSelectedEntry.path); //, false);
        }
      } else {
        return Promise.resolve(false);
      }
    }
    let entryForOpening: TS.OpenedEntry;

    /**
     * check for editMode in order to show save changes dialog (shouldReload: false)
     */
    if (fileChanged.current && currentEntry.current) {
      entryForOpening = {
        ...currentEntry.current,
      }; // false };
      addToEntryContainer(entryForOpening);
      showNotification(
        `You can't open another file, because '${currentEntry.current.path}' is opened for editing`,
        'default',
        true,
      );
      return Promise.resolve(false);
    }

    entryForOpening = findExtensionsForEntry(
      fsEntry,
      supportedFileTypes,
      overrideExtensionId,
      openInEditMode,
    );
    const loc = findLocation(fsEntry.locationID);
    if (loc?.haveObjectStoreSupport() || loc?.haveWebDavSupport()) {
      const cleanedPath = fsEntry.path.startsWith('/')
        ? fsEntry.path.substr(1)
        : fsEntry.path;
      entryForOpening.url = await loc?.getURLforPathInt(cleanedPath);
    } else if (fsEntry.url) {
      entryForOpening.url = fsEntry.url;
    }
    //set meta and generate new meta id if not exist
    if (fsEntry.isFile) {
      if (!fsEntry.meta?.id) {
        const meta: TS.FileSystemEntryMeta = await getMetadata(
          fsEntry.path,
          fsEntry.uuid,
          loc,
          fsEntry.isFile,
        );
        if (meta) {
          entryForOpening.uuid = meta.id;
          entryForOpening.meta = { ...fsEntry.meta, ...meta };
        }
      }
      if (fsEntry.meta?.thumbPath) {
        const thumb = await loc?.getThumbPath(
          fsEntry.meta.thumbPath,
          fsEntry.meta.lastUpdated,
        );
        if (thumb) {
          entryForOpening.meta.thumbPath = thumb;
        }
      }
    }
    if (
      fsEntry.isNewFile &&
      AppConfig.editableFiles.includes(fsEntry.extension)
    ) {
      setEditMode(true);
    }

    const locationName = loc ? loc.name : 'TagSpaces'; // TODO get it later from app config

    const entryNameForTitle =
      fsEntry.name.length > 40
        ? fsEntry.name.substring(0, 40) + '...'
        : fsEntry.name;

    document.title = entryNameForTitle + ' | ' + locationName;

    // update history window.location.href - used for shared link generation
    updateHistory(
      currentLocation?.uuid,
      currentLocationPath,
      currentDirectoryPath,
      fsEntry.path,
    );

    addToEntryContainer(entryForOpening);

    if (tabSelected !== undefined) {
      dispatch(SettingsActions.setEntryContainerTab(tabSelected));
      //setOpenedTab(tabSelected, entryForOpening);
      //dispatch(SettingsActions.setShowDetails(tabSelected));
    }
    /*if (
      selectedEntries.length !== 1 ||
      selectedEntries.some((e) => e.path !== fsEntry.path)
    ) {
      setSelectedEntries([fsEntry]);
    }*/
    if (loc.fullTextIndex && entryForOpening.extension === 'pdf') {
      //extract text from pdf
      loc
        .getFileContentPromise(entryForOpening.path, 'arraybuffer')
        .then((content) => {
          extractPDFcontent(content).then((txt) => {
            loc
              .saveTextFilePromise(
                { path: getMetaContentFileLocation(entryForOpening.path) },
                txt,
                true,
              )
              .then(() =>
                console.log('Content extracted:' + entryForOpening.path),
              )
              .catch((err) =>
                console.log(
                  'Saving the text of ' + entryForOpening.path + ' failed',
                  err,
                ),
              );
          });
        });
    }
    return Promise.resolve(true);
  }

  function toggleEntryFullWidth() {
    isEntryInFullWidth.current = !isEntryInFullWidth.current;
    forceUpdate();
  }

  function setEntryInFullWidth(fullWidth) {
    isEntryInFullWidth.current = fullWidth;
    forceUpdate();
  }

  function setFileChanged(isChanged) {
    if (fileChanged.current !== isChanged) {
      fileChanged.current = isChanged;
      forceUpdate();
      if (AppConfig.isElectron) {
        window.electronIO.ipcRenderer.sendMessage('file-changed', isChanged);
      }
    }
  }

  function openLink(url: string, options = { fullWidth: true }) {
    try {
      const parsed = parseTsLink(
        url,
        window.location.origin + window.location.pathname,
      );

      const invalidLink = () =>
        showNotification(t('core:invalidLink'), 'warning', true);

      const openEntry = (fsEntry: TS.FileSystemEntry) => {
        openFsEntry(fsEntry);
        setSelectedEntries([fsEntry]);
        if (options.fullWidth) {
          setEntryInFullWidth(true);
        }
      };

      if (parsed.kind === 'cmd' && parsed.cmdOpen) {
        // A file/folder handed over by the OS (Finder double-click / CLI) is an
        // absolute path with no location id. Resolve it to a configured location
        // so the file manager has a current location + directory to render into
        // — without this the entry is loaded but there is no view to show it in
        // (empty window). Prefer an explicit lid, then the location that
        // contains the path, then the first writable location as a fallback.
        const cmdPath = parsed.cmdOpen;
        // A cmd/Finder path is always a local filesystem path, so it can only be
        // hosted by a *local* location (a cloud S3/WebDAV location can't read a
        // local absolute path). Prefer the location that contains the path, then
        // any local location as a generic IO host. An explicit lid is honored
        // as-is to allow cloud targets passed deliberately via the CLI.
        const location =
          (parsed.lid && findLocation(parsed.lid)) ||
          findLocationByPath(cmdPath) ||
          findLocalLocation();
        if (!location) {
          showNotification(t('core:noLocationToOpenFile'), 'warning', true);
          return;
        }
        const notFound = () =>
          showNotification(
            t('core:noFileFolderFound') + ': ' + cmdPath,
            'warning',
            true,
          );
        const openCmdPath = async () => {
          let fsEntry: TS.FileSystemEntry;
          try {
            fsEntry = await getAllPropertiesPromise(cmdPath, location.uuid);
            if (!fsEntry && parsed.cmdOpenFallback) {
              fsEntry = await getAllPropertiesPromise(
                parsed.cmdOpenFallback,
                location.uuid,
              );
            }
          } catch (error) {
            console.log('Error getting properties for: ' + cmdPath, error);
            if (isOfflineError(error)) {
              showNotification(
                t('core:offlineLocationUnavailable'),
                'warning',
                true,
              );
            } else {
              notFound();
            }
            return;
          }
          if (!fsEntry) {
            notFound();
            return;
          }
          if (!currentLocation || currentLocation.uuid !== location.uuid) {
            openLocation(location, true);
          }
          const dirPath = fsEntry.isFile
            ? extractContainingDirectoryPath(
                fsEntry.path,
                location.getDirSeparator(),
              )
            : fsEntry.path;
          // shows its own notification if the folder cannot be loaded
          await openDirectory(dirPath, undefined, location);
          if (fsEntry.isFile) {
            openFsEntry(
              fsEntry,
              options.fullWidth ? TabNames.closedTabs : undefined,
            );
            setSelectedEntries([fsEntry]);
            setEntryInFullWidth(options.fullWidth);
          } else {
            // Folder target: navigation above already listed it; also set it
            // as the opened entry so the details panel refreshes. Matches the
            // behavior of the 'ts' kind path for folder targets.
            openEntry(fsEntry);
          }
        };
        openCmdPath().catch((e) => console.log('OpenLink:', e));
        return;
      }

      if (parsed.kind === 'ts' && parsed.lid) {
        const { lid, ePath, id } = parsed;
        let dPath = parsed.dPath;
        // Bookmarks created without tsdpath — derive from tsepath.
        if (!dPath && ePath) {
          dPath = extractContainingDirectoryPath(ePath);
        }

        const targetLocation: CommonLocation = findLocation(lid);
        if (!targetLocation) {
          invalidLink();
          return;
        }

        const isCloudLocation = targetLocation.type === locationType.TYPE_CLOUD;
        if (!currentLocation || targetLocation.uuid !== currentLocation.uuid) {
          openLocation(targetLocation, true);
        }

        getLocationPath(targetLocation).then((path) => {
          const locationPath: string = cleanTrailingDirSeparator(path);

          if (isCloudLocation) {
            if (dPath && dPath.length > 0) {
              const newRelDir = getRelativeEntryPath(path, dPath);
              const dirFullPath =
                locationPath.length > 0
                  ? locationPath + '/' + newRelDir
                  : dPath;
              openDirectory(dirFullPath, undefined, targetLocation);
            } else {
              openDirectory(locationPath, undefined, targetLocation);
            }

            if (ePath) {
              const filePath =
                (locationPath.length > 0 ? locationPath + '/' : '') + ePath;
              getAllPropertiesPromise(filePath, lid)
                .then((fsEntry: TS.FileSystemEntry) => {
                  if (fsEntry) openEntry(fsEntry);
                  return true;
                })
                .catch(() => invalidLink());
            }
            return;
          }

          // Local filesystem.
          const isOnScreen =
            currentLocation?.uuid === targetLocation.uuid &&
            currentDirectoryPath !== undefined;
          if (isPathEscape(dPath)) {
            if (isOnScreen) {
              invalidLink();
            } else {
              openDirectory(locationPath, undefined, targetLocation).then(
                invalidLink,
              );
            }
            return;
          }
          const sep = targetLocation.getDirSeparator();
          const dirPath =
            dPath && dPath.length > 0
              ? joinPaths(sep, locationPath, dPath)
              : locationPath;

          targetLocation.checkDirExist(dirPath).then((exist) => {
            if (!exist) {
              if (id) {
                setLinkFromSearchConfirmDialogOpened(id);
                if (!isOnScreen) {
                  openDirectory(locationPath, undefined, targetLocation);
                }
              } else {
                // tells the user and shows the location if it is not open yet
                openDirectory(dirPath, undefined, targetLocation);
              }
              return;
            }
            openDirectory(dirPath, undefined, targetLocation).then(() => {
              if (!ePath || ePath.length === 0) return;
              if (isPathEscape(ePath)) {
                invalidLink();
                return;
              }
              const entryFullPath = locationPath + sep + ePath;
              getAllPropertiesPromise(entryFullPath, lid)
                .then((fsEntry: TS.FileSystemEntry) => {
                  if (fsEntry) {
                    openEntry(fsEntry);
                  } else if (id) {
                    setLinkFromSearchConfirmDialogOpened(id);
                  }
                  return true;
                })
                .catch(() => invalidLink());
            });
          });
        });
        return;
      }

      if (parsed.kind === 'self') {
        return;
      }

      if (parsed.kind === 'external') {
        openURLExternally(parsed.decodedURI);
        return;
      }

      if (parsed.kind === 'relative' && currentEntry.current) {
        if (isPathEscape(parsed.decodedURI)) {
          invalidLink();
          return;
        }
        const entryLocation = findLocation(currentEntry.current.locationID);
        if (!entryLocation) {
          invalidLink();
          return;
        }
        const sep = entryLocation.getDirSeparator();
        const baseDir = extractContainingDirectoryPath(
          currentEntry.current.path,
          sep,
        );
        const targetPath = resolveRelativePath(baseDir, parsed.decodedURI, sep);
        getAllPropertiesPromise(targetPath, entryLocation.uuid)
          .then((fsEntry: TS.FileSystemEntry) => {
            if (fsEntry) {
              if (fsEntry.isFile) {
                openEntry(fsEntry);
              } else {
                openDirectory(fsEntry.path, undefined, entryLocation);
              }
            } else {
              invalidLink();
            }
            return true;
          })
          .catch(() => invalidLink());
        return;
      }

      showNotification(
        t('core:urlNotSupported') + ': ' + parsed.decodedURI,
        'info',
        true,
      );
      console.log('Not supported URL format: ' + parsed.decodedURI);
    } catch (e) {
      console.log('OpenLink:', e);
    }
  }

  function createFile() {
    if (currentDirectoryPath !== undefined) {
      const filePath =
        currentDirectoryPath +
        (currentLocation
          ? currentLocation.getDirSeparator()
          : AppConfig.dirSeparator) +
        'textfile' +
        AppConfig.beginTagContainer +
        formatDateTime4Tag(new Date(), true) +
        AppConfig.endTagContainer +
        '.txt';
      saveFilePromise({ path: filePath }, '', true)
        .then((fsEntry: TS.FileSystemEntry) => {
          showNotification(t('core:fileCreateSuccessfully'), 'info', true);
          return true;
        })
        .catch((err) => {
          console.log('File creation failed with ' + err);
          showNotification(t('core:errorCreatingFile'), 'warning', true);
        });
    } else {
      showNotification(t('core:firstOpenaFolder'), 'warning', true);
    }
  }

  function createFileAdvanced(
    targetPath: string,
    fileName: string,
    content: string,
    fileType: TS.FileType = 'md',
  ) {
    const creationDate = new Date().toISOString();
    const fileNameAndExt = fileName + '.' + fileType;
    const filePath =
      normalizePath(targetPath) +
      (currentLocation
        ? currentLocation.getDirSeparator()
        : AppConfig.dirSeparator) +
      fileNameAndExt;
    let fileContent = content;
    if (fileType === 'html') {
      fileContent = `${newHTMLFileContent.split('<body></body>')[0]}
<body data-createdwith="${versionMeta.name}" data-createdon="${creationDate}">
${content}
</body>
${newHTMLFileContent.split('<body></body>')[1]}`;
    } else if (fileType === 'md') {
      fileContent = content;
    } else if (fileType === 'url') {
      fileContent = '[InternetShortcut]\n' + 'URL=' + content + '\n';
    }
    saveFilePromise({ path: filePath }, fileContent, false, true)
      .then((fsEntry: TS.FileSystemEntry) => {
        showNotification(
          t('core:fileCreated', { name: fileNameAndExt }),
          'default',
          true,
        );
        return true;
      })
      .catch((error) => {
        console.log('Error creating file: ' + error);
        showNotification(
          t('core:errorCreatingNamedFile', { name: fileNameAndExt }),
          'error',
          true,
        );
      });
  }

  function addExtensionsForEntry(
    openedEntry: TS.OpenedEntry,
    supportedFileTypes: Array<TS.FileTypes>,
    overrideExtensionId?: string,
    openInEditMode?: boolean,
  ): TS.OpenedEntry {
    const fileExtension = extractFileExtension(
      openedEntry.path,
      currentLocation
        ? currentLocation.getDirSeparator()
        : AppConfig.dirSeparator,
    ).toLowerCase();

    const fileForOpening = { ...openedEntry };
    if (openInEditMode) {
      fileForOpening.openInEditMode = true;
    }
    const fileType: TS.FileTypes = supportedFileTypes.find(
      (fileType) =>
        fileType.viewer && fileType.type.toLowerCase() === fileExtension,
    );
    if (overrideExtensionId) {
      fileForOpening.viewingExtensionId = overrideExtensionId;
      fileForOpening.viewingExtensionPath = findExtensionPathForId(
        overrideExtensionId,
        fileType?.extensionExternalPath,
      );
      fileForOpening.editingExtensionId = overrideExtensionId;
      fileForOpening.editingExtensionPath = findExtensionPathForId(
        overrideExtensionId,
        fileType?.extensionExternalPath,
      );
      if (fileType?.color) {
        fileForOpening.meta = fileForOpening.meta
          ? { ...fileForOpening.meta, color: fileType.color }
          : { id: openedEntry.uuid, color: fileType.color };
      }
    } else if (fileType) {
      fileForOpening.viewingExtensionId = fileType.viewer;
      if (fileType.color) {
        fileForOpening.meta = fileForOpening.meta
          ? { ...fileForOpening.meta, color: fileType.color }
          : { id: openedEntry.uuid, color: fileType.color };
      }
      fileForOpening.viewingExtensionPath = findExtensionPathForId(
        fileType.viewer,
        fileType.extensionExternalPath,
      );
      if (fileType.editor && fileType.editor.length > 0) {
        fileForOpening.editingExtensionId = fileType.editor;
        fileForOpening.editingExtensionPath = findExtensionPathForId(
          fileType.editor,
          fileType.extensionExternalPath,
        );
      }
    } else {
      fileForOpening.viewingExtensionPath = findExtensionPathForId(
        '@tagspaces/extensions/text-viewer',
      );
      /*openedEntry.isFile
        ? findExtensionPathForId('@tagspaces/extensions/text-viewer')
        : 'about:blank';*/
    }
    return fileForOpening;
  }

  function findExtensionsForEntry(
    entry: TS.FileSystemEntry,
    supportedFileTypes: Array<any>,
    overrideExtensionId?: string,
    openInEditMode?: boolean,
  ): TS.OpenedEntry {
    return addExtensionsForEntry(
      {
        ...entry,
        viewingExtensionPath: 'about:blank',
        viewingExtensionId: '',
        /*lmdt: 0,
        size: 0,
        name: '',
        tags: [],*/
      },
      supportedFileTypes,
      overrideExtensionId,
      openInEditMode,
    );
  }

  const context = useMemo(() => {
    return {
      haveOpenedEntry: currentEntry.current !== undefined,
      openedEntry: currentEntry.current,
      fileChanged: fileChanged.current,
      isEntryInFullWidth: isEntryInFullWidth.current,
      sharingLink: sharingLink.current,
      sharingParentFolderLink: sharingParentFolderLink.current,
      setEntryInFullWidth,
      setFileChanged,
      addToEntryContainer,
      actuallyCloseFiles,
      reflectUpdateOpenedFileContent,
      reloadOpenedFile,
      //updateOpenedFile,
      openEntry,
      openFsEntry,
      openEntryInternal,
      openNextFile,
      openPrevFile,
      toggleEntryFullWidth,
      //goForward,
      //goBack,
      openLink,
      createFile,
      createFileAdvanced,
      getOpenedDirProps,
    };
  }, [
    fileChanged.current,
    currentEntry.current,
    isEntryInFullWidth.current,
    currentLocation,
    currentDirectoryPath,
  ]);

  return (
    <OpenedEntryContext.Provider value={context}>
      {children}
    </OpenedEntryContext.Provider>
  );
};
