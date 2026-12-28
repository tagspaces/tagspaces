/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2017-present TagSpaces GmbH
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
import { useFileUploadDialogContext } from '-/components/dialogs/hooks/useFileUploadDialogContext';
import { useMenuContext } from '-/components/dialogs/hooks/useMenuContext';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useDirectoryContentContext } from '-/hooks/useDirectoryContentContext';
import { useEditedEntryMetaContext } from '-/hooks/useEditedEntryMetaContext';
import { useFileUploadContext } from '-/hooks/useFileUploadContext';
import { useIOActionsContext } from '-/hooks/useIOActionsContext';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import { actions as AppActions, AppDispatch } from '-/reducers/app';
import { getLocalFolder } from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import { getDroppedEntries, getDroppedFolder } from '-/utils/browserFolder';
import type { UploadFolder } from '-/utils/folderUpload';
import { alpha, useTheme } from '@mui/material/styles';
import { extractFileExtension } from '@tagspaces/tagspaces-common/paths';
import { getUuid } from '@tagspaces/tagspaces-common/utils-io';
import { Identifier } from 'dnd-core';
import React, { ReactNode } from 'react';
import { DropTargetMonitor, useDrop } from 'react-dnd';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';
import { CommonLocation } from '-/utils/CommonLocation';

type DragItem = { files: File[]; items: DataTransferItemList };
type DragProps = {
  isActive: boolean;
  handlerId: Identifier | null;
};

interface Props {
  children: ReactNode;
  accepts: Array<string>;
  directoryPath?: string;
  locationId?: string;
  style?: React.CSSProperties;
}

