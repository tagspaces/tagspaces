/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

import AppConfig from '-/AppConfig';
import TransferDialog from '-/components/dialogs/TransferDialog';
import { useFileUploadDialogContext } from '-/components/dialogs/hooks/useFileUploadDialogContext';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useFileUploadContext } from '-/hooks/useFileUploadContext';
import { useIOActionsContext } from '-/hooks/useIOActionsContext';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import { actions as AppActions, getProgress } from '-/reducers/app';
import {
  canSelectDownloadFolder,
  getLocalDownloadFolder,
  selectDownloadFolder,
} from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import type { FolderUploadOptions } from '-/utils/folderListing';
import React, { createContext, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'react-redux';

/** A folder in a local location (Electron only) */
type DownloadTarget = { path: string; locationId: string };

type Download = { entries: TS.FileSystemEntry[]; target?: DownloadTarget };

type DownloadContextData = {
  /**
   * Downloads files and folders from S3. Asks for the target folder if there is
   * none. Where it is not possible to select a folder, the browser or the
   * mobile device saves the files, and folders are refused.
   */
  openDownload: (
    entries: TS.FileSystemEntry[],
    target?: DownloadTarget,
  ) => void;
};

export const DownloadContext = createContext<DownloadContextData>({
  openDownload: undefined,
});

export type DownloadContextProviderProps = {
  children: React.ReactNode;
};

export const DownloadContextProvider = ({
  children,
}: DownloadContextProviderProps) => {
  const [download, setDownload] = useState<Download>(undefined);
  const { t } = useTranslation();
  const store = useStore();
  const { findLocation } = useCurrentLocationContext();
  const { showNotification } = useNotificationContext();
  const { downloadEntries, downloadFsEntry } = useIOActionsContext();
  const { setMetaUpload } = useFileUploadContext();
  const { openFileUploadDialog } = useFileUploadDialogContext();

  const isCloudEntry = (entry: TS.FileSystemEntry) =>
    !!findLocation(entry.locationID)?.haveObjectStoreSupport();

  async function downloadSingleFiles(entries: TS.FileSystemEntry[]) {
    if (entries.some((entry) => !entry.isFile)) {
      showNotification(t('core:downloadFoldersNotSupported'), 'warning', true);
    }
    for (const entry of entries.filter((e) => e.isFile)) {
      const isEncrypted = await findLocation(entry.locationID)
        ?.checkFileEncryptedPromise(entry.path)
        .catch(() => entry.isEncrypted);
      downloadFsEntry({ ...entry, isEncrypted });
    }
  }

  function openDownload(
    entries: TS.FileSystemEntry[],
    target?: DownloadTarget,
  ) {
    if (!entries?.length) {
      return;
    }
    if (findLocation(target?.locationId)?.isReadOnly && target) {
      showNotification(t('core:dndDisabledReadOnlyMode'), 'error', true);
      return;
    }
    // a browser saves a single file without any questions
    const isSingleFile =
      AppConfig.isWeb && entries.length === 1 && entries[0].isFile;
    if (
      isSingleFile ||
      !canSelectDownloadFolder() ||
      !entries.every(isCloudEntry)
    ) {
      downloadSingleFiles(entries);
      return;
    }
    setDownload({ entries, target });
  }

  async function startDownload(options: FolderUploadOptions) {
    const { entries, target } = download;
    let folder;
    try {
      folder = target
        ? getLocalDownloadFolder(target.path)
        : await selectDownloadFolder();
    } catch (e) {
      console.error('Selecting the target folder failed', e);
      showNotification(
        t('core:downloadFileError', { message: e.message }),
        'error',
        true,
      );
    }
    if (!folder) {
      return;
    }
    // keep the rows of transfers that are still running
    const isTransferring = getProgress(store.getState())?.some(
      (p) => p.progress > -1 && p.progress < 100,
    );
    if (!isTransferring) {
      store.dispatch(AppActions.resetProgress());
      // it belongs to the files of an earlier upload
      setMetaUpload(undefined);
    }
    openFileUploadDialog(folder.path, 'downloadTitle');
    // a search finds entries from several locations
    const locationIds = new Set(entries.map((entry) => entry.locationID));
    for (const locationId of locationIds) {
      await downloadEntries(
        entries.filter((entry) => entry.locationID === locationId),
        folder,
        options,
        target?.locationId,
      );
    }
  }

  const context = useMemo(() => ({ openDownload }), [t, downloadFsEntry]);

  return (
    <DownloadContext.Provider value={context}>
      {children}
      {download && (
        <TransferDialog
          mode="download"
          paths={download.entries.map(
            (entry) => entry.path || findLocation(entry.locationID)?.name,
          )}
          hasFolders={download.entries.some((entry) => !entry.isFile)}
          onClose={() => setDownload(undefined)}
          onConfirm={startDownload}
        />
      )}
    </DownloadContext.Provider>
  );
};
