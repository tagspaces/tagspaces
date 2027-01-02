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
import { DeleteIcon, ExpandIcon } from '-/components/CommonIcons';
import InfoIcon from '-/components/InfoIcon';
import TsButton from '-/components/TsButton';
import TsIconButton from '-/components/TsIconButton';
import ExtensionSettingsRow from '-/components/dialogs/components/ExtensionSettingsRow';
import { useFileUploadDialogContext } from '-/components/dialogs/hooks/useFileUploadDialogContext';
import { useProTeaserDialogContext } from '-/components/dialogs/hooks/useProTeaserDialogContext';
import proExtensions from '-/content/proExtensions.json';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useExtensionsContext } from '-/hooks/useExtensionsContext';
import { useIOActionsContext } from '-/hooks/useIOActionsContext';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import { Pro } from '-/pro';
import { actions as AppActions, AppDispatch } from '-/reducers/app';
import {
  actions as SettingsActions,
  isDevMode,
  isHideProFeatures,
} from '-/reducers/settings';
import {
  getCoreExtensionRows,
  getExtensionFolder,
} from '-/services/extensionsInfo';
import { getUserDataDir, loadExtensions, unZip } from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import { Accordion, AccordionDetails, AccordionSummary } from '@mui/material';
import Box from '@mui/material/Box';
import TsSwitch from '-/components/TsSwitch';
import Typography from '@mui/material/Typography';
import { ChangeEvent, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

function SettingsExtensions() {
  const { t } = useTranslation();
  const { extensions, removeExtension, enableExtension } =
    useExtensionsContext();
  const { openConfirmDialog, showNotification } = useNotificationContext();
  const { findLocalLocation } = useCurrentLocationContext();
  const { uploadFilesAPI } = useIOActionsContext();
  const { openFileUploadDialog } = useFileUploadDialogContext();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { openProTeaserDialog } = useProTeaserDialogContext();
  const devMode = useSelector(isDevMode);
  const hideProFeatures: boolean = useSelector(isHideProFeatures);
  const coreRows = getCoreExtensionRows(
    extensions,
    proExtensions,
    !!Pro,
    hideProFeatures,
  );
  const dispatch: AppDispatch = useDispatch();

  function setRemoveExtDialogOpened(ext: TS.Extension) {
    if (ext) {
      openConfirmDialog(
        t('core:removeExtension'),
        t('core:removeExtensionTooltip', {
          extensionName: ext.extensionName,
        }),
        (result) => {
          if (result) {
            removeExtension(ext.extensionId)
              .then(() =>
                dispatch(
                  SettingsActions.removeSupportedFileTypes(ext.extensionId),
                ),
              )
              .catch((error) => {
                console.error('removeExtension', error);
                showNotification(
                  t('core:deletingEntriesFailed', {
                    dirPath: ext.extensionName,
                  }),
                  'error',
                );
              });
          }
        },
        'cancelRemoveExtDialogTID',
        'confirmRemoveExtDialogTID',
        'confirmRemoveExtDialogContentTID',
      );
    }
  }

  const onUploadProgress = (progress, abort, fileName) => {
    dispatch(AppActions.onUploadProgress(progress, abort, fileName));
  };

  const handleFileInputChange = (selection: any) => {
    let files: File[] = Array.from(selection.currentTarget.files);
    if (AppConfig.isElectron) {
      files = files.map((file) => {
        if (!file.path) {
          file.path = window.electronIO.ipcRenderer.getPathForFile(file);
        }
        return file;
      });
    }
    getUserDataDir().then((dataDir) => {
      dispatch(AppActions.resetProgress());
      openFileUploadDialog();
      const destinationPath = dataDir + AppConfig.dirSeparator + 'tsplugins';
      const location = findLocalLocation();
      uploadFilesAPI(
        files,
        destinationPath,
        onUploadProgress,
        false,
        false,
        location.uuid,
        location.uuid,
      )
        .then((fsEntries: Array<TS.FileSystemEntry>) => {
          const targetPath =
            destinationPath +
            AppConfig.dirSeparator +
            '@tagspaces' +
            AppConfig.dirSeparator +
            'extensions';
          const promises = fsEntries.map((fsEntry) =>
            unZip(
              fsEntry.path,
              targetPath + AppConfig.dirSeparator + fsEntry.name,
            ),
          );
          return Promise.all(promises).then((paths) => {
            loadExtensions();
            paths.forEach((path) => location.deleteFilePromise(path));
            return true;
          });
        })
        .catch((error) => {
          console.log('uploadFiles', error);
          return true;
        });
    });
  };

  return (
    <Box
      sx={{
        overflowX: 'hidden',
        overflowY: 'auto',
        // the padding would move the end of the tab below the footer
        boxSizing: 'border-box',
        height: '100%',
        padding: '10px 10px 20px 10px',
      }}
    >
      <Accordion defaultExpanded>
        <AccordionSummary
          expandIcon={<ExpandIcon />}
          aria-controls="internal-content"
          id="internal-header"
        >
          <Typography sx={{ fontWeight: 'bold' }}>
            {t('core:coreExtensions')}
          </Typography>
          <InfoIcon tooltip={t('core:coreExtensionsTooltip')} />
        </AccordionSummary>
        <AccordionDetails>
          {coreRows.map(({ extension, isTeaser }) => (
            <ExtensionSettingsRow
              key={extension.extensionId}
              extension={extension}
            >
              {isTeaser && (
                <TsButton
                  data-tid={
                    'extensionTeaser_' +
                    getExtensionFolder(extension.extensionId)
                  }
                  onClick={() => openProTeaserDialog('extensions')}
                  tooltip={t('core:thisFunctionalityIsAvailableInPro')}
                >
                  {t('core:showMeMore')}
                </TsButton>
              )}
            </ExtensionSettingsRow>
          ))}
        </AccordionDetails>
      </Accordion>
      <Accordion defaultExpanded>
        <AccordionSummary
          expandIcon={<ExpandIcon />}
          aria-controls="installed-content"
          id="installed-header"
        >
          <Typography sx={{ fontWeight: 'bold' }}>
            {t('core:thirdPartyExtensions')}
          </Typography>
          <InfoIcon tooltip="Extensions manually installed on top of the current app installation" />
        </AccordionSummary>
        <AccordionDetails>
          {extensions &&
            extensions
              .filter((ext) => ext.extensionExternal)
              .map((ext) => (
                <ExtensionSettingsRow key={ext.extensionId} extension={ext}>
                  <TsSwitch
                    data-tid="enableExtensionTID"
                    name="enableExtension"
                    checked={ext.extensionEnabled}
                    onChange={(event: ChangeEvent<HTMLInputElement>) => {
                      const extId = ext.extensionId.endsWith('/build')
                        ? ext.extensionId.slice(0, -'/build'.length)
                        : ext.extensionId;

                      if (event.target.checked) {
                        enableExtension(extId, true);
                        loadExtensions();
                      } else {
                        enableExtension(extId, false);
                      }
                    }}
                  />
                  <TsIconButton
                    tooltip={t('core:removeExtension')}
                    aria-label={t('core:delete')}
                    onClick={() => {
                      setRemoveExtDialogOpened(ext);
                    }}
                    data-tid="removeExtensionTID"
                  >
                    <DeleteIcon color={'action'} />
                  </TsIconButton>
                </ExtensionSettingsRow>
              ))}
          {extensions &&
            extensions.filter((ext) => ext.extensionExternal).length < 1 && (
              <Typography variant="subtitle1">
                {t('core:noExtensionsFound')}
              </Typography>
            )}
          {devMode && AppConfig.isElectron && (
            <Box>
              <TsButton
                data-tid="installExtensionTID"
                onClick={() => fileInputRef.current.click()}
              >
                {t('core:installExtension')}
              </TsButton>
              <input
                style={{ display: 'none' }}
                ref={fileInputRef}
                accept="zip"
                type="file"
                onChange={handleFileInputChange}
              />
            </Box>
          )}
        </AccordionDetails>
      </Accordion>
    </Box>
  );
}

export default SettingsExtensions;
