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

import FileUploadContainer, {
  FileUploadContainerRef,
} from '-/components/FileUploadContainer';
import TransferDialog from '-/components/dialogs/TransferDialog';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useIOActionsContext } from '-/hooks/useIOActionsContext';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import { actions as AppActions, getProgress } from '-/reducers/app';
import { selectUploadFolder } from '-/services/utils-io';
import type { FolderUploadOptions } from '-/utils/folderListing';
import type { UploadFolder } from '-/utils/folderUpload';
import React, { createContext, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'react-redux';

type FolderUpload = {
  folders: UploadFolder[];
  targetPath: string;
  locationId?: string;
  keepProgress?: boolean;
};

type FileUploadContextData = {
  openFileUpload: (dPath: string) => void;
  openCameraCapture: (dPath: string) => void;
  /**
   * Asks how to upload local folders to an S3 location and uploads them
   * (Electron and web). Without `folders` the user selects a folder first.
   * `keepProgress`: files dropped together with the folders are uploaded too,
   * do not clear their progress and the offer to transfer their sidecar files.
   */
  openFolderUpload: (
    targetPath: string,
    locationId?: string,
    folders?: UploadFolder[],
    keepProgress?: boolean,
  ) => void;
  uploadMeta: () => void;
  setMetaUpload: (mUpload: () => void) => void;
  transferMeta: boolean;
};

export const FileUploadContext = createContext<FileUploadContextData>({
  openFileUpload: undefined,
  openCameraCapture: undefined,
  openFolderUpload: undefined,
  uploadMeta: undefined,
  setMetaUpload: undefined,
  transferMeta: false,
});

export type FileUploadContextProviderProps = {
  children: React.ReactNode;
};

export const FileUploadContextProvider = ({
  children,
}: FileUploadContextProviderProps) => {
  const fileUploadContainerRef = useRef<FileUploadContainerRef>(null);
  const [transferMeta, setTransferMeta] = useState<boolean>(false);
  const [folderUpload, setFolderUpload] = useState<FolderUpload>(undefined);
  const { t } = useTranslation();
  const store = useStore();
  const { findLocation } = useCurrentLocationContext();
  const { showNotification } = useNotificationContext();
  const { uploadFolder } = useIOActionsContext();

  function openFileUpload(dPath: string) {
    fileUploadContainerRef.current?.onFileUpload(dPath);
  }

  function openCameraCapture(dPath: string) {
    fileUploadContainerRef.current?.onCameraCapture(dPath);
  }

  async function openFolderUpload(
    targetPath: string,
    locationId?: string,
    folders?: UploadFolder[],
    keepProgress = false,
  ) {
    if (findLocation(locationId)?.isReadOnly) {
      showNotification(t('core:dndDisabledReadOnlyMode'), 'error', true);
      return;
    }
    let selected = folders;
    if (!selected) {
      const folder = await selectUploadFolder();
      selected = folder ? [folder] : [];
    }
    if (selected.length > 0) {
      setFolderUpload({
        folders: selected,
        targetPath,
        locationId,
        keepProgress,
      });
    }
  }

  async function startFolderUpload(options: FolderUploadOptions) {
    const { folders, targetPath, locationId, keepProgress } = folderUpload;
    // keep the rows of uploads that are still running
    const isUploading = getProgress(store.getState())?.some(
      (p) => p.progress > -1 && p.progress < 100,
    );
    if (!isUploading && !keepProgress) {
      store.dispatch(AppActions.resetProgress());
      // it belongs to the files of an earlier upload
      setMetaUpload(undefined);
    }
    for (const folder of folders) {
      await uploadFolder(folder, targetPath, options, locationId);
    }
  }

  function uploadMeta() {
    fileUploadContainerRef.current?.onMetaUpload();
    setTransferMeta(false);
  }

  function setMetaUpload(mUpload: () => void) {
    setTransferMeta(mUpload !== undefined);
    fileUploadContainerRef.current?.setMetaUpload(mUpload);
  }

  const context = useMemo(() => {
    return {
      openFileUpload: openFileUpload,
      openCameraCapture: openCameraCapture,
      openFolderUpload: openFolderUpload,
      uploadMeta: uploadMeta,
      setMetaUpload: setMetaUpload,
      transferMeta,
    };
  }, [transferMeta, t]);

  return (
    <FileUploadContext.Provider value={context}>
      {children}
      <FileUploadContainer ref={fileUploadContainerRef} />
      {folderUpload && (
        <TransferDialog
          mode="upload"
          paths={folderUpload.folders.map((folder) => folder.path)}
          hasFolders
          onClose={() => setFolderUpload(undefined)}
          onConfirm={startFolderUpload}
        />
      )}
    </FileUploadContext.Provider>
  );
};
