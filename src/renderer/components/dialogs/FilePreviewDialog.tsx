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
import { NavigateBeforeIcon, NavigateNextIcon } from '-/components/CommonIcons';
import DraggablePaper from '-/components/DraggablePaper';
import FileView from '-/components/FileView';
import TsButton from '-/components/TsButton';
import TsIconButton from '-/components/TsIconButton';
import TsDialogActions from '-/components/dialogs/components/TsDialogActions';
import TsDialogTitle from '-/components/dialogs/components/TsDialogTitle';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useDirectoryContentContext } from '-/hooks/useDirectoryContentContext';
import { useOpenedEntryContext } from '-/hooks/useOpenedEntryContext';
import { getSupportedFileTypes } from '-/reducers/settings';
import { addViewer, isFailedRead } from '-/services/fileViewer';
import { findExtensionPathForId, openURLExternally } from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import { parseTsLink } from '-/utils/tsLink';
import { Box, CircularProgress, Paper, Typography } from '@mui/material';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { formatBytes } from '@tagspaces/tagspaces-common/misc';
import {
  cleanFrontDirSeparator,
  extractContainingDirectoryPath,
  extractFileName,
} from '@tagspaces/tagspaces-common/paths';
import { format } from 'date-fns';
import {
  MutableRefObject,
  ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

interface Props {
  open: boolean;
  onClose: () => void;
  fsEntry: TS.FileSystemEntry;
  /** Without both handlers there is no navigation */
  onPrevious?: () => void;
  onNext?: () => void;
  footer?: ReactNode;
}

interface Preview {
  key: string;
  /** Missing if the file cannot be loaded */
  entry?: TS.OpenedEntry;
}

/**
 * Shows any file of a location, independent of the file opened in the main
 * window. It only reads.
 */
function FilePreviewDialog(props: Props) {
  const { open = false, onClose, fsEntry, onPrevious, onNext, footer } = props;
  const { t } = useTranslation();
  const supportedFileTypes = useSelector(getSupportedFileTypes);
  const { findLocation } = useCurrentLocationContext();
  const { getAllPropertiesPromise } = useDirectoryContentContext();
  const { openedEntry } = useOpenedEntryContext();
  const theme = useTheme();
  const smallScreen = useMediaQuery(theme.breakpoints.down('md'));
  const fileViewer: MutableRefObject<HTMLIFrameElement> =
    useRef<HTMLIFrameElement>(null);
  const fileViewerContainer: MutableRefObject<HTMLDivElement> =
    useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<Preview>();

  // revision rows may not have a location
  const locationID = fsEntry?.locationID ?? openedEntry?.locationID;
  const key = fsEntry && locationID + ':' + fsEntry.path;
  // the loaded preview may still be the one of the previous file
  const current = preview?.key === key ? preview : undefined;
  const entry = current?.entry;
  const failed = current !== undefined && !entry;

  useEffect(() => {
    if (!open || !fsEntry) {
      return undefined;
    }
    let cancelled = false;
    loadEntry()
      .catch((error) => {
        console.log('Error previewing ' + fsEntry.path, error);
        return undefined;
      })
      .then((loaded: TS.OpenedEntry) => {
        if (!cancelled) {
          setPreview({ key, entry: loaded });
        }
      });
    return () => {
      cancelled = true;
      setPreview(undefined);
    };
  }, [open, key]);

  async function loadEntry(): Promise<TS.OpenedEntry> {
    const location = findLocation(locationID);
    const properties = await getAllPropertiesPromise(fsEntry.path, locationID);
    if (!properties?.isFile) {
      return undefined;
    }
    const loaded = addViewer(
      properties,
      supportedFileTypes,
      location.getDirSeparator(),
    );
    if (loaded.path.endsWith(AppConfig.sidecarRevisionExtension)) {
      const jsonType = supportedFileTypes.find(
        (fileType) => fileType.viewer && fileType.type.toLowerCase() === 'json',
      );
      if (jsonType) {
        loaded.viewingExtensionId = jsonType.viewer;
        loaded.viewingExtensionPath = findExtensionPathForId(
          jsonType.viewer,
          jsonType.extensionExternalPath,
        );
      }
    }
    if (location.haveObjectStoreSupport() || location.haveWebDavSupport()) {
      loaded.url = await location.getURLforPathInt(
        cleanFrontDirSeparator(loaded.path),
      );
    }
    if (loaded.meta?.thumbPath) {
      const thumbPath = await location.getThumbPath(
        loaded.meta.thumbPath,
        loaded.meta.lastUpdated,
      );
      loaded.meta = { ...loaded.meta, thumbPath };
    }
    return loaded;
  }

  function getFileDirectory(): string {
    const separator = findLocation(locationID)?.getDirSeparator();
    const fileDirectory = extractContainingDirectoryPath(entry.path, separator);
    if (AppConfig.isWeb) {
      const webDir = extractContainingDirectoryPath(
        // eslint-disable-next-line no-restricted-globals
        location.href,
        separator,
      );
      return (webDir && webDir !== '/' ? webDir + '/' : '') + fileDirectory;
    }
    return fileDirectory;
  }

  /** Reads the previewed file and passes it to the viewer which asked for it */
  function sendContent(
    load: Promise<any>,
    send: (viewerWindow: any, content: any) => void,
  ) {
    const viewerWindow = fileViewer.current?.contentWindow;
    load
      .then((content) => {
        if (isFailedRead(content, entry.size)) {
          throw new Error('no content');
        }
        // the viewer may show another file by now
        if (fileViewer.current?.contentWindow === viewerWindow) {
          send(viewerWindow, content);
        }
      })
      .catch((error) => {
        console.log('Error loading content of ' + entry.path, error);
        setPreview((p) => (p?.key === key ? { key } : p));
      });
  }

  const handleMessage = (data: any) => {
    const location = findLocation(locationID);
    const readText = () =>
      location.loadTextFilePromise(
        entry.path,
        data.preview ? data.preview : false,
      );
    const removeBOM = (content: string) => content.replace(/^\uFEFF/, '');
    const setContent = (viewerWindow: any, content: any) =>
      viewerWindow?.setContent?.(
        content,
        getFileDirectory(),
        true, // read only
        theme.palette.mode,
      );

    switch (data.command) {
      case 'loadDefaultTextContent':
        sendContent(readText(), (viewerWindow, content) =>
          setContent(viewerWindow, removeBOM(content)),
        );
        break;
      case 'loadDefaultBinaryContent':
        sendContent(
          location.getFileContentPromise(entry.path, 'arraybuffer'),
          setContent,
        );
        break;
      case 'parentLoadTextContent':
        sendContent(readText(), (viewerWindow, content) =>
          viewerWindow?.postMessage(
            {
              action: 'fileContent',
              content: removeBOM(content),
              isEditMode: false,
            },
            '*',
          ),
        );
        break;
      case 'openLinkExternally': {
        // links to other files and folders would change the main window
        const link = parseTsLink(
          data.link,
          window.location.origin + window.location.pathname,
        );
        if (link.kind === 'external') {
          openURLExternally(link.decodedURI);
        }
        break;
      }
    }
  };

  if (!fsEntry) {
    return null;
  }

  const fileName =
    fsEntry.name ||
    extractFileName(fsEntry.path, findLocation(locationID)?.getDirSeparator());
  const details = entry
    ? [
        formatBytes(entry.size),
        entry.lmdt ? format(entry.lmdt, 'dd.MM.yyyy HH:mm:ss') : '',
      ]
        .filter(Boolean)
        .join(', ')
    : '';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      keepMounted
      scroll="paper"
      fullWidth
      maxWidth="md"
      fullScreen={smallScreen}
      aria-labelledby="draggable-dialog-title"
      // the shortcuts of the main window, which listen on the document, must
      // not act on its files while the preview is open
      onKeyDown={(event) => event.stopPropagation()}
      PaperComponent={smallScreen ? Paper : DraggablePaper}
      slotProps={{
        backdrop: { sx: { backgroundColor: 'transparent' } },
        paper: { sx: { width: '100%', height: '100%' } },
      }}
    >
      <TsDialogTitle
        dialogTitle={fileName}
        closeButtonTestId="closeFilePreviewTID"
        onClose={onClose}
      />
      <DialogContent
        sx={{
          display: 'flex',
          flexDirection: 'column',
          overflowY: 'hidden',
          padding: '10px',
          flexGrow: 1,
        }}
        data-tid="filePreviewTID"
      >
        <Box sx={{ marginLeft: '15px', marginBottom: '5px' }}>
          <Typography variant="body2">{details}</Typography>
          <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>
            {fsEntry.path}
          </Typography>
        </Box>
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {entry ? (
            <FileView
              // a new viewer for every file, changing the address of an iframe
              // would add to the history
              key={key}
              entry={entry}
              fileViewer={fileViewer}
              fileViewerContainer={fileViewerContainer}
              handleMessage={handleMessage}
              height="100%"
            />
          ) : failed ? (
            <Typography data-tid="filePreviewFailedTID">
              {t('core:filePreviewFailed')}
            </Typography>
          ) : (
            <CircularProgress />
          )}
        </Box>
      </DialogContent>
      <TsDialogActions>
        {(onPrevious || onNext) && (
          <>
            <TsIconButton
              tooltip={t('core:previous')}
              aria-label={t('core:previous')}
              disabled={!onPrevious}
              onClick={onPrevious}
              data-tid="previewPreviousTID"
            >
              <NavigateBeforeIcon />
            </TsIconButton>
            <TsIconButton
              tooltip={t('core:next')}
              aria-label={t('core:next')}
              disabled={!onNext}
              onClick={onNext}
              data-tid="previewNextTID"
            >
              <NavigateNextIcon />
            </TsIconButton>
          </>
        )}
        <Box sx={{ flex: 1 }} />
        {footer}
        <TsButton onClick={onClose} data-tid="closeFilePreviewActionTID">
          {t('core:closeButton')}
        </TsButton>
      </TsDialogActions>
    </Dialog>
  );
}

export default FilePreviewDialog;