function TargetFileBox(props: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const dispatch: AppDispatch = useDispatch();
  const { openFileUploadDialog } = useFileUploadDialogContext();
  const { findLocalLocation, findLocation } = useCurrentLocationContext();
  const { setMetaUpload, openFolderUpload } = useFileUploadContext();
  const { uploadFilesAPI, uploadMeta } = useIOActionsContext();
  const { showNotification } = useNotificationContext();
  const { setReflectMetaActions } = useEditedEntryMetaContext();
  const { currentDirectoryPath } = useDirectoryContentContext();
  const { openMoveCopyFilesDialog } = useMenuContext();
  //const ref = useRef<HTMLDivElement>(null);
  const { children, accepts, directoryPath, style, locationId } = props;
  // the path of a location is empty if it shows the whole bucket
  const dirPath = directoryPath || (locationId ? '' : currentDirectoryPath);

  const onUploadProgress = (progress, abort, fileName) => {
    dispatch(AppActions.onUploadProgress(progress, abort, fileName));
  };

  const handleCopyFiles = (
    files: Array<File>,
    targetLocation: CommonLocation,
  ) => {
    if (files) {
      console.log('Dropped files: ' + JSON.stringify(files));
      if (dirPath === undefined) {
        showNotification(
          t('core:importingFilesFailedNoFolderOpen'),
          'error',
          true,
        );
        return Promise.reject(
          new Error(
            'Importing files failed, because no folder is opened in TagSpaces!',
          ),
        );
      }
      dispatch(AppActions.resetProgress());
      openFileUploadDialog(undefined, undefined);
      const localLocation = findLocalLocation();
      const sourceLocationId = localLocation ? localLocation.uuid : undefined;
      return uploadFilesAPI(
        files,
        dirPath,
        onUploadProgress,
        false,
        false,
        targetLocation.uuid,
        sourceLocationId,
      )
        .then((fsEntries: Array<TS.FileSystemEntry>) => {
          setMetaUpload(() =>
            uploadMeta(
              files.map((f) => f.path),
              dirPath,
              onUploadProgress,
              false,
              targetLocation.uuid,
              sourceLocationId,
            ),
          );
          const actions: TS.EditMetaAction[] = fsEntries.map((entry) => ({
            action: 'thumbGenerate',
            entry: entry,
          }));
          setReflectMetaActions(...actions);
          return true;
        })
        .catch((error) => {
          console.log('uploadFiles', error);
        });
    }
    return Promise.reject(new Error('on files'));
  };

  /** Finds the folders in the dropped files, undefined stands for a file */
  async function findFolders(
    files: Array<File>,
    items: DataTransferItemList,
  ): Promise<(UploadFolder | undefined)[]> {
    if (AppConfig.isElectron) {
      return Promise.all(
        files.map((file) =>
          window.electronIO.ipcRenderer
            .invoke('isDirectory', file.path)
            .then((isDir) => (isDir ? getLocalFolder(file.path) : undefined))
            .catch(() => undefined),
        ),
      );
    }
    return getDroppedEntries(items).map((entry) =>
      entry?.isDirectory
        ? getDroppedFolder(entry as FileSystemDirectoryEntry)
        : undefined,
    );
  }

  /** S3 only: dropped folders are uploaded separately from the files */
  async function handleCloudDrop(
    files: Array<File>,
    items: DataTransferItemList,
    targetLocation: CommonLocation,
  ) {
    const found = targetLocation?.haveObjectStoreSupport()
      ? await findFolders(files, items)
      : [];
    const folders = found.filter(Boolean);
    const onlyFiles = files.filter((_, i) => !found[i]);
    if (folders.length > 0) {
      openFolderUpload(
        dirPath,
        targetLocation.uuid,
        folders,
        onlyFiles.length > 0,
      );
    }
    return onlyFiles.length > 0
      ? handleCopyFiles(onlyFiles, targetLocation)
      : true;
  }

  function openDropChoiceDialog(
    files: File[],
    targetDirPath: string,
    targetLocationUuid: string,
  ) {
    const isDirsPromise: Promise<boolean[]> = AppConfig.isElectron
      ? Promise.all(
          files.map((file) =>
            window.electronIO.ipcRenderer.invoke('isDirectory', file.path),
          ),
        )
      : Promise.resolve(files.map(() => true));
    return isDirsPromise.then((isDirsArray) => {
      const entries: TS.FileSystemEntry[] = files
        .map((file, index) => ({
          uuid: getUuid(),
          name: file.name,
          path: file.path,
          isFile: !isDirsArray[index],
          extension: extractFileExtension(file.path),
          size: file.size,
          cdt: (file as any).cdt,
          lmdt: file.lastModified,
        }))
        .filter((entry) => entry.isFile);
      if (entries.length === 0) {
        return;
      }
      openMoveCopyFilesDialog(entries, targetDirPath, targetLocationUuid, true);
    });
  }

  const [collectedProps, drop] = useDrop<DragItem, unknown, DragProps>(
    () => ({
      accept: accepts,
      drop: ({ files, items }, m) => {
        const didDrop = m.didDrop();
        if (didDrop) {
          return;
        }

        if (files && files.length) {
          if (AppConfig.isElectron) {
            files = files.map((file) => {
              if (!file.path) {
                file.path = window.electronIO.ipcRenderer.getPathForFile(file);
              }
              return file;
            });
          }
          const targetLocation = findLocation(locationId);
          if (targetLocation?.isReadOnly) {
            showNotification(t('core:dndDisabledReadOnlyMode'), 'error', true);
            return;
          }
          if (
            AppConfig.isElectron &&
            !targetLocation.haveObjectStoreSupport() &&
            !targetLocation.haveWebDavSupport()
          ) {
            return openDropChoiceDialog(files, dirPath, targetLocation.uuid);
          } else {
            return handleCloudDrop(files, items, targetLocation);
          }
        }
      },
      collect: (m: DropTargetMonitor) => ({
        handlerId: m.getHandlerId(),
        /*isOver: m.isOver(),*/
        isActive: m.isOver({ shallow: true }) && m.canDrop(),
      }),
    }),
    [dirPath, directoryPath, locationId],
  );

  const { isActive, handlerId } = collectedProps;
  return (
    <div
      ref={(node) => {
        drop(node);
      }}
      style={{
        ...style,
        ...(isActive && {
          // boxShadow: 'inset 0px 0px 0 5px ' + theme.palette.primary.main,
          borderRadius: 5,
          backgroundColor: alpha(theme.palette.primary.main, 0.7),
        }),
      }}
    >
      {children}
    </div>
  );
}

export default TargetFileBox;
