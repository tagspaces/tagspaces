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

import LoadingLazy from '-/components/LoadingLazy';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useDirectoryContentContext } from '-/hooks/useDirectoryContentContext';
import { useEditedEntryContext } from '-/hooks/useEditedEntryContext';
import { useIOActionsContext } from '-/hooks/useIOActionsContext';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import { useOpenedEntryContext } from '-/hooks/useOpenedEntryContext';
import { usePlatformFacadeContext } from '-/hooks/usePlatformFacadeContext';
import { Pro } from '-/pro';
import { isRevisionsEnabled } from '-/reducers/settings';
import { TS } from '-/tagspaces.namespace';
import { getErrorReason, isModifiedExternally } from '-/utils/saveErrors';
import {
  cleanTrailingDirSeparator,
  extractContainingDirectoryPath,
  getBackupFileDir,
  getBackupFileLocation,
  isMeta,
} from '@tagspaces/tagspaces-common/paths';
import React, { createContext, useMemo, useReducer, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

type ResolveConflictContextData = {
  openResolveConflictDialog: (oEntry: TS.OpenedEntry, fContent: string) => void;
  closeResolveConflictDialog: () => void;
  saveFileOpen: (
    fileOpen: TS.OpenedEntry,
    textContent: string,
  ) => Promise<boolean>;
};

export const ResolveConflictContext = createContext<ResolveConflictContextData>(
  {
    openResolveConflictDialog: undefined,
    closeResolveConflictDialog: undefined,
    saveFileOpen: undefined,
  },
);

export type ResolveConflictContextProviderProps = {
  children: React.ReactNode;
};

const ResolveConflictDialog = React.lazy(
  () =>
    import(
      /* webpackChunkName: "ResolveConflictDialog" */ '../ResolveConflictDialog'
    ),
);

export const ResolveConflictContextProvider = ({
  children,
}: ResolveConflictContextProviderProps) => {
  const { t } = useTranslation();
  const open = useRef<boolean>(false);
  const openedEntry = useRef<TS.OpenedEntry>(undefined);
  const fileContent = useRef<string>(undefined);

  const { findLocation } = useCurrentLocationContext();
  const { currentDirectoryPath, openDirectory } = useDirectoryContentContext();
  const { copyFilePromiseOverwrite, copyFilePromise, saveTextFilePromise } =
    usePlatformFacadeContext();
  const { getMetadataID } = useIOActionsContext();
  const { showNotification } = useNotificationContext();
  const { reflectUpdateOpenedFileContent, setFileChanged } =
    useOpenedEntryContext();
  const { setReflectActions } = useEditedEntryContext();

  const revisionsEnabled = useSelector(isRevisionsEnabled);

  const [ignored, forceUpdate] = useReducer((x: number) => x + 1, 0, undefined);

  function openDialog(oEntry: TS.OpenedEntry, fContent: string) {
    open.current = true;
    openedEntry.current = oEntry;
    fileContent.current = fContent;
    forceUpdate();
  }

  function closeDialog() {
    open.current = false;
    forceUpdate();
  }

  const override = (): Promise<boolean> => {
    const cLocation = findLocation(openedEntry.current.locationID);
    return cLocation
      .getPropertiesPromise(openedEntry.current.path)
      .then((entryProp: TS.FileSystemEntry) =>
        saveFileOpen(
          { ...openedEntry.current, lmdt: entryProp.lmdt },
          fileContent.current,
        ),
      )
      .then((success) => {
        if (success) {
          setFileChanged(false);
        }
        return success;
      });
  };

  const saveAs = (newFilePath: string): Promise<boolean> => {
    const cLocation = findLocation(openedEntry.current.locationID);
    return copyFilePromise(openedEntry.current.path, newFilePath).then(() =>
      cLocation
        .getPropertiesPromise(newFilePath)
        .then((entryProp: TS.FileSystemEntry) =>
          saveFileOpen(
            {
              ...openedEntry.current,
              path: entryProp.path,
              lmdt: entryProp.lmdt,
            },
            fileContent.current,
          ).then(() => {
            const openedEntryDir = extractContainingDirectoryPath(
              entryProp.path,
            );
            if (
              cleanTrailingDirSeparator(currentDirectoryPath) ===
              cleanTrailingDirSeparator(openedEntryDir)
            ) {
              return openDirectory(openedEntryDir).then(() => true);
            }
            return true;
          }),
        ),
    );
  };

  async function saveFileOpen(
    fileOpen: TS.OpenedEntry,
    textContent: string,
  ): Promise<boolean> {
    const location = findLocation(fileOpen.locationID);
    if (!location?.isReadOnly) {
      // write revisions
      if (Pro && revisionsEnabled && !isMeta(fileOpen.path)) {
        const id = await getMetadataID(
          fileOpen.path,
          fileOpen.uuid,
          location,
          fileOpen.isFile,
        );
        const backupDir = getBackupFileDir(fileOpen.path, fileOpen.uuid);
        // Preserve the pre-edit (original) content as the first revision.
        // This MUST be awaited: leaving it fire-and-forget (a) risks losing
        // the original version if the user navigates/closes before the copy
        // lands, and (b) races the post-save tab recompute so the Revisions
        // tab never appears on slower / object-store (S3) locations —
        // haveRevisions()'s single checkDirExist() runs before the backup
        // dir is durable. See fileopener TST0829.
        try {
          const backup = await location.listDirectoryPromise(backupDir, []);
          const haveBackup = backup.some((b) =>
            b.path.endsWith(fileOpen.extension),
          );
          if (!haveBackup) {
            const originalRevisionPath = getBackupFileLocation(
              fileOpen.path,
              id,
              location.getDirSeparator(),
            );
            await copyFilePromiseOverwrite(
              fileOpen.path,
              originalRevisionPath,
              fileOpen.locationID,
              false,
            );
          }
        } catch (error) {
          console.log('creating initial revision backup failed', error);
        }
        // wait 5ms in order ot get older timestamp
        await new Promise((resolve) => setTimeout(resolve, 5));
        const targetPath = getBackupFileLocation(
          fileOpen.path,
          id,
          location.getDirSeparator(),
        );
        try {
          await saveTextFilePromise(
            {
              path: targetPath,
              locationID: fileOpen.locationID,
            },
            textContent,
            false,
          );
        } catch (error) {
          // the changes are still saved in the file itself
          console.log('creating a revision failed', error);
        }
      }
      return saveTextFilePromise(
        {
          path: fileOpen.path,
          lmdt: fileOpen.lmdt,
          locationID: fileOpen.locationID,
        },
        textContent,
        true,
      )
        .then((entry) => {
          reflectUpdateOpenedFileContent(entry);
          // send action to save in history. The saved entry comes from the
          // IO layer without a locationID, which the history link needs
          const action: TS.EditAction = {
            action: 'edit',
            entry: { ...entry, locationID: fileOpen.locationID },
          };
          setReflectActions(action);
          return true;
        })
        .catch((error) => {
          if (isModifiedExternally(error)) {
            openDialog(fileOpen, textContent);
          } else {
            // the changes stay in the editor and can be saved again
            showNotification(
              t('core:genericError', {
                message: getErrorReason(error),
                interpolation: { escapeValue: false }, // it contains a path
              }),
              'error',
              true,
            );
          }
          console.log('Error saving file ' + fileOpen.path + ' - ' + error);
          return false;
        });
    }
  }

  function ResolveConflictDialogAsync(props) {
    return (
      <React.Suspense fallback={<LoadingLazy />}>
        <ResolveConflictDialog {...props} />
      </React.Suspense>
    );
  }

  const context = useMemo(() => {
    return {
      openResolveConflictDialog: openDialog,
      closeResolveConflictDialog: closeDialog,
      saveFileOpen: saveFileOpen,
    };
  }, []);

  return (
    <ResolveConflictContext.Provider value={context}>
      <ResolveConflictDialogAsync
        open={open.current}
        onClose={(event, reason) => {
          if (reason !== 'backdropClick') {
            closeDialog();
          }
        }}
        openedEntry={openedEntry.current}
        override={override}
        saveAs={saveAs}
      />
      {children}
    </ResolveConflictContext.Provider>
  );
};
