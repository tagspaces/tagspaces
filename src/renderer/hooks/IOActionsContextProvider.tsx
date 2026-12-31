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
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useDirectoryContentContext } from '-/hooks/useDirectoryContentContext';
import { useEditedEntryContext } from '-/hooks/useEditedEntryContext';
import { useEditedEntryMetaContext } from '-/hooks/useEditedEntryMetaContext';
import { useLocationIndexContext } from '-/hooks/useLocationIndexContext';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import { usePerspectiveActionsContext } from '-/hooks/usePerspectiveActionsContext';
import { usePlatformFacadeContext } from '-/hooks/usePlatformFacadeContext';
import { useSelectedEntriesContext } from '-/hooks/useSelectedEntriesContext';
import { Pro } from '-/pro';
import { actions as AppActions, AppDispatch } from '-/reducers/app';
import {
  getAuthor,
  getFileNameTagPlace,
  getPrefixTagContainer,
  getTagDelimiter,
  getWarningOpeningFilesExternally,
  isRevisionsEnabled,
} from '-/reducers/settings';
import {
  generateImageThumbnail,
  generateThumbnailPromise,
} from '-/services/thumbsgenerator';
import {
  cleanMetaData,
  downloadFile,
  mergeFsEntryMeta,
  openDirectoryMessage,
  openFileMessage,
  runConcurrent,
} from '-/services/utils-io';
import {
  ClipOptions,
  htmlToCleanHtml,
  htmlToMarkdown,
  isHtmlReaderable,
} from '-/services/web-content';
import { TS } from '-/tagspaces.namespace';
import { CommonLocation } from '-/utils/CommonLocation';
import {
  listCloudEntries,
  readCloudFile,
  type DownloadFolder,
} from '-/utils/cloudDownload';
import { base64ToUint8Array } from '-/utils/dom';
import {
  renameColumn,
  toggleColumn,
  withDefaultColumns,
} from '-/utils/folderColumns';
import { transferFiles } from '-/utils/fileTransfer';
import type { FolderListing, FolderUploadOptions } from '-/utils/folderListing';
import {
  createExistingCheck,
  isInMetaFolder,
  joinObjectKey,
  type UploadFolder,
} from '-/utils/folderUpload';
import { getErrorReason } from '-/utils/saveErrors';
import { loadEntryMeta } from '-/utils/storedMeta';
import { formatDateTime4Tag } from '@tagspaces/tagspaces-common/misc';
import {
  cleanTrailingDirSeparator,
  extractContainingDirectoryPath,
  extractDirectoryName,
  extractFileName,
  extractTags,
  generateFileName,
  getBackupDir,
  getBackupFileDir,
  getBackupFileLocation,
  getBackupFolderLocation,
  getBgndFileLocationForDirectory,
  getFileLocationFromMetaFile,
  getMetaContentFileLocation,
  getMetaDirectoryPath,
  getMetaFileLocationForDir,
  getMetaFileLocationForFile,
  getThumbFileLocationForDirectory,
  getThumbFileLocationForFile,
  isMeta,
  joinPaths,
  normalizePath,
} from '@tagspaces/tagspaces-common/paths';
import {
  enhanceEntry,
  getUuid,
  loadJSONString,
} from '@tagspaces/tagspaces-common/utils-io';
import React, { createContext, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

type IOActionsContextData = {
  createDirectory: (
    directoryPath: string,
    locationID?: string,
    reflect?: boolean,
    open?: boolean,
    skipSelection?: boolean,
  ) => Promise<boolean>;
  deleteEntries: (...entries: TS.FileSystemEntry[]) => Promise<boolean>;
  deleteDirectory: (directoryPath: string) => Promise<boolean>;
  deleteFile: (filePath: string, uuid: string) => Promise<boolean>;
  moveDirs: (
    dirPaths: Array<string>,
    targetPath: string,
    locationID: string,
    onProgress?,
  ) => Promise<boolean>;
  moveFiles: (
    paths: Array<string>,
    targetPath: string,
    locationID: string,
    onProgress?,
    reflect?: boolean,
    force?: boolean,
  ) => Promise<boolean>;
  copyDirs: (
    dirPaths: Array<any>,
    targetPath: string,
    locationID: string,
    onProgress?,
  ) => Promise<boolean>;
  copyFiles: (
    paths: Array<string>,
    targetPath: string,
    locationID: string,
    onProgress?,
  ) => Promise<boolean>;
  downloadUrl: (
    url: string,
    targetPath: string,
    onDownloadProgress?: (progress, abort, fileName?) => void,
  ) => Promise<TS.FileSystemEntry>;
  downloadUrlAs: (
    url: string,
    targetPath: string,
    format: 'html' | 'markdown',
    options?: {
      extractArticle?: boolean;
      embedImages?: boolean;
      tags?: string;
      stripStyles?: boolean;
    },
  ) => Promise<TS.FileSystemEntry>;
  inspectUrl: (url: string) => Promise<{ readerable: boolean; isPdf: boolean }>;
  probeContentType: (url: string) => Promise<string>;
  downloadFsEntry: (fsEntry: TS.FileSystemEntry) => void;
  downloadEntries: (
    entries: TS.FileSystemEntry[],
    folder: DownloadFolder,
    options: FolderUploadOptions,
    targetLocationId?: string,
  ) => Promise<boolean>;
  uploadFilesAPI: (
    files: Array<any>,
    targetPath: string,
    onUploadProgress?: (progress, abort, fileName?) => void,
    uploadMeta?: boolean,
    open?: boolean,
    targetLocationId?: string,
    sourceLocationId?: string,
  ) => Promise<TS.FileSystemEntry[]>;
  uploadMeta: (
    files: string[],
    targetPath: string,
    onUploadProgress?: (progress, abort, fileName?) => void,
    open?: boolean,
    targetLocationId?: string,
    sourceLocationId?: string,
  ) => Promise<TS.FileSystemEntry[]>;
  uploadFolder: (
    folder: UploadFolder,
    targetPath: string,
    options: FolderUploadOptions,
    targetLocationId?: string,
  ) => Promise<boolean>;
  uploadFiles: (
    paths: Array<string>,
    targetPath: string,
    onUploadProgress?: (progress, abort, fileName?) => void,
    uploadMeta?: boolean,
    open?: boolean,
    targetLocationId?: string,
    sourceLocationId?: string,
  ) => Promise<TS.FileSystemEntry[]>;
  renameDirectory: (
    directoryPath: string,
    newDirectoryName: string,
    locationID: string,
  ) => Promise<string>;
  renameFile: (
    filePath: string,
    newFilePath: string,
    locationID: string,
    reflect?: boolean,
  ) => Promise<boolean>;
  openFileNatively: (selectedFile?: string) => void;
  duplicateFile: (selectedFilePath: string) => void;
  saveCurrentLocationMetaData: (
    path: string,
    metaData: any,
  ) => Promise<TS.FileSystemEntryMeta>;
  saveMetaDataPromise: (
    entry: TS.FileSystemEntry,
    metaData: any,
    reflect?: boolean,
  ) => Promise<TS.FileSystemEntryMeta>;
  getMetadata: (
    path: string,
    id: string,
    location: CommonLocation,
    isFile: boolean,
  ) => Promise<TS.FileSystemEntryMeta>;
  getMetadataID: (
    path: string,
    id: string,
    location: CommonLocation,
    isFile: boolean,
  ) => Promise<string>;
  saveFsEntryMeta: (
    entry: TS.FileSystemEntry,
    meta: any,
  ) => Promise<TS.FileSystemEntryMeta>;
  savePerspective: (
    entry: TS.FileSystemEntry,
    perspective: TS.PerspectiveType,
  ) => Promise<TS.FileSystemEntryMeta>;
  removeFolderCustomSettings: (
    path: string,
    perspective: string,
  ) => Promise<TS.FileSystemEntryMeta>;
  setAutoSave: (
    entry: TS.FileSystemEntry,
    autoSave: boolean,
    locationID?,
  ) => Promise<boolean>;
  setDescriptionChange: (
    entry: TS.FileSystemEntry,
    description: string,
  ) => Promise<boolean>;
  saveDirectoryPerspective: (
    entry: TS.FileSystemEntry,
    perspective: TS.PerspectiveType,
    locationID?,
  ) => Promise<boolean>;
  setBackgroundImageChange: (entry: TS.FileSystemEntry) => void;
  setBackgroundColorChange: (
    entry: TS.FileSystemEntry,
    color: string,
    locationID?,
  ) => Promise<boolean>;
  setThumbnailImageChange: (entry: TS.FileSystemEntry) => void;
  setFolderBackgroundPromise: (
    filePath: string,
    directoryPath: string,
  ) => Promise<string>;
  toggleDirVisibility: (
    dir: TS.OrderVisibilitySettings,
    parentDirPath?: string,
    visible?: boolean,
  ) => void;
  reflectRenameVisibility: (oldDirPath: string, newDirPath: string) => void;
  getDirectoryOrder: (
    path: string,
    dirs: Array<TS.FileSystemEntry>,
  ) => Promise<TS.FileSystemEntryMeta>;
  getFilesOrder: (
    entry: TS.FileSystemEntry,
    filesArray: Array<TS.FileSystemEntry>,
  ) => Promise<TS.FileSystemEntryMeta>;
  pushFileOrder: (
    path: string,
    file: TS.OrderVisibilitySettings,
    files?: Array<TS.OrderVisibilitySettings>,
  ) => Promise<TS.FileSystemEntryMeta>;
  reorderColumn: (
    entry: TS.FileSystemEntry,
    columnFiles?: TS.OrderVisibilitySettings[],
    filePath?: string,
  ) => Promise<TS.OrderVisibilitySettings[]>;
};

export const IOActionsContext = createContext<IOActionsContextData>({
  createDirectory: undefined,
  deleteEntries: undefined,
  deleteDirectory: undefined,
  deleteFile: undefined,
  moveDirs: undefined,
  moveFiles: undefined,
  copyDirs: undefined,
  copyFiles: undefined,
  downloadUrl: undefined,
  downloadUrlAs: undefined,
  inspectUrl: undefined,
  probeContentType: undefined,
  downloadFsEntry: undefined,
  downloadEntries: undefined,
  uploadFilesAPI: undefined,
  uploadMeta: undefined,
  uploadFiles: undefined,
  uploadFolder: undefined,
  renameDirectory: undefined,
  renameFile: undefined,
  openFileNatively: undefined,
  duplicateFile: undefined,
  saveCurrentLocationMetaData: undefined,
  saveMetaDataPromise: undefined,
  getMetadata: undefined,
  getMetadataID: undefined,
  saveFsEntryMeta: undefined,
  savePerspective: undefined,
  removeFolderCustomSettings: undefined,
  setAutoSave: undefined,
  setDescriptionChange: undefined,
  saveDirectoryPerspective: undefined,
  setBackgroundImageChange: undefined,
  setBackgroundColorChange: undefined,
  setThumbnailImageChange: undefined,
  setFolderBackgroundPromise: undefined,
  toggleDirVisibility: undefined,
  reflectRenameVisibility: undefined,
  getDirectoryOrder: undefined,
  getFilesOrder: undefined,
  pushFileOrder: undefined,
  reorderColumn: undefined,
});

export type IOActionsContextProviderProps = {
  children: React.ReactNode;
};

export const IOActionsContextProvider = ({
  children,
}: IOActionsContextProviderProps) => {
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const { showNotification } = useNotificationContext();
  const { selectedEntries, setSelectedEntries } = useSelectedEntriesContext();
  const {
    createDirectoryPromise,
    renameFilePromise,
    renameFilesPromise,
    moveFilesPromise,
    reflectMoveFiles,
    renameDirectoryPromise,
    copyFilePromise,
    copyFilesWithProgress,
    copyDirectoryPromise,
    moveDirectoryPromise,
    saveFilePromise,
    saveTextFilePromise,
    saveBinaryFilePromise,
    deleteEntriesPromise,
  } = usePlatformFacadeContext();
  const { setActions } = usePerspectiveActionsContext();
  const { setReflectActions } = useEditedEntryContext();
  const { setReflectMetaActions } = useEditedEntryMetaContext();
  const {
    currentDirectoryPath,
    openDirectory,
    getAllPropertiesPromise,
    setCurrentDirectoryDirs,
    getColumnsOfCurrentDirectory,
  } = useDirectoryContentContext();
  const { findLocation, getFirstRWLocation } = useCurrentLocationContext();
  const { reflectUpdateSidecarMeta } = useLocationIndexContext();
  const warningOpeningFilesExternally = useSelector(
    getWarningOpeningFilesExternally,
  );
  const author = useSelector(getAuthor);
  const revisionsEnabled = useSelector(isRevisionsEnabled);
  const prefixTagContainer = useSelector(getPrefixTagContainer);
  const filenameTagPlacedAtEnd = useSelector(getFileNameTagPlace);
  const tagDelimiter: string = useSelector(getTagDelimiter);
  //const firstRender = useFirstRender();
  const currentLocation = findLocation();

  /* useEffect(() => {
    if (!firstRender && actions && actions.length > 0) {
      for (const action of actions) {
        if (action.action === 'add') {
          // reflect visibility change on new KanBan column add
          if (
            action.entry &&
            !action.entry.isFile &&
            action.entry.meta?.perspective === 'kanban'
          ) {
            const dirPath = extractContainingDirectoryPath(
              action.entry.path,
              currentLocation?.getDirSeparator(),
            );
            if (
              cleanTrailingDirSeparator(
                cleanFrontDirSeparator(currentDirectoryPath),
              ) === cleanTrailingDirSeparator(cleanFrontDirSeparator(dirPath))
            ) {
              toggleDirVisibility(
                { name: action.entry.name, uuid: action.entry.uuid },
                dirPath,
              );
            }
          }
        }
      }
    }
  }, [actions]);*/

  function createDirectory(
    directoryPath: string,
    locationID?: string,
    reflect: boolean = true,
    open: boolean = true,
    skipSelection: boolean = false,
  ) {
    return createDirectoryPromise(
      directoryPath,
      locationID,
      reflect,
      open,
      skipSelection,
    )
      .then((result) => {
        if (result !== undefined && result.dirPath !== undefined) {
          // eslint-disable-next-line no-param-reassign
          directoryPath = result.dirPath;
        }
        console.log(`Creating directory ${directoryPath} successful.`);
        showNotification(
          `Creating directory ${extractDirectoryName(
            directoryPath,
            currentLocation?.getDirSeparator(),
          )} successful.`,
          'default',
          true,
        );
        return true;
      })
      .catch((error) => {
        console.log('Error creating directory: ' + error);
        showNotification(
          `Error creating directory '${extractDirectoryName(
            directoryPath,
            currentLocation?.getDirSeparator(),
          )}'`,
          'error',
          true,
        );
        return false;
        // dispatch stopLoadingAnimation
      });
  }

  function deleteEntries(...entries: TS.FileSystemEntry[]): Promise<boolean> {
    if (entries && entries.length > 0) {
      return deleteEntriesPromise(...entries)
        .then(async ({ deleted, failed }) => {
          // Await sidecar + thumbnail + revisions cleanup before reporting the
          // delete as complete. Previously deleteMeta() was fire-and-forget, so
          // the delete resolved (and the UI updated) while `.ts/<name>.json` /
          // `.ts/<name>.jpg` were still on disk or mid-deletion. Re-uploading a
          // same-named file then raced that cleanup: uploadFile()'s
          // "already exist, skipped" guard rejected the new thumbnail, and the
          // lagging deleteMeta() subsequently wiped the freshly uploaded file's
          // metadata/thumb and emitted stray `delete` reflect actions — most
          // visibly breaking re-upload in the Kanban perspective.
          // Files that could not be deleted keep their tags and revisions.
          await Promise.all(
            deleted
              .filter((e) => e.isFile)
              .map((e) => deleteMeta(e.path, e.uuid)),
          );
          if (failed.length > 0) {
            showNotification(
              t('deletingEntriesFailed', {
                dirPath: failed.map((e) => e.name).join(' '),
              }),
              'error',
              true,
            );
            return false;
          }
          showNotification(
            t('deletingEntriesSuccessful', {
              dirPath: deleted.map((e) => e.name).join(' '),
            }),
            'default',
            true,
          );
          return true;
        })
        .catch((err) => {
          console.log('Deleting failed', err);
          return false;
        });
    }
  }

  function deleteDirectory(directoryPath: string) {
    return deleteEntriesPromise(currentLocation.toFsEntry(directoryPath, false))
      .then(({ failed }) => {
        if (failed.length > 0) {
          throw new Error(directoryPath);
        }
        showNotification(
          t(
            'deletingDirectorySuccessfull' as any,
            {
              dirPath: extractDirectoryName(
                directoryPath,
                currentLocation?.getDirSeparator(),
              ),
            } as any,
          ) as string,
          'default',
          true,
        );
        return true;
      })
      .catch((error) => {
        console.log('Error while deleting directory: ' + error);
        showNotification(
          t(
            'errorDeletingDirectoryAlert' as any,
            {
              dirPath: extractDirectoryName(
                directoryPath,
                currentLocation?.getDirSeparator(),
              ),
            } as any,
          ) as string,
          'error',
          true,
        );
        return false;
        // dispatch stopLoadingAnimation
      });
  }

  function deleteMeta(filePath: string, uuid: string): Promise<boolean> {
    if (
      !filePath.endsWith(
        (currentLocation
          ? currentLocation.getDirSeparator()
          : AppConfig.dirSeparator) + AppConfig.metaFolder,
      )
    ) {
      // Delete revisions path
      const backupFilePath = getBackupFileLocation(
        filePath,
        uuid,
        currentLocation?.getDirSeparator(),
      );
      const backupPath = extractContainingDirectoryPath(
        backupFilePath,
        currentLocation?.getDirSeparator(),
      );
      const metaContentPath = getMetaContentFileLocation(
        filePath,
        currentLocation?.getDirSeparator(),
      );

      // Delete revisions, sidecar file and thumb, pdf content
      return deleteEntriesPromise(
        currentLocation.toFsEntry(backupPath, false),
        currentLocation.toFsEntry(
          getMetaFileLocationForFile(
            filePath,
            currentLocation?.getDirSeparator(),
          ),
          true,
        ),
        currentLocation.toFsEntry(
          getThumbFileLocationForFile(
            filePath,
            currentLocation?.getDirSeparator(),
            false,
          ),
          true,
        ),
        currentLocation.toFsEntry(metaContentPath, true),
      )
        .then(({ failed }) => {
          if (failed.length > 0) {
            return false;
          }
          console.log(
            'Cleaning revisions meta file and thumb successful for ' + filePath,
          );
          return true;
        })
        .catch((err) => {
          console.log('Cleaning meta file and thumb failed with ' + err);
          return false;
        });
    }
    return Promise.resolve(false);
  }

  function deleteFile(filePath: string, uuid: string) {
    const fileName = extractFileName(
      filePath,
      currentLocation?.getDirSeparator(),
    );
    return deleteEntriesPromise(currentLocation.toFsEntry(filePath, true))
      .then(({ failed }) => {
        if (failed.length > 0) {
          // keep the metadata of the file
          throw new Error(filePath);
        }
        showNotification(
          `Deleting file ${fileName} successful.`,
          'default',
          true,
        );
        return deleteMeta(filePath, uuid).then(() => true);
      })
      .catch((error) => {
        console.log('Error while deleting file: ' + error);
        showNotification(
          `Error while deleting file ${fileName}`,
          'error',
          true,
        );
        return false;
      });
  }

  // Conservative cap: each dir IO job is a recursive walk (fs.copy on local,
  // per-key fanout on S3). 2 keeps disk/network from thrashing while still
  // overlapping a small dir behind a large one. Renderer doesn't accumulate
  // per-file promises here — only one PromiseSettledResult per top-level dir.
  const DIR_IO_CONCURRENCY = 2;

  /**
   * Shared runner for copyDirs/moveDirs. Caps concurrency, threads an abort
   * signal through runConcurrent (clicking abort on any in-flight row stops
   * new dirs from being picked up AND triggers the inner per-dir abort), and
   * keeps the post-batch reflect/progress wiring identical to the original.
   */
  function runDirIOJobs(
    dirPaths: Array<any>,
    targetPath: string,
    locationID: string,
    onProgress: any,
    mode: 'copy' | 'move',
  ): Promise<boolean> {
    const controller = new AbortController();

    // Wrap onProgress so the per-row abort fn calls both the inner per-dir
    // abort (stops the current walk where supported — fs-extra filter; S3
    // mutes further progress) and our controller.abort (prevents new dirs
    // from starting). Same semantics as copyFilesWithProgress.
    const wrappedProgress = onProgress
      ? (progress: any, innerAbort: any, fileName: any) => {
          const combinedAbort = () => {
            if (typeof innerAbort === 'function') {
              try {
                innerAbort();
              } catch (e) {
                console.log('inner dir abort failed:', e);
              }
            }
            controller.abort();
          };
          onProgress(progress, combinedAbort, fileName);
        }
      : undefined;

    return runConcurrent(
      dirPaths,
      ({ path, count }) => {
        const dirName = extractDirectoryName(
          path,
          currentLocation?.getDirSeparator(),
        );
        const newDirPath = joinPaths(
          currentLocation?.getDirSeparator(),
          targetPath,
          dirName,
        );
        const param = { path, total: count, locationID };
        const inner =
          mode === 'move'
            ? moveDirectoryPromise(param, newDirPath, wrappedProgress, false)
            : copyDirectoryPromise(param, newDirPath, wrappedProgress, false);
        return inner.then((resolved): Promise<TS.EditAction | undefined> => {
          if (mode === 'move') {
            return Promise.resolve({
              action: 'move',
              entry: currentLocation!.toFsEntry(resolved, false),
              oldEntryPath: path,
            });
          }
          return getAllPropertiesPromise(resolved).then(
            (fsEntry: TS.FileSystemEntry) => ({
              action: 'add',
              entry: fsEntry,
            }),
          );
        });
      },
      DIR_IO_CONCURRENCY,
      undefined,
      controller.signal,
    ).then((settled) => {
      const actions: TS.EditAction[] = [];
      for (const r of settled) {
        if (r && r.status === 'fulfilled' && r.value) {
          actions.push(r.value as TS.EditAction);
        } else if (r && r.status === 'rejected') {
          console.log(mode + ' dirs failed:', r.reason);
        }
      }
      if (actions.length !== settled.length) {
        showNotification(
          t(
            mode === 'move'
              ? 'core:movingFoldersFailed'
              : 'core:copyingFoldersFailed',
          ),
        );
      }
      // If onProgress was wired, the dialog already shows in-flight rows.
      // If not, mirror the previous behavior of emitting a final 100/0 list
      // so consumers without progress callbacks still see completion state.
      if (!onProgress) {
        const progresses = actions
          .map((a) => a && a.entry && { path: a.entry.path, progress: 100 })
          .filter(Boolean) as { path: string; progress: number }[];
        if (progresses.length > 0) {
          dispatch(AppActions.setProgresses(progresses));
        }
      }
      setReflectActions(...actions);
      return true;
    });
  }

  function moveDirs(
    dirPaths: Array<any>,
    targetPath: string,
    locationID: string,
    onProgress = undefined,
  ): Promise<boolean> {
    return runDirIOJobs(dirPaths, targetPath, locationID, onProgress, 'move');
  }

  function moveFiles(
    paths: Array<string>,
    targetPath: string,
    locationID: string,
    onProgress = undefined,
    reflect = true,
    force = false,
  ): Promise<boolean> {
    const location = findLocation(locationID);
    const moveJobs = paths.map((path) => [
      path,
      normalizePath(targetPath) +
        location.getDirSeparator() +
        extractFileName(path, location.getDirSeparator()),
    ]);
    return moveFilesPromise(moveJobs, location!.uuid, onProgress, false, force)
      .then(async (moveArray) => {
        if (moveArray !== undefined && moveArray.length > 0) {
          setSelectedEntries([]);
          const moveError = moveArray.find((err) => err instanceof Error);
          if (!moveError) {
            showNotification(t('core:filesMovedSuccessful'));
            const moveMetaJobs = [];
            moveJobs.map((job) => {
              // Move revisions
              location
                .loadFileMetaDataPromise(job[0])
                .then((fsEntryMeta: TS.FileSystemEntryMeta) => {
                  if (fsEntryMeta.id) {
                    const backupDir = getBackupFileDir(
                      job[0],
                      fsEntryMeta.id,
                      location.getDirSeparator(),
                    );
                    const newBackupDir = getBackupFileDir(
                      job[1],
                      fsEntryMeta.id,
                      location.getDirSeparator(),
                    );
                    return moveDirectoryPromise(
                      { path: backupDir },
                      newBackupDir,
                    )
                      .then(() => {
                        console.log(
                          'Moving revisions successful from ' +
                            backupDir +
                            ' to ' +
                            newBackupDir,
                        );
                        return true;
                      })
                      .catch((err) => {
                        console.log('Moving revisions failed ', err);
                      });
                  }
                })
                .catch((err) => {
                  console.log('loadFileMetaDataPromise', err);
                });

              // move meta
              moveMetaJobs.push([
                getMetaFileLocationForFile(job[0], location.getDirSeparator()),
                getMetaFileLocationForFile(job[1], location.getDirSeparator()),
              ]);
              // move thumb
              moveMetaJobs.push([
                getThumbFileLocationForFile(
                  job[0],
                  location.getDirSeparator(),
                  false,
                ),
                getThumbFileLocationForFile(
                  job[1],
                  location.getDirSeparator(),
                  false,
                ),
              ]);
              // move pdf.txt
              moveMetaJobs.push([
                getMetaContentFileLocation(
                  job[0],
                  currentLocation?.getDirSeparator(),
                ),
                getMetaContentFileLocation(
                  job[1],
                  currentLocation?.getDirSeparator(),
                ),
              ]);
              return true;
            });
            // Most files have no sidecar/thumb/pdf-text. Filter to only
            // existing ones so we don't fan out thousands of guaranteed-to-fail
            // IPC invokes — see the symmetric prefilter in copyFiles.
            const sourceMetaPaths = moveMetaJobs.map((j) => j[0]);
            const existenceResults = await runConcurrent(
              sourceMetaPaths,
              (p) =>
                location
                  .checkFileExist(p)
                  .then((exists) => Boolean(exists))
                  .catch(() => false),
              16,
            );
            const existingMoveMetaJobs = moveMetaJobs.filter((_, i) => {
              const r = existenceResults[i];
              return r && r.status === 'fulfilled' && r.value === true;
            });
            return moveFilesPromise(
              existingMoveMetaJobs,
              location.uuid,
              undefined,
              false,
              true,
            )
              .then(() => {
                console.log('Moving meta and thumbs successful');
                return reflect && reflectMoveFiles(moveJobs);
              })
              .catch((err) => {
                console.log('At least one meta or thumb was not moved ', err);
                return reflect && reflectMoveFiles(moveJobs);
              });
          } else {
            showNotification(
              t('core:movingFilesFailed') + ' ' + moveError.message,
            );
            return false;
          }
        } else {
          showNotification(t('core:movingFilesFailed'));
          return false;
        }
      })
      .catch((err) => {
        console.log('Moving files failed with ' + err);
        showNotification(t('core:movingFilesFailed'));
        return false;
      });
  }

  function copyDirs(
    dirPaths: Array<any>,
    targetPath: string,
    locationID: string,
    onProgress = undefined,
  ): Promise<boolean> {
    return runDirIOJobs(dirPaths, targetPath, locationID, onProgress, 'copy');
  }

  function copyFiles(
    paths: Array<string>,
    targetPath: string,
    locationID: string,
    onProgress,
  ): Promise<boolean> {
    return copyFilesWithProgress(paths, targetPath, locationID, onProgress)
      .then(async (success) => {
        if (success) {
          showNotification(t('core:filesCopiedSuccessful'));
          const metaPaths = paths.flatMap((path) =>
            path.indexOf(
              AppConfig.dirSeparator +
                AppConfig.metaFolder +
                AppConfig.dirSeparator,
            ) !== -1
              ? []
              : [
                  getMetaFileLocationForFile(
                    path,
                    currentLocation?.getDirSeparator(),
                  ),
                  getThumbFileLocationForFile(
                    path,
                    currentLocation?.getDirSeparator(),
                    false,
                  ),
                ],
          );

          // Most files have no sidecar/thumb. Filter to only existing ones so
          // we don't fan out thousands of guaranteed-to-fail IPC invokes —
          // each failed call round-trips a full-path Error string back to the
          // renderer, which previously OOM'd V8 on 3500+ file copies.
          const sidecarLocation = findLocation(locationID);
          const existenceResults = sidecarLocation
            ? await runConcurrent(
                metaPaths,
                (p) =>
                  sidecarLocation
                    .checkFileExist(p)
                    .then((exists) => Boolean(exists))
                    .catch(() => false),
                16,
              )
            : [];
          const existingMetaPaths = metaPaths.filter((_, i) => {
            const r = existenceResults[i];
            return r && r.status === 'fulfilled' && r.value === true;
          });

          return copyFilesWithProgress(
            existingMetaPaths,
            getMetaDirectoryPath(targetPath),
            locationID, //existingMetaPaths.length > 10 ? undefined : onProgress,
            false,
          )
            .then(() => {
              paths.map((path) => {
                const location = findLocation(locationID);
                const targetFilePath =
                  normalizePath(targetPath) +
                  (location
                    ? location.getDirSeparator()
                    : AppConfig.dirSeparator) +
                  extractFileName(path, location?.getDirSeparator());
                setFileMetaId(locationID, targetFilePath, getUuid());
              });
              console.log('Copy meta and thumbs successful');
              return true;
            })
            .catch((err) => {
              console.log('At least one meta or thumb was not copied ' + err);
              return true;
            });
        }
        return false;
      })
      .catch((err) => {
        console.log('Copy files failed', err);
        showNotification(t('core:copyingFilesFailed') + ' ' + err.message);
        return false;
      });
  }

  function setFileMetaId(locationID: string, path: string, fileId: string) {
    const location = findLocation(locationID);
    location
      .loadMetaDataPromise(path)
      .then((fsEntryMeta: TS.FileSystemEntryMeta) => {
        if (fsEntryMeta?.id && !location?.isReadOnly) {
          return saveFsEntryMeta(location.toFsEntry(path, fsEntryMeta.isFile), {
            ...fsEntryMeta,
            id: fileId,
          });
        }
      })
      .catch(() => {});
  }

  /**
   * Native HTTP GET on Capacitor (bypasses the WKWebView CORS that makes
   * cross-origin fetch() fail with "Load failed"). The native call lives in the
   * Capacitor IO module; this is just the platform indirection.
   */
  function capacitorHttpGet(
    url: string,
  ): Promise<{ base64: string; contentType: string }> {
    // eslint-disable-next-line global-require
    const ioAPI = require('-/services/io-capacitor');
    return ioAPI.httpGet(url);
  }

  function fetchUrl(
    url: string,
    targetPath: string,
    haveProgress: boolean,
    objectStore: boolean,
  ) {
    if (AppConfig.isElectron) {
      // Object-store targets need the bytes back in the renderer so they can be
      // uploaded into the bucket; local targets are streamed straight to disk in
      // the main process. Both requests go through the Chromium network stack
      // (browser User-Agent, no renderer CSP / server CORS limits).
      if (objectStore) {
        return window.electronIO.ipcRenderer
          .invoke('fetchUrlBuffer', url)
          .then((res) => {
            if (res?.error) {
              throw new Error(res.error);
            }
            return { arrayBuffer: () => Promise.resolve(res.data) };
          });
      }
      return window.electronIO.ipcRenderer
        .invoke('fetchUrl', url, targetPath, haveProgress)
        .then((res) => {
          if (res?.error) {
            throw new Error(res.error);
          }
          return res;
        });
    }
    if (AppConfig.isCapacitor) {
      // WKWebView rejects cross-origin fetch() from the capacitor:// origin
      // ("Load failed"). Route through the native HTTP plugin, which isn't bound
      // by CORS, and expose an arrayBuffer() so saveFile() takes the same path
      // as the web/object-store branch.
      return capacitorHttpGet(url).then(({ base64 }) => ({
        arrayBuffer: () => Promise.resolve(base64ToUint8Array(base64)),
      }));
    }
    return fetch(url);
  }

  /**
   * @param url
   * @param targetPath
   * @param onDownloadProgress
   */
  function downloadUrl(
    url: string,
    targetPath: string,
    onDownloadProgress?: (progress, abort, fileName?) => void,
  ): Promise<TS.FileSystemEntry> {
    const location = currentLocation || getFirstRWLocation();
    function saveFile(response): Promise<TS.FileSystemEntry> {
      if (response.filePath) {
        //file is already saved
        return location.getPropertiesPromise(response.filePath);
      }
      if (AppConfig.isElectron && !location.haveObjectStoreSupport()) {
        return saveBinaryFilePromise(
          { path: targetPath },
          response.body,
          true,
          onDownloadProgress,
        );
      }
      return response.arrayBuffer().then((arrayBuffer) => {
        return saveFilePromise({ path: targetPath }, arrayBuffer, true);
      });
    }
    return fetchUrl(
      url,
      targetPath,
      onDownloadProgress !== undefined,
      location.haveObjectStoreSupport(),
    )
      .then((response) => saveFile(response))
      .then((fsEntry: TS.FileSystemEntry) => {
        return generateThumbnailPromise(
          location.haveObjectStoreSupport() ? url : fsEntry.path,
          fsEntry.size,
          location.loadTextFilePromise,
          location.getFileContentPromise,
          location.getThumbPath,
          location?.getDirSeparator(),
        ).then((dataURL) => {
          if (dataURL && dataURL.length > 6) {
            const fileContent = base64ToUint8Array(dataURL);
            return saveBinaryFilePromise(
              {
                path: getThumbFileLocationForFile(
                  targetPath,
                  location?.getDirSeparator(),
                  false,
                ),
              },
              fileContent,
              true,
            ).then((thumb: TS.FileSystemEntry) =>
              location.getThumbPath(thumb.path).then((thumbPath) => ({
                ...fsEntry,
                thumbPath: thumbPath,
              })),
            );
          }
          return fsEntry;
        });
      });
  }

  /**
   * Fetch a page's HTML, bypassing CORS/CSP via the main process on Electron.
   * Capped in size/time: the page is untrusted and fetched whole into memory.
   */
  function fetchPageHtml(url: string): Promise<string> {
    if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer
        .invoke('fetchUrlBuffer', url, {
          maxBytes: 50 * 1024 * 1024,
          timeoutMs: 60000,
        })
        .then((res) => {
          if (res?.error) {
            throw new Error(res.error);
          }
          return new TextDecoder('utf-8').decode(res.data);
        });
    }
    if (AppConfig.isCapacitor) {
      return capacitorHttpGet(url).then(({ base64 }) =>
        new TextDecoder('utf-8').decode(base64ToUint8Array(base64)),
      );
    }
    return fetch(url).then((r) => {
      if (!r.ok) {
        throw new Error(`${r.status} ${r.statusText}`);
      }
      return r.text();
    });
  }

  function blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Resolve an image URL to a base64 data URL (CORS/CSP-free on Electron).
   * Image URLs come from untrusted page content, so fetch them without the app
   * session's cookies and with size/time caps to limit SSRF/DoS exposure.
   */
  function fetchImageDataUrl(url: string): Promise<string | null> {
    if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer
        .invoke('fetchUrlBuffer', url, {
          omitCredentials: true,
          maxBytes: 15 * 1024 * 1024,
          timeoutMs: 30000,
        })
        .then((res) => {
          if (res?.error || !res?.data) {
            return null;
          }
          const blob = new Blob([res.data], {
            type: res.contentType || 'application/octet-stream',
          });
          return blobToDataUrl(blob);
        })
        .catch(() => null);
    }
    if (AppConfig.isCapacitor) {
      // Build the data URL straight from the native base64 body.
      return capacitorHttpGet(url)
        .then(({ base64, contentType }) =>
          base64 ? `data:${contentType || 'image/*'};base64,${base64}` : null,
        )
        .catch(() => null);
    }
    return fetch(url, { credentials: 'omit' })
      .then((r) => r.blob())
      .then(blobToDataUrl)
      .catch(() => null);
  }

  /**
   * Download an HTML page and save it as cleaned HTML or Markdown (scripts
   * stripped, images optionally inlined as data URLs, optional article
   * extraction). Binary URLs should use downloadUrl instead.
   */
  function downloadUrlAs(
    url: string,
    targetPath: string,
    format: 'html' | 'markdown',
    options: {
      extractArticle?: boolean;
      embedImages?: boolean;
      tags?: string;
      stripStyles?: boolean;
    } = {},
  ): Promise<TS.FileSystemEntry> {
    const opts: ClipOptions = {
      sourceUrl: url,
      fetchImage: fetchImageDataUrl,
      extractArticle: options.extractArticle,
      embedImages: options.embedImages,
      tags: options.tags,
      stripStyles: options.stripStyles,
      scrappedOn: new Date().toISOString(),
    };
    return fetchPageHtml(url)
      .then((html) =>
        format === 'markdown'
          ? htmlToMarkdown(html, opts)
          : htmlToCleanHtml(html, opts),
      )
      .then((content) =>
        saveTextFilePromise({ path: targetPath }, content, true),
      );
  }

  /**
   * Cheaply probe a URL's Content-Type (headers only) to recognize PDFs/images
   * served from extension-less URLs (e.g. arxiv.org/pdf/...). Returns '' on
   * failure or where it isn't supported (web).
   */
  function probeContentType(url: string): Promise<string> {
    if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer
        .invoke('probeContentType', url)
        .then((res) => (res?.error ? '' : res?.contentType || ''))
        .catch(() => '');
    }
    if (AppConfig.isCapacitor) {
      // eslint-disable-next-line global-require
      const ioAPI = require('-/services/io-capacitor');
      return ioAPI
        .httpHead(url)
        .then((res: { contentType?: string }) => res?.contentType || '')
        .catch(() => '');
    }
    return Promise.resolve('');
  }

  /**
   * Fetch a page and report whether it's a parseable article (Readability) and
   * whether the body is actually a PDF (magic bytes) — used to gate the
   * HTML/Markdown conversion options, which only make sense for real HTML.
   */
  function inspectUrl(
    url: string,
  ): Promise<{ readerable: boolean; isPdf: boolean }> {
    return fetchPageHtml(url)
      .then((html) => ({
        isPdf: html.slice(0, 8).startsWith('%PDF-'),
        readerable: isHtmlReaderable(html),
      }))
      .catch(() => ({ readerable: false, isPdf: false }));
  }

  function downloadFsEntry(fsEntry: TS.FileSystemEntry) {
    const loc = findLocation(fsEntry.locationID);
    if (!loc) {
      return;
    }

    // Resolve the URL to download from, depending on the entry/location type.
    let urlPromise: Promise<string>;
    if (fsEntry.isEncrypted) {
      urlPromise = loc
        .getFileContentPromise(fsEntry.path, 'arraybuffer')
        .then((arrayBuffer) => {
          const url = window.URL || window.webkitURL;
          return url.createObjectURL(new Blob([arrayBuffer]));
        });
    } else if (loc.haveObjectStoreSupport()) {
      urlPromise = loc.generateURLforPath(fsEntry.path, 86400);
    } else {
      urlPromise = Promise.resolve(fsEntry.url);
    }

    const fileName = extractFileName(
      fsEntry.path,
      currentLocation?.getDirSeparator(),
    );

    urlPromise.then((url) => {
      const downloadResult = downloadFile(
        fsEntry.path,
        url,
        currentLocation?.getDirSeparator(),
      );
      if (downloadResult === -1) {
        showNotification(t('core:cantDownloadLocalFile'));
      } else if (downloadResult instanceof Promise) {
        // Native mobile (Capacitor): confirm start, then success/failure.
        showNotification(t('core:downloadStarted', { fileName }));
        downloadResult
          .then(() => {
            showNotification(t('core:downloadSuccessful', { fileName }));
            return true;
          })
          .catch((e) => {
            showNotification(
              t('core:downloadFileError', { message: e.message }),
            );
          });
      }
    });
  }
  /** Changes in other locations must not be shown in the opened one */
  function isLocationOpened(locationId?: string): boolean {
    return findLocation(locationId)?.uuid === findLocation()?.uuid;
  }

  /**
   * with HTML5 Files API
   * @param files
   * @param targetPath
   * @param onUploadProgress
   * @param uploadMeta - try to upload meta and thumbs if available
   * reader.onload not work for multiple files https://stackoverflow.com/questions/56178918/react-upload-multiple-files-using-window-filereader
   * @param open
   * @param targetLocationId
   * @param sourceLocationId
   */
  function uploadFilesAPI(
    files: Array<any>,
    targetPath: string,
    onUploadProgress?: (progress, abort, fileName?) => void,
    uploadMeta = true,
    open = true,
    targetLocationId: string = undefined,
    sourceLocationId: string = undefined,
  ): Promise<TS.FileSystemEntry[]> {
    // Path-based upload only works where the platform attaches a real native
    // path to each browser File object: Electron sets it via
    // `ipcRenderer.getPathForFile`.
    // Capacitor's `<input type="file">` returns standard browser File objects
    // with `file.path === undefined`, so it must take the FileReader →
    // ArrayBuffer → saveBinaryFilePromise path below (which uses Uint8Array
    // — make sure `blobToBase64` in io-capacitor.ts handles ArrayBuffer.isView,
    // otherwise the writes silently produce garbage).
    if (AppConfig.isElectron) {
      if (onUploadProgress) {
        for (let i = 0; i < files.length; i += 1) {
          const key =
            cleanTrailingDirSeparator(targetPath) + '/' + files[i].name;
          onUploadProgress({ key: key, loaded: 0, total: 0 }, undefined);
        }
      }
      return uploadFiles(
        files.map((f) => f.path),
        targetPath,
        onUploadProgress,
        uploadMeta,
        open,
        targetLocationId,
        sourceLocationId,
      );
    }

    // the files can be dropped on another location than the opened one
    const targetLocation = findLocation(targetLocationId);
    const isTargetOpened = isLocationOpened(targetLocationId);
    const existsInTarget = getExistingCheck(targetLocation);

    // FileReader path (web / Capacitor): resolve each file's final target
    // path up front — the same key the upload later reports progress under —
    // and pre-register the dialog rows with it. Keying the pre-registration
    // by the raw file name diverges from the real upload key whenever the
    // name gets transformed below (decodeURIComponent, the mobile capture
    // timestamp tag), leaving a stale, bar-less duplicate row in the upload
    // dialog next to the live one.
    const usedTargetPaths = new Set<string>();
    const targetFilePaths = files.map((file) => {
      let fileName = file.name;
      try {
        fileName = decodeURIComponent(file.name);
      } catch (ex) {}
      const buildPath = (name: string) => {
        let p = joinPaths(targetLocation?.getDirSeparator(), targetPath, name);
        if (
          targetLocation?.haveObjectStoreSupport() &&
          (p.startsWith('\\') || p.startsWith('/'))
        ) {
          p = p.substr(1);
        }
        return p;
      };
      let filePath;
      if (
        AppConfig.isNativeMobile &&
        (file.type?.startsWith('image/') || file.type?.startsWith('video/'))
      ) {
        // Camera / photo-library captures on mobile arrive with generic,
        // colliding names (iOS names every capture "image.jpg", videos
        // "video.mov"), so a second capture is skipped as "already exists".
        // Tag imported images and videos with the capture timestamp to make
        // each import unique, e.g. "image [20260612T122345].jpg". The tag is
        // second-resolution and the whole batch is stamped in this one pass —
        // bump the stamp until the path is unique so multi-selected captures
        // don't collide with each other.
        let stamp = new Date();
        do {
          filePath = buildPath(
            generateFileName(
              fileName,
              [formatDateTime4Tag(stamp, true)],
              tagDelimiter,
              targetLocation?.getDirSeparator(),
              ' ', // space before the [tag] container → "name [tag].ext"
              true, // place the tag at the end of the filename
            ),
          );
          stamp = new Date(stamp.getTime() + 1000);
        } while (usedTargetPaths.has(filePath));
      } else {
        filePath = buildPath(fileName);
      }
      usedTargetPaths.add(filePath);
      return filePath;
    });
    if (onUploadProgress) {
      targetFilePaths.forEach((filePath) => {
        onUploadProgress({ key: filePath, loaded: 0, total: 0 }, undefined);
      });
    }

    return new Promise(async (resolve) => {
      const fsEntries = [];
      // -> cannot upload meta data (for every upload in web browser its need to have <input> element)
      await setupReader(0);

      async function setupReader(inx) {
        const file = files[inx];
        const reader = new FileReader();
        reader.onload = async (event: any) => {
          await readerLoaded(event, inx, targetFilePaths[inx]);
        };
        // e.g. the file is deleted or it is a folder: go on with the next one
        reader.onerror = async () => {
          console.error('Reading ' + file.name + ' failed', reader.error);
          const message = 'Importing file ' + file.name + ' failed.';
          showNotification(message, 'error', true);
          dispatch(AppActions.setProgress(targetFilePaths[inx], -1, message));
          await loadNext(inx);
        };
        reader.readAsArrayBuffer(file);
      }

      async function readerLoaded(event, index, fileTargetPath) {
        let exists: boolean;
        try {
          exists = await existsInTarget(fileTargetPath);
        } catch (e) {
          reportUploadFailed(fileTargetPath, e);
          await loadNext(index);
          return;
        }
        if (exists) {
          showNotification(
            'File with the same name already exist, importing skipped!',
            'warning',
            true,
          );
          // Flip the pre-registered progress row into the warning state
          // (-1 → warning icon with the fileExist tooltip) instead of
          // leaving it sitting at 0% forever.
          dispatch(AppActions.setProgress(fileTargetPath, -1, undefined));
        } else {
          const result = event.currentTarget
            ? event.currentTarget.result
            : event.target.result;
          try {
            const fsEntry: TS.FileSystemEntry = await saveBinaryFilePromise(
              { path: fileTargetPath, locationID: targetLocation?.uuid },
              new Uint8Array(result),
              true,
              onUploadProgress,
              isTargetOpened,
            );
            if (fsEntry) {
              // Generate Thumbnail
              const url = await targetLocation.getURLforPathInt(fileTargetPath);
              const thumbPath = await generateThumbnailPromise(
                url,
                fsEntry.size,
                targetLocation.loadTextFilePromise,
                targetLocation.getFileContentPromise,
                targetLocation.getThumbPath,
                targetLocation?.getDirSeparator(),
              )
                .then((dataURL) => {
                  if (dataURL && dataURL.length > 6) {
                    const fileContent = base64ToUint8Array(dataURL);
                    const thumbPath = getThumbFileLocationForFile(
                      fileTargetPath,
                      targetLocation?.getDirSeparator(),
                      false,
                    );
                    return saveBinaryFilePromise(
                      { path: thumbPath, locationID: targetLocation?.uuid },
                      fileContent,
                      true,
                      undefined,
                      isTargetOpened ? 'upload' : false,
                    ).then(() => thumbPath);
                  }
                  return undefined;
                })
                .catch((err) => {
                  console.log('error generateThumbnail:', err);
                });
              if (thumbPath) {
                const tmbPath =
                  await targetLocation.getURLforPathInt(thumbPath);
                fsEntry.meta = {
                  ...fsEntry.meta,
                  thumbPath: tmbPath,
                };
              }
              fsEntries.push(fsEntry);
              // Insert the imported file into the current directory listing.
              // Unlike the Electron path (uploadFiles → setReflectActions),
              // this Capacitor/web FileReader path previously only triggered
              // thumbnail generation for *existing* entries, so freshly
              // imported files were written to disk but never appeared until a
              // manual reload — making import look broken (notably on the iOS
              // App Documents location at "/").
              if (isTargetOpened) {
                setReflectActions({
                  action: 'add',
                  entry: fsEntry,
                  open: false,
                  source: 'upload',
                });
              }
              showNotification(
                t('core:fileImportedSuccess', {
                  path: extractFileName(
                    fileTargetPath,
                    targetLocation?.getDirSeparator(),
                  ),
                }),
                'default',
                true,
              );
            }
          } catch (error) {
            console.log(
              'Uploading ' + fileTargetPath + ' failed with ' + error,
            );
            showNotification(
              'Importing file ' + fileTargetPath + ' failed.',
              'error',
              true,
            );
          }
        }

        await loadNext(index);
      }

      async function loadNext(index) {
        // If there's a file left to load
        if (index < files.length - 1) {
          // Load the next file
          await setupReader(index + 1);
        } else {
          resolve(fsEntries);
        }
      }
    });
  }

  /**
   * Rejects if it is not known whether there is already a file
   */
  function getExistingCheck(
    location: CommonLocation,
  ): (path: string) => Promise<boolean> {
    return location?.haveObjectStoreSupport()
      ? createExistingCheck(location)
      : async (path) => !!(await location.getPropertiesPromise(path));
  }

  function reportUploadFailed(filePath: string, error: any) {
    console.error('Importing file ' + filePath + ' failed', error);
    const message = 'Importing file ' + filePath + ' failed.';
    showNotification(message, 'error', true);
    dispatch(AppActions.setProgress(filePath, -1, message));
  }

  function uploadFile(
    existsInTarget: (path: string) => Promise<boolean>,
    filePath: string,
    fileType: string,
    fileContent: any,
    onUploadProgress?: (progress, response) => void,
    reflect: boolean = true,
    locationID: string = undefined,
    override = false,
  ): Promise<TS.FileSystemEntry> {
    return (override ? Promise.resolve(false) : existsInTarget(filePath))
      .then((exists) => {
        if (exists) {
          showNotification(
            'File with the same name already exist, importing skipped!',
            'warning',
            true,
          );
          dispatch(AppActions.setProgress(filePath, -1, undefined));
        } else {
          // dispatch(AppActions.setProgress(filePath, progress));
          return saveBinaryFilePromise(
            { path: filePath, locationID: locationID },
            fileContent,
            true,
            onUploadProgress,
            reflect,
          )
            .then((fsEntry: TS.FileSystemEntry) => {
              // handle meta files
              if (fileType === 'meta') {
                try {
                  const data =
                    fileContent instanceof Uint8Array
                      ? new TextDecoder('utf-8')
                      : fileContent.toString();
                  fsEntry.meta = loadJSONString(data);
                } catch (e) {
                  console.debug('cannot parse entry meta');
                }
              } else if (fileType === 'thumb') {
                fsEntry.meta = {
                  ...(fsEntry.meta && fsEntry.meta),
                  thumbPath: fsEntry.path,
                };
              }

              return fsEntry;
            })
            .catch((err) => {
              console.log('Importing file ' + filePath + ' failed ', err);
              showNotification(
                'Importing file ' + filePath + ' failed.',
                'error',
                true,
              );
              return undefined;
            });
        }
        return undefined;
      })
      .catch((err) => {
        reportUploadFailed(filePath, err);
        return undefined;
      });
  }

  interface job {
    src: string;
    dst: string;
    type: 'meta' | 'thumb' | 'file';
    originalPathForThumb?: string;
  }
  /**
   * Uploads the “.meta” and thumbnail files.
   * Returns a Promise that resolves when *all* meta/thumb uploads settle.
   */
  function uploadMeta(
    paths: string[],
    targetPath: string,
    onUploadProgress?: (progress, response) => void,
    open = true,
    targetLocationId: string = undefined,
    sourceLocationId: string = undefined,
  ): Promise<TS.FileSystemEntry[]> {
    const metaJobs: job[] = [];
    const targetLocation = findLocation(targetLocationId);

    for (let i = 0; i < paths.length; i++) {
      const src = paths[i];
      let dst = joinPaths(
        targetLocation?.getDirSeparator(),
        targetPath,
        extractFileName(src),
      );
      // meta file
      metaJobs.push({
        src: getMetaFileLocationForFile(src),
        dst: getMetaFileLocationForFile(dst),
        type: 'meta',
      });

      // thumb file
      metaJobs.push({
        src: getThumbFileLocationForFile(src, undefined, false),
        dst: getThumbFileLocationForFile(dst, undefined, false),
        type: 'thumb',
        originalPathForThumb: src,
      });
    }
    return processUploadJobs(
      metaJobs,
      onUploadProgress,
      open,
      targetLocationId,
      sourceLocationId,
      true,
    ).then((entries) => {
      if (entries?.length > 0 && isLocationOpened(targetLocationId)) {
        const filePaths = entries.map((entry) => {
          return getFileLocationFromMetaFile(entry.path);
        });
        const unique = [...new Set(filePaths)];
        const reflectActionsPromises: Promise<TS.EditAction>[] = unique.map(
          (path) => {
            return getAllPropertiesPromise(path, targetLocationId).then(
              (entry) => {
                return {
                  action: 'update',
                  entry: entry,
                  open: false,
                  oldEntryPath: entry.path,
                };
              },
            );
          },
        );
        Promise.all(reflectActionsPromises).then((reflectActions) => {
          setReflectActions(...reflectActions);
        });
      }
      return entries;
    });
  }

  /**
   * use with Electron only!
   * @param paths
   * @param targetPath
   * @param onUploadProgress
   * @param uploadMeta
   * @param open -> open files after upload
   * @param targetLocationId
   * @param sourceLocationId
   */
  function uploadFiles(
    paths: Array<string>,
    targetPath: string,
    onUploadProgress?: (progress, response) => void,
    uploadMeta = true,
    open = true,
    targetLocationId: string = undefined,
    sourceLocationId: string = undefined,
  ): Promise<TS.FileSystemEntry[]> {
    const targetLocation = findLocation(targetLocationId);
    const uploadJobs: job[] = [];
    paths.map((path) => {
      let target = joinPaths(
        targetLocation?.getDirSeparator(),
        targetPath,
        extractFileName(path, AppConfig.dirSeparator),
      );
      uploadJobs.push({
        src: path,
        dst: target,
        type: 'file',
      });
      if (uploadMeta) {
        // copy meta
        uploadJobs.push({
          src: getMetaFileLocationForFile(path, AppConfig.dirSeparator),
          dst: getMetaFileLocationForFile(
            target,
            targetLocation?.getDirSeparator(),
          ),
          type: 'meta',
        });

        // thumb file
        uploadJobs.push({
          src: getThumbFileLocationForFile(path, AppConfig.dirSeparator, false),
          dst: getThumbFileLocationForFile(
            target,
            targetLocation?.getDirSeparator(),
            false,
          ),
          type: 'thumb',
          originalPathForThumb: path,
        });
      }
      return true;
    });
    return processUploadJobs(
      uploadJobs,
      onUploadProgress,
      open,
      targetLocationId,
      sourceLocationId,
    ).then((entries) => {
      if (!isLocationOpened(targetLocationId)) {
        return entries;
      }
      const reflectActions: TS.EditAction[] = entries.map((entry) => ({
        action: 'add',
        entry: entry,
        open: open,
        source: 'upload',
      }));
      setReflectActions(...reflectActions);
      return entries;
    });
  }

  /**
   * Uploads a folder with its subfolders to an S3 location (Electron and
   * web). Existing files are kept: a folder with the same name is merged.
   * @param folder
   * @param targetPath - the folder in which the uploaded one will be placed
   * @param options - what to upload from the .ts folders
   * @param targetLocationId
   * @returns true if everything is uploaded or was already there
   */
  async function uploadFolder(
    folder: UploadFolder,
    targetPath: string,
    options: FolderUploadOptions,
    targetLocationId: string = undefined,
  ): Promise<boolean> {
    const targetLocation = findLocation(targetLocationId);
    if (!targetLocation?.haveObjectStoreSupport()) {
      showNotification(t('core:uploadDirsNotSupported'), 'warning', true);
      return false;
    }
    if (targetLocation.isReadOnly) {
      showNotification(t('core:dndDisabledReadOnlyMode'), 'error', true);
      return false;
    }

    let listing: FolderListing;
    try {
      listing = await folder.list(options);
    } catch (e) {
      console.error('Listing ' + folder.path + ' failed', e);
      showNotification(
        t('core:uploadFolderFailed', { folderName: folder.path }),
        'error',
        false,
      );
      return false;
    }

    const folderKey = joinObjectKey(targetPath, listing.name);
    const existsInTarget = createExistingCheck(targetLocation);
    const controller = new AbortController();
    const showProgress = (percent: number) =>
      dispatch(
        AppActions.setProgress(folderKey, percent, () => controller.abort()),
      );
    showProgress(0);

    const {
      transferred: uploaded,
      skipped,
      failed,
      cancelled,
    } = await transferFiles({
      files: listing.files,
      toTargetPath: (relPath) => joinObjectKey(folderKey, relPath),
      readFile: folder.readFile,
      fileExists: existsInTarget,
      saveFile: (key, content, onProgress) =>
        saveBinaryFilePromise(
          { path: key, locationID: targetLocation.uuid },
          content,
          false,
          (progress, abort) => onProgress(progress.loaded, abort),
          false,
        ),
      onProgress: showProgress,
      controller,
    });
    const notUploaded = [...listing.unreadable, ...failed];

    let foldersCreated = false;
    for (const relPath of listing.emptyDirs) {
      if (controller.signal.aborted) {
        break;
      }
      const dirKey = joinObjectKey(folderKey, relPath);
      try {
        // creating a folder writes its metadata: never do it for existing ones
        if (!(await existsInTarget(dirKey + '/'))) {
          if (!(await targetLocation.createDirectoryPromise(dirKey))) {
            throw new Error('Creating ' + dirKey + ' failed');
          }
          foldersCreated = true;
        }
      } catch (e) {
        console.error('Uploading empty folder failed', e);
        notUploaded.push(relPath || listing.name);
      }
    }

    // the user may have changed the location during the upload
    if (
      (uploaded.length > 0 || foldersCreated) &&
      isLocationOpened(targetLocation.uuid)
    ) {
      const folderEntry = await getAllPropertiesPromise(
        folderKey + '/',
        targetLocation.uuid,
      ).catch(() => undefined);
      const entries = uploaded
        .filter((entry) => !isInMetaFolder(entry.path))
        .map((entry) =>
          enhanceEntry(entry, tagDelimiter, targetLocation.getDirSeparator()),
        );
      setReflectActions(
        ...[
          folderEntry || targetLocation.toFsEntry(folderKey, false),
          ...entries,
        ].map(
          (entry): TS.EditAction => ({
            action: 'add',
            entry,
            open: false,
            source: 'upload',
          }),
        ),
      );
    }

    return reportTransfer(folderKey, 'uploadFolder', controller, {
      name: listing.name,
      transferred: uploaded.map((entry) => entry.path),
      skipped,
      failed: notUploaded,
      cancelled,
    });
  }

  /**
   * Shows the result of a transfer to the user
   * @returns true if nothing is missing in the target
   */
  function reportTransfer(
    progressKey: string,
    /** the texts for uploads and downloads start with it */
    textKey: 'uploadFolder' | 'download',
    controller: AbortController,
    result: {
      name: string;
      transferred: string[];
      skipped: string[];
      failed: string[];
      cancelled: number;
    },
  ): boolean {
    const { name, transferred, skipped, failed, cancelled } = result;
    // the metadata files would only confuse in the numbers shown to the user
    const countFiles = (paths: string[]) =>
      paths.filter((path) => !isInMetaFolder(path)).length;
    const summary = {
      folderName: name,
      uploaded: countFiles(transferred),
      downloaded: countFiles(transferred),
      skipped: countFiles(skipped),
      failed: failed.length,
    };
    if (controller.signal.aborted && cancelled > 0) {
      const message = t(`core:${textKey}Cancelled`, summary);
      dispatch(AppActions.setProgress(progressKey, -1, message));
      showNotification(message, 'warning', true);
      return false;
    }
    if (failed.length > 0) {
      const message = t(`core:${textKey}Incomplete`, summary);
      const examples = failed.slice(0, 5).join(', ');
      dispatch(
        AppActions.setProgress(progressKey, -1, message + ' ' + examples),
      );
      showNotification(message, 'error', false);
      return false;
    }
    dispatch(AppActions.setProgress(progressKey, 100, undefined));
    showNotification(t(`core:${textKey}Completed`, summary), 'default', true);
    return true;
  }

  /**
   * Downloads files and folders from an S3 location to a folder on the device.
   * It only copies, and existing files are kept: a folder with the same name is
   * merged.
   * @param entries - all from the same location
   * @param folder - gets the entries
   * @param options - what to download from the .ts folders
   * @param targetLocationId - the location containing the folder, if known
   * @returns true if everything is downloaded or was already there
   */
  async function downloadEntries(
    entries: TS.FileSystemEntry[],
    folder: DownloadFolder,
    options: FolderUploadOptions,
    targetLocationId: string = undefined,
  ): Promise<boolean> {
    const sourceLocation = findLocation(entries[0]?.locationID);
    if (!sourceLocation?.haveObjectStoreSupport()) {
      return false;
    }
    // the part after the question mark is not shown, it only separates several
    // downloads to the same folder
    const progressKey = folder.path + '?' + getUuid();
    const controller = new AbortController();
    const showProgress = (percent: number) =>
      dispatch(
        AppActions.setProgress(progressKey, percent, () => controller.abort()),
      );
    showProgress(0);

    const listing = await listCloudEntries(sourceLocation, entries, options);
    const { transferred, skipped, failed, cancelled } = await transferFiles({
      files: listing.files,
      toTargetPath: (relPath) => relPath,
      readFile: (key) => readCloudFile(sourceLocation, key),
      fileExists: folder.fileExists,
      saveFile: async (relPath, content) =>
        (await folder.saveFile(relPath, content)) &&
        sourceLocation.toFsEntry(relPath, true),
      onProgress: showProgress,
      controller,
    });
    const notDownloaded = [...listing.unreadable, ...failed];
    for (const relPath of listing.emptyDirs) {
      if (controller.signal.aborted) {
        break;
      }
      try {
        await folder.createFolder(relPath);
      } catch (e) {
        console.error('Creating folder ' + relPath + ' failed', e);
        notDownloaded.push(relPath);
      }
    }

    // the user may have opened the target during the download
    if (targetLocationId && isLocationOpened(targetLocationId)) {
      const names = new Set(
        [...transferred.map((entry) => entry.path), ...listing.emptyDirs]
          .filter((relPath) => !isInMetaFolder(relPath))
          .map((relPath) => relPath.split('/')[0]),
      );
      const added = await Promise.all(
        [...names].map((name) =>
          getAllPropertiesPromise(
            joinPaths(AppConfig.dirSeparator, folder.path, name),
            targetLocationId,
          ).catch(() => undefined),
        ),
      );
      setReflectActions(
        ...added.filter(Boolean).map(
          (entry): TS.EditAction => ({
            action: 'add',
            entry,
            open: false,
            source: 'upload',
          }),
        ),
      );
    }

    return reportTransfer(progressKey, 'download', controller, {
      name: folder.path,
      transferred: transferred.map((entry) => entry.path),
      skipped,
      failed: notDownloaded,
      cancelled,
    });
  }

  function processUploadJobs(
    uploadJobs: job[],
    onUploadProgress?: (progress, response) => void,
    open = true,
    targetLocationId: string = undefined,
    sourceLocationId: string = undefined,
    override = false,
  ): Promise<TS.FileSystemEntry[]> {
    const existsInTarget = getExistingCheck(findLocation(targetLocationId));
    return new Promise((resolve, reject) => {
      const jobsPromises: Promise<TS.FileSystemEntry>[] = uploadJobs.map(
        (job) => {
          // console.log("Selected File: "+JSON.stringify(selection.currentTarget.files[0]));
          // const file = selection.currentTarget.files[0];
          const filePath = job.dst;
          const fileType = job.type;
          const originalPathForThumb = job.originalPathForThumb;

          // TODO try to replace this with <input type="file"
          if (AppConfig.isElectron) {
            return findLocation(sourceLocationId)
              .getFileContentPromise(job.src, 'arraybuffer')
              .then((fileContent) =>
                uploadFile(
                  existsInTarget,
                  filePath,
                  fileType,
                  fileContent,
                  onUploadProgress,
                  false,
                  targetLocationId,
                  override,
                ),
              )
              .catch((err) => {
                if (
                  err &&
                  err.message &&
                  err.message.indexOf(
                    'Error: EISDIR: illegal operation on a directory, read',
                  ) > -1
                ) {
                  const errorMessage = t('core:uploadDirsNotSupported');
                  showNotification(errorMessage, 'warning', true);
                  dispatch(AppActions.setProgress(filePath, -1, errorMessage));
                }
                if (fileType === 'thumb' && originalPathForThumb) {
                  return generateThumbnailPromise(
                    originalPathForThumb,
                    0,
                    currentLocation.loadTextFilePromise,
                    currentLocation.getFileContentPromise,
                    currentLocation.getThumbPath,
                    currentLocation.getDirSeparator(),
                  ).then((dataURL) => {
                    if (dataURL && dataURL.length > 6) {
                      const fileContent = base64ToUint8Array(dataURL);
                      return uploadFile(
                        existsInTarget,
                        filePath,
                        fileType,
                        fileContent,
                        onUploadProgress,
                        false,
                        targetLocationId,
                        override,
                      );
                    }
                    return undefined;
                  });
                }
              });
          }

          return undefined;
        },
      );
      Promise.allSettled(jobsPromises)
        .then((filesProm) => {
          const arrFiles: TS.FileSystemEntry[] = [];
          const arrMeta: TS.FileSystemEntry[] = [];

          filesProm.map((result) => {
            if (result.status !== 'rejected') {
              const file: TS.FileSystemEntry = result.value;
              if (file) {
                if (file.meta) {
                  arrMeta.push(file);
                } else {
                  arrFiles.push(file);
                }
              }
            }
            return true;
          });
          if (arrFiles.length > 0) {
            const numberOfFile = arrFiles.length;
            showNotification(
              numberOfFile + ' ' + 'file(s) successfully imported.',
              // 'Files: ' +
              //   arrFiles.map(file => file.name).toString() +
              //   ' successfully imported.',
              'default',
              true,
            );

            // Enhance entries
            const entriesEnhanced: Promise<TS.FileSystemEntry>[] = arrFiles.map(
              async (file: TS.FileSystemEntry) => {
                const metaFilePath = getMetaFileLocationForFile(
                  file.path,
                  AppConfig.dirSeparator,
                );

                const thumbFilePath = getThumbFileLocationForFile(
                  file.path,
                  AppConfig.dirSeparator,
                );
                if (metaFilePath !== undefined) {
                  for (let i = 0; i < arrMeta.length; i += 1) {
                    const metaFile = arrMeta[i];
                    const metaFilePath = metaFile.path.replace(/[/\\]/g, '');
                    if (metaFilePath === metaFilePath.replace(/[/\\]/g, '')) {
                      // eslint-disable-next-line no-param-reassign
                      file.meta = {
                        ...(file.meta && file.meta),
                        ...metaFile.meta,
                      };
                    } else if (
                      thumbFilePath &&
                      metaFilePath === thumbFilePath.replace(/[/\\]/g, '')
                    ) {
                      const thumbPath = await currentLocation.getURLforPathInt(
                        file.meta.thumbPath,
                      );
                      file.meta = {
                        ...(file.meta && file.meta),
                        thumbPath: thumbPath,
                      };
                    }
                  }
                }
                if (file.meta) {
                  const enhancedEntry: TS.FileSystemEntry = enhanceEntry(
                    file,
                    tagDelimiter,
                    currentLocation?.getDirSeparator(),
                  );
                  return enhancedEntry;
                }
                return file;
              },
            );
            Promise.all(entriesEnhanced).then((entries) => {
              resolve(entries);
            });
          } else {
            reject(undefined);
          }
          return true;
        })
        .catch((err) => {
          console.log('Error import fs: ' + err);
          reject(err);
        });
    });
  }

  function renameDirectory(
    directoryPath: string,
    newDirectoryName: string,
    locationID: string,
  ): Promise<string> {
    return renameDirectoryPromise(
      { path: directoryPath, locationID },
      newDirectoryName,
    )
      .then((newDirPath) => {
        if (currentDirectoryPath === directoryPath) {
          openDirectory(newDirPath);
        }

        showNotification(
          `Renaming directory ${extractDirectoryName(
            directoryPath,
            currentLocation?.getDirSeparator(),
          )} successful.`,
          'default',
          true,
        );
        return newDirPath;
      })
      .catch((error) => {
        console.log('Error while renaming directory: ' + error);
        const reason =
          typeof error === 'string' ? error : error?.message || String(error);
        const targetExists = /exists\. Renaming of/i.test(reason);
        const dirName = extractDirectoryName(
          directoryPath,
          currentLocation?.getDirSeparator(),
        );
        showNotification(
          targetExists
            ? `Cannot rename '${dirName}': a directory with the new name already exists.`
            : `Error renaming directory '${dirName}': ${reason}`,
          'error',
          true,
        );
        throw error;
      });
  }

  function renameFile(
    filePath: string,
    newFilePath: string,
    locationID: string,
    reflect = true,
  ): Promise<boolean> {
    return renameFilePromise(
      filePath,
      newFilePath,
      locationID,
      undefined,
      false,
    )
      .then(() => {
        // const newFilePathFromPromise = result[1];
        console.info('File renamed ' + filePath + ' to ' + newFilePath);
        showNotification(t('core:renamingSuccessfully'), 'default', true);
        // Update sidecar file and thumb
        return renameFilesPromise(
          [
            [
              getMetaFileLocationForFile(
                filePath,
                currentLocation?.getDirSeparator(),
              ),
              getMetaFileLocationForFile(
                newFilePath,
                currentLocation?.getDirSeparator(),
              ),
            ],
            [
              getThumbFileLocationForFile(
                filePath,
                currentLocation?.getDirSeparator(),
                false,
              ),
              getThumbFileLocationForFile(
                newFilePath,
                currentLocation?.getDirSeparator(),
                false,
              ),
            ],
            [
              getMetaContentFileLocation(
                filePath,
                currentLocation?.getDirSeparator(),
              ),
              getMetaContentFileLocation(
                newFilePath,
                currentLocation?.getDirSeparator(),
              ),
            ],
          ],
          locationID,
          undefined,
          false,
        )
          .then(() => {
            console.info(
              'Renaming meta file and thumb successful from ' +
                filePath +
                ' to:' +
                newFilePath,
            );
            if (reflect) {
              return getAllPropertiesPromise(newFilePath).then(
                (fsEntry: TS.FileSystemEntry) => {
                  if (reflect) {
                    setReflectActions({
                      action: 'update',
                      entry: fsEntry,
                      oldEntryPath: filePath,
                    });
                  }
                  return true;
                },
              );
            }
            return true;
          })
          .catch((err) => {
            console.log(
              'Renaming meta file and thumb failed from ' +
                filePath +
                ' to:' +
                newFilePath,
              err,
            );
            return false;
          });
      })
      .catch((error) => {
        console.log(`Error while renaming file ${filePath}`, error);
        showNotification(
          `Error while renaming file ${filePath}: ` + error.message,
          'error',
          true,
        );
        return false;
      });
  }

  function openFileNatively(selectedFile?: string) {
    if (selectedFile === undefined) {
      if (selectedEntries && selectedEntries.length > 0) {
        const fsEntry = selectedEntries[selectedEntries.length - 1];
        openFsEntryNatively(fsEntry);
      }
    } else {
      openFsEntryNatively(currentLocation.toFsEntry(selectedFile, true));
    }
  }

  function openFsEntryNatively(fsEntry: TS.FileSystemEntry) {
    if (fsEntry.isFile) {
      if (AppConfig.isNativeMobile) {
        currentLocation.openFile(fsEntry);
      } else {
        openFileMessage(fsEntry.path, warningOpeningFilesExternally);
      }
    } else {
      openDirectoryMessage(fsEntry.path);
    }
  }

  function duplicateFile(selectedFilePath: string) {
    if (selectedFilePath) {
      const dirPath = extractContainingDirectoryPath(
        selectedFilePath,
        currentLocation?.getDirSeparator(),
      );

      const fileName = extractFileName(
        selectedFilePath,
        currentLocation?.getDirSeparator(),
      );

      const extractedTags = extractTags(
        selectedFilePath,
        tagDelimiter,
        currentLocation?.getDirSeparator(),
      );
      extractedTags.push('copy');
      extractedTags.push(formatDateTime4Tag(new Date(), true));

      const newFilePath = joinPaths(
        currentLocation?.getDirSeparator(),
        dirPath,
        generateFileName(
          fileName,
          extractedTags,
          tagDelimiter,
          currentLocation?.getDirSeparator(),
          prefixTagContainer,
          filenameTagPlacedAtEnd,
        ),
      );

      copyFilePromise(selectedFilePath, newFilePath)
        /*.then(() => {
          return openDirectory(dirPath);
        })*/
        .catch((error) => {
          showNotification(
            t('core:errorCreatingDuplicate', { message: error.message }),
          );
        });
    } else {
      showNotification(t('core:unableToDuplicateNoFile'));
    }
  }

  function saveCurrentLocationMetaData(
    path: string,
    metaData: any,
  ): Promise<TS.FileSystemEntryMeta> {
    return currentLocation
      .checkFileEncryptedPromise(path)
      .then((encryption) =>
        currentLocation
          .getPropertiesPromise(path, encryption)
          .then((entryProperties) =>
            saveMetaDataPromise(entryProperties, metaData),
          ),
      );
  }
  /**
   * @param entry
   * @param metaData - this will override existing meta data
   * @param reflect
   * @param silent no message if it is not saved, for writes the user did not ask for
   * @returns undefined if it is not saved
   */
  async function saveMetaDataPromise(
    entry: TS.FileSystemEntry,
    metaData: any,
    reflect = true,
    silent = false,
  ): Promise<TS.FileSystemEntryMeta> {
    const location = findLocation(entry.locationID);
    const notifyNotSaved = (err) => {
      if (!silent) {
        showNotification(
          t('core:genericError', {
            message: getErrorReason(err),
            interpolation: { escapeValue: false }, // it contains a path
          }),
          'error',
          true,
        );
      }
    };
    //const cleanedMetaData = cleanMetaData(metaData);
    if (entry) {
      let metaFilePath;
      if (entry.isFile) {
        metaFilePath = getMetaFileLocationForFile(
          entry.path,
          location.getDirSeparator(),
        );
        // check and create meta folder if not exist
        const metaFolder = getMetaDirectoryPath(
          extractContainingDirectoryPath(
            entry.path,
            location.getDirSeparator(),
          ),
          location.getDirSeparator(),
        );
        const metaExist = await location.getPropertiesPromise(metaFolder);
        if (!metaExist) {
          try {
            await createDirectoryPromise(metaFolder, location.uuid);
          } catch (err) {
            // e.g. EPERM inside macOS .app bundles or other protected folders
            console.log('Cannot create meta folder ' + metaFolder + ': ' + err);
            notifyNotSaved(err);
            return undefined;
          }
        }
      } else {
        // check and create meta folder if not exist
        // todo not need to check if folder exist first createDirectoryPromise() recursively will skip creation of existing folders https://nodejs.org/api/fs.html#fs_fs_mkdir_path_options_callback
        const metaDirectoryPath = getMetaDirectoryPath(
          entry.path,
          location.getDirSeparator(),
        );
        const metaDirectoryProperties =
          await location.getPropertiesPromise(metaDirectoryPath);
        if (!metaDirectoryProperties) {
          try {
            await createDirectoryPromise(
              metaDirectoryPath,
              location.uuid,
              false,
            );
          } catch (err) {
            // e.g. EPERM inside macOS .app bundles or other protected folders
            console.log(
              'Cannot create meta folder ' + metaDirectoryPath + ': ' + err,
            );
            notifyNotSaved(err);
            return undefined;
          }
        }

        metaFilePath = getMetaFileLocationForDir(
          entry.path,
          location.getDirSeparator(),
        );
      }
      const meta = mergeFsEntryMeta(
        entry.isFile
          ? metaData
          : withDefaultColumns(
              metaData,
              getColumnsOfCurrentDirectory(entry.path, location.uuid),
            ),
      );
      const content = JSON.stringify(cleanMetaData(meta), null, 2);
      return saveTextFilePromise(
        { path: metaFilePath, locationID: entry.locationID },
        content,
        reflect,
      )
        .then((success) => {
          if (success) {
            reflectUpdateSidecarMeta(entry.path, meta);
          }
          return meta;
        })
        .catch((err) => {
          console.log('Error ' + entry.path + ' with ' + err);
          notifyNotSaved(err);
          return undefined;
        });
    }
    return Promise.reject(new Error('file not found' + entry.path));
  }

  /**
   * @param path
   * @param id FileSystemEntry.uuid
   * @param location
   */
  function getMetadataID(
    path: string,
    id: string,
    location: CommonLocation,
    isFile: boolean,
  ): Promise<string> {
    return getMetadata(path, id, location, isFile)
      .then((metaData) => metaData.id)
      .catch((err) => {
        console.log('Error getting metadata id: ' + err);
        return '';
      });
  }

  async function getMetadata(
    path: string,
    id: string,
    location: CommonLocation,
    isFile: boolean,
  ): Promise<TS.FileSystemEntryMeta> {
    const isMetaPath =
      path.indexOf(location.getDirSeparator() + AppConfig.metaFolder) !== -1 ||
      path.indexOf(AppConfig.metaFolder + location.getDirSeparator()) !== -1;

    const stored = await loadEntryMeta(location, path, isFile).catch((err) => {
      // nothing is known about the stored metadata, so it stays as it is
      console.warn('Cannot read the metadata of ' + path, err);
      return null;
    });
    if (stored?.id) {
      return stored;
    }
    if (stored !== null && !location.isReadOnly && (stored || !isMetaPath)) {
      // store the id, so it is the same in the next session
      const meta = await saveFsEntryMeta(
        location.toFsEntry(path, isFile),
        { ...stored, id: id },
        true,
      ).catch(() => undefined);
      return meta ?? { id: id };
    }
    return { id: id };
  }

  /**
   * Loads metadata that is changed and saved again. If it cannot be read, the
   * user is notified and it rejects: saving would replace what is stored.
   * @returns undefined if there is no metadata yet
   */
  async function loadMetaForEdit(
    location: CommonLocation,
    path: string,
    isFile: boolean,
  ): Promise<TS.FileSystemEntryMeta | undefined> {
    try {
      return await loadEntryMeta(location, path, isFile);
    } catch (err) {
      console.log('Cannot read the metadata of ' + path, err);
      showNotification(
        t('core:genericError', { message: err?.message ?? err }),
        'error',
        true,
      );
      throw err;
    }
  }

  /**
   * @param entry
   * @param meta
   * @param silent see saveMetaDataPromise
   * @returns undefined if it is not saved, the user is already notified
   */
  async function saveFsEntryMeta(
    entry: TS.FileSystemEntry,
    meta: any,
    silent = false,
  ): Promise<TS.FileSystemEntryMeta> {
    const location = findLocation(entry.locationID);
    if (location?.isReadOnly) {
      return undefined;
    }
    let fsEntryMeta: TS.FileSystemEntryMeta | undefined;
    try {
      fsEntryMeta = await loadMetaForEdit(location, entry.path, entry.isFile);
    } catch (err) {
      return undefined;
    }
    if (!fsEntryMeta) {
      return saveMetaDataPromise(entry, mergeFsEntryMeta(meta), true, silent);
    }
    if (
      Pro &&
      revisionsEnabled &&
      !isMeta(entry.path) &&
      meta.description !== undefined
    ) {
      const uuid = entry.isFile ? entry.uuid : entry.meta?.id;
      getMetadataID(entry.path, uuid, location, entry.isFile).then((id) => {
        if (fsEntryMeta.description) {
          const backupDir = getBackupDir(entry);
          location.listDirectoryPromise(backupDir, []).then((backup) => {
            const haveBackup = backup.some((b) =>
              b.path.endsWith(AppConfig.sidecarRevisionExtension),
            );
            if (!haveBackup) {
              // init description
              const targetPath = entry.isFile
                ? getBackupFileLocation(
                    entry.path,
                    id,
                    location.getDirSeparator(),
                  )
                : getBackupFolderLocation(
                    entry.path,
                    id,
                    location.getDirSeparator(),
                  );
              saveTextFilePromise(
                {
                  path: targetPath + AppConfig.sidecarRevisionExtension,
                  locationID: entry.locationID,
                },
                JSON.stringify({ description: fsEntryMeta.description }),
                false,
              );
            }
          });
        }
        // wait 5ms in order ot get older timestamp
        setTimeout(() => {
          const targetPath = entry.isFile
            ? getBackupFileLocation(entry.path, id, location.getDirSeparator())
            : getBackupFolderLocation(
                entry.path,
                id,
                location.getDirSeparator(),
              );
          saveTextFilePromise(
            {
              path: targetPath + AppConfig.sidecarRevisionExtension,
              locationID: entry.locationID,
            },
            JSON.stringify({
              description: meta.description,
              ...(author && { author: author }),
            }),
            false,
          );
        }, 5);
      });
    }
    return saveMetaDataPromise(
      entry,
      {
        ...fsEntryMeta,
        ...meta,
        lastUpdated: new Date().getTime(),
      },
      true,
      silent,
    );
  }

  async function savePerspective(
    entry: TS.FileSystemEntry,
    perspective: TS.PerspectiveType,
  ): Promise<TS.FileSystemEntryMeta> {
    const stored = await loadMetaForEdit(
      findLocation(entry.locationID),
      entry.path,
      entry.isFile,
    );
    let updatedFsEntryMeta: TS.FileSystemEntryMeta;
    if (!stored) {
      updatedFsEntryMeta = mergeFsEntryMeta({ perspective });
    } else if (perspective && perspective !== 'unspecified') {
      updatedFsEntryMeta = { ...stored, perspective };
    } else {
      const { perspective: remove, ...rest } = stored;
      updatedFsEntryMeta = rest;
    }
    await saveMetaDataPromise(entry, updatedFsEntryMeta);
    return updatedFsEntryMeta;
  }

  async function removeFolderCustomSettings(
    path: string,
    perspective: string,
  ): Promise<TS.FileSystemEntryMeta> {
    const stored = await loadMetaForEdit(currentLocation, path, false);
    const perspectiveSettings = {
      ...stored?.perspectiveSettings,
      [perspective]: undefined,
    };
    const updatedFsEntryMeta: TS.FileSystemEntryMeta = stored
      ? { ...stored, perspectiveSettings }
      : mergeFsEntryMeta({ perspectiveSettings });
    await saveCurrentLocationMetaData(path, updatedFsEntryMeta);
    return updatedFsEntryMeta;
  }

  function setAutoSave(entry: TS.FileSystemEntry, autoSave: boolean) {
    return saveFsEntryMeta(entry, { autoSave }).then((meta) => {
      if (meta) {
        const action: TS.EditMetaAction = {
          action: 'autoSaveChange',
          entry: {
            ...entry,
            meta: { ...(entry.meta && entry.meta), ...meta },
          },
        };
        setReflectMetaActions(action);
        return true;
      }
      return false;
    });
  }

  function saveDirectoryPerspective(
    entry: TS.FileSystemEntry,
    perspective: TS.PerspectiveType,
  ): Promise<boolean> {
    return saveFsEntryMeta(entry, { perspective }).then((meta) => {
      if (meta) {
        const action: TS.EditMetaAction = {
          action: 'perspectiveChange',
          entry: {
            ...entry,
            meta: { ...(entry.meta && entry.meta), ...meta },
          },
        };
        setReflectMetaActions(action);
        return true;
      }
      return false;
    });
  }

  function setDescriptionChange(
    entry: TS.FileSystemEntry,
    description: string,
  ): Promise<boolean> {
    return saveFsEntryMeta(entry, { description }).then((meta) => {
      if (meta) {
        const action: TS.EditMetaAction = {
          action: 'descriptionChange',
          entry: {
            ...entry,
            meta: { ...(entry.meta && entry.meta), ...meta },
          },
        };
        setReflectMetaActions(action);
        return true;
      }
      return false;
    });
  }

  function setBackgroundImageChange(entry: TS.FileSystemEntry) {
    if (
      currentLocation?.haveObjectStoreSupport() ||
      currentLocation?.haveWebDavSupport()
    ) {
      // reload cache
      const folderBgndPath = getBgndFileLocationForDirectory(
        entry.path,
        currentLocation?.getDirSeparator(),
      );
      currentLocation
        .generateURLforPath(folderBgndPath, 86400)
        .then(() => setBackgroundImageChangeAction(entry));
    } else {
      setBackgroundImageChangeAction(entry);
    }
  }

  function setBackgroundImageChangeAction(entry: TS.FileSystemEntry) {
    const action: TS.EditMetaAction = {
      action: 'bgdImgChange',
      entry: {
        ...entry,
        meta: {
          ...(entry.meta && entry.meta),
          lastUpdated: new Date().getTime(),
        },
      },
    };
    setReflectMetaActions(action);
  }

  function setBackgroundColorChange(
    entry: TS.FileSystemEntry,
    color: string,
  ): Promise<boolean> {
    return saveFsEntryMeta(entry, { color }).then((meta) => {
      if (meta) {
        const action: TS.EditMetaAction = {
          action: 'bgdColorChange',
          entry: {
            ...entry,
            meta: { ...(entry.meta && entry.meta), ...meta },
          },
        };
        setReflectMetaActions(action);
        return true;
      }
      return false;
    });
  }

  function setThumbnailImageChange(entry: TS.FileSystemEntry) {
    const location = findLocation(entry.locationID);
    if (
      location &&
      (location?.haveObjectStoreSupport() || location?.haveWebDavSupport())
    ) {
      // reload cache
      if (entry.isFile) {
        location.delUrlCache(entry.meta.thumbPath);
        setThumbnailImageChangeAction(entry);
      } else {
        // reload cache for folder
        const folderThumbPath = getThumbFileLocationForDirectory(
          entry.path,
          location?.getDirSeparator(),
        );
        location
          .generateURLforPath(folderThumbPath, 86400)
          .then(() => setThumbnailImageChangeAction(entry));
      }
    } else {
      setThumbnailImageChangeAction(entry);
    }
  }

  function setThumbnailImageChangeAction(entry: TS.FileSystemEntry) {
    const action: TS.EditMetaAction = {
      action: 'thumbChange',
      entry: {
        ...entry,
        meta: { ...entry.meta, lastUpdated: new Date().getTime() },
      },
    };
    setReflectMetaActions(action);
  }

  /**
   * @param filePath
   * @param directoryPath
   * return Promise<directoryPath> of directory in order to open Folder properties next
   */
  function setFolderBackgroundPromise(
    filePath: string,
    directoryPath: string,
  ): Promise<string> {
    const folderBgndPath = getBgndFileLocationForDirectory(
      directoryPath,
      currentLocation?.getDirSeparator(),
    );

    return generateImageThumbnail(
      filePath,
      currentLocation.getFileContentPromise,
      currentLocation?.getDirSeparator(),
      AppConfig.maxBgndSize,
    ) // 4K -> 3840, 2K -> 2560
      .then((base64Image) => {
        if (base64Image) {
          const data = base64ToUint8Array(base64Image);
          return saveBinaryFilePromise({ path: folderBgndPath }, data, true)
            .then(() => {
              // props.setLastBackgroundImageChange(new Date().getTime());
              return directoryPath;
            })
            .catch((error) => {
              console.log('Save to file failed ', error);
              return Promise.reject(error);
            });
        }
      })
      .catch((error) => {
        console.log('Background generation failed ', error);
        return Promise.reject(error);
      });
  }

  /**
   *
   * @param entry
   * @param columnFiles if = undefined toTop ordered
   * @param filePath
   */
  function reorderColumn(
    entry: TS.FileSystemEntry,
    columnFiles: TS.OrderVisibilitySettings[] = undefined,
    filePath = undefined,
  ): Promise<TS.OrderVisibilitySettings[]> {
    const dirPath = extractContainingDirectoryPath(
      filePath ? filePath : entry.path,
    );

    return pushFileOrder(
      dirPath,
      {
        uuid: entry.uuid,
        name: extractFileName(entry.path, currentLocation?.getDirSeparator()),
      },
      columnFiles,
    )
      .then((updatedFsEntryMeta) => {
        return saveCurrentLocationMetaData(dirPath, updatedFsEntryMeta)
          .then((saved) => {
            return saved ? updatedFsEntryMeta.customOrder.files : undefined;
          })
          .catch((err) => {
            console.log('Error adding files for ' + dirPath + ' with ' + err);
            return undefined;
          });
      })
      .catch((error) => {
        console.log('Error reorderTop ' + error);
        return undefined;
      });
  }

  /**
   * @param dir
   * @param parentDirPath the current directory if undefined
   * @param visible sets the visibility instead of switching it
   */
  function toggleDirVisibility(
    dir: TS.OrderVisibilitySettings,
    parentDirPath: string = undefined,
    visible: boolean = undefined,
  ) {
    if (Pro) {
      const currentDirPath = parentDirPath
        ? parentDirPath
        : currentDirectoryPath;
      toggleDirectoryVisibility(currentDirPath, dir, visible)
        .then((updatedFsEntryMeta) =>
          saveCurrentLocationMetaData(currentDirPath, updatedFsEntryMeta).then(
            (saved) => {
              if (!saved) {
                return; // the user is already notified
              }
              const folders = updatedFsEntryMeta.customOrder?.folders;
              if (folders) {
                setCurrentDirectoryDirs(folders);
              }
              const action: TS.PerspectiveActions = { action: 'reload' };
              setActions(action);
            },
          ),
        )
        .catch((err) => {
          console.log(
            'Error adding dirs for ' + currentDirPath + ' with ' + err,
          );
        });
    }
  }

  /**
   * @param currentDirPath
   * @param dir
   * @param visible sets the visibility instead of switching it
   * return updatedFsEntryMeta
   */
  async function toggleDirectoryVisibility(
    currentDirPath: string,
    dir: TS.OrderVisibilitySettings,
    visible: boolean = undefined,
  ): Promise<TS.FileSystemEntryMeta> {
    // without stored columns the default ones are on screen
    const shownColumns = getColumnsOfCurrentDirectory(
      currentDirPath,
      currentLocation?.uuid,
      true,
    );
    const stored = await loadMetaForEdit(
      currentLocation,
      currentDirPath,
      false,
    );
    const customOrder: TS.CustomOrder = stored?.customOrder ?? {};
    const columns =
      customOrder.folders?.length > 0 ? customOrder.folders : shownColumns;
    return mergeFsEntryMeta({
      ...stored,
      customOrder: {
        ...customOrder,
        folders: toggleColumn(columns ?? [], dir, visible),
      },
    });
  }

  function reflectRenameVisibility(
    oldDirPath: string,
    newDirPath: string,
  ): void {
    if (oldDirPath !== newDirPath) {
      const parentDirectory = extractContainingDirectoryPath(
        //extractParentDirectoryPath(
        oldDirPath,
        currentLocation?.getDirSeparator(),
      );
      const oldDir = extractDirectoryName(
        oldDirPath,
        currentLocation?.getDirSeparator(),
      );
      currentLocation
        .loadMetaDataPromise(parentDirectory)
        .then((fsEntryMeta) => {
          const customOrder: TS.CustomOrder = fsEntryMeta.customOrder
            ? fsEntryMeta.customOrder
            : {};

          //let dirs: TS.OrderVisibilitySettings[] = [dir];
          if (customOrder.folders && customOrder.folders.length > 0) {
            const index = customOrder.folders.findIndex(
              (col) => col.name === oldDir,
            );
            if (index !== -1) {
              const newDir = extractDirectoryName(
                newDirPath,
                currentLocation?.getDirSeparator(),
              );
              customOrder.folders[index] = {
                ...customOrder.folders[index],
                name: newDir,
              };
              const updatedFsEntryMeta = {
                ...fsEntryMeta,
                customOrder: { ...customOrder, folders: customOrder.folders },
              };

              saveCurrentLocationMetaData(parentDirectory, updatedFsEntryMeta)
                .then(() => {
                  const folders = updatedFsEntryMeta.customOrder?.folders;
                  if (folders) {
                    setCurrentDirectoryDirs(folders);
                  }
                  const action: TS.PerspectiveActions = { action: 'reload' };
                  setActions(action);
                })
                .catch((err) => {
                  console.log(
                    'Error adding dirs for ' + parentDirectory + ' with ' + err,
                  );
                });
            }
          }
        })
        .catch((ex) => {
          console.log(ex);
          // no metadata yet: the renamed column is known only in memory
          const columns = getColumnsOfCurrentDirectory(
            parentDirectory,
            currentLocation?.uuid,
            true,
          );
          if (columns?.some((col) => col.name === oldDir)) {
            setCurrentDirectoryDirs(
              renameColumn(
                columns,
                oldDir,
                extractDirectoryName(
                  newDirPath,
                  currentLocation?.getDirSeparator(),
                ),
              ),
            );
            setActions({ action: 'reload' });
          }
        });
    }
  }

  async function getDirectoryOrder(
    path: string,
    dirs: Array<TS.FileSystemEntry>,
  ): Promise<TS.FileSystemEntryMeta> {
    const dirsArray: Array<TS.OrderVisibilitySettings> = dirs
      .filter((dir) => dir !== undefined)
      .map((dir) => ({ uuid: dir.uuid, name: dir.name }));
    const stored = await loadMetaForEdit(currentLocation, path, false);
    return {
      ...(stored ?? { id: getUuid() }),
      customOrder: { ...stored?.customOrder, folders: dirsArray },
    };
  }

  async function getFilesOrder(
    entry: TS.FileSystemEntry,
    filesArray: Array<TS.FileSystemEntry>,
  ): Promise<TS.FileSystemEntryMeta> {
    const files: Array<TS.OrderVisibilitySettings> = filesArray
      .filter((f) => f.isFile)
      .map((file) => ({
        uuid: file.uuid,
        name: file.name,
      }));
    const stored = await loadMetaForEdit(currentLocation, entry.path, false);
    return {
      ...(stored ?? { id: entry.uuid || getUuid() }),
      customOrder: { ...stored?.customOrder, files: files },
    };
  }

  /**
   * @param path
   * @param file
   * @param files === undefined toTop else toBottom
   */
  async function pushFileOrder(
    path: string,
    file: TS.OrderVisibilitySettings,
    files: Array<TS.OrderVisibilitySettings> = undefined,
  ): Promise<TS.FileSystemEntryMeta> {
    const stored = await loadMetaForEdit(currentLocation, path, false);
    const orderedFiles = (stored?.customOrder?.files ?? []).filter(
      (f) => f.name !== file.name,
    );
    const orderFiles = files
      ? [
          ...orderedFiles,
          ...files.filter(
            (f) =>
              f.name !== file.name &&
              !orderedFiles.some((ff) => ff.name === f.name),
          ),
          file,
        ]
      : [file, ...orderedFiles];
    return {
      ...(stored ?? { id: getUuid() }),
      customOrder: { ...stored?.customOrder, files: orderFiles },
    };
  }

  const context = useMemo(() => {
    return {
      createDirectory,
      deleteEntries,
      deleteDirectory,
      deleteFile,
      moveDirs,
      moveFiles,
      copyDirs,
      copyFiles,
      downloadUrl,
      downloadUrlAs,
      inspectUrl,
      probeContentType,
      downloadFsEntry,
      downloadEntries,
      uploadFilesAPI,
      uploadFiles,
      uploadFolder,
      uploadMeta,
      renameDirectory,
      renameFile,
      openFileNatively,
      duplicateFile,
      saveCurrentLocationMetaData,
      saveMetaDataPromise,
      getMetadata,
      getMetadataID,
      saveFsEntryMeta,
      savePerspective,
      removeFolderCustomSettings,
      setAutoSave,
      setDescriptionChange,
      saveDirectoryPerspective,
      setBackgroundImageChange,
      setBackgroundColorChange,
      setThumbnailImageChange,
      setFolderBackgroundPromise,
      toggleDirVisibility,
      reflectRenameVisibility,
      getDirectoryOrder,
      getFilesOrder,
      pushFileOrder,
      reorderColumn,
    };
  }, [
    warningOpeningFilesExternally,
    currentDirectoryPath,
    filenameTagPlacedAtEnd,
  ]);

  return (
    <IOActionsContext.Provider value={context}>
      {children}
    </IOActionsContext.Provider>
  );
};
