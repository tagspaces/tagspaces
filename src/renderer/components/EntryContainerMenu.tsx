import AppConfig from '-/AppConfig';
import {
  CloseIcon,
  DeleteIcon,
  DownloadIcon,
  EntryBookmarkAddIcon,
  EntryBookmarkIcon,
  FullScreenIcon,
  FullWidthIcon,
  LinkIcon,
  NavigateToFolderIcon,
  OpenEntryNativelyIcon,
  OpenNewWindowIcon,
  ParentFolderIcon,
  ReloadIcon,
  RenameIcon,
} from '-/components/CommonIcons';
import { ProLabel } from '-/components/HelperComponents';
import TsMenuList from '-/components/TsMenuList';
import { useMenuContext } from '-/components/dialogs/hooks/useMenuContext';
import MenuKeyBinding from '-/components/menus/MenuKeyBinding';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useFullScreenContext } from '-/hooks/useFullScreenContext';
import { useIOActionsContext } from '-/hooks/useIOActionsContext';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import { useOpenedEntryContext } from '-/hooks/useOpenedEntryContext';
import { Pro } from '-/pro';
import {
  getKeyBindingObject,
  getWarningOpeningFilesExternally,
  isDesktopMode,
  isHideProFeatures,
} from '-/reducers/settings';
import {
  createNewInstance,
  openDirectoryMessage,
  openFileMessage,
} from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import {
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
} from '@mui/material';
import { extractDirectoryName } from '@tagspaces/tagspaces-common/paths';
import { useContext, useReducer } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

interface Props {
  anchorEl: null | HTMLElement;
  handleClose: () => void;
  startClosingEntry: (event) => void;
  reloadDocument: () => void;
  fileViewerContainer: HTMLDivElement;
}

function EntryContainerMenu(props: Props) {
  const {
    anchorEl,
    handleClose,
    reloadDocument,
    startClosingEntry,
    fileViewerContainer,
  } = props;

  const { toggleFullScreen } = useFullScreenContext();
  const { openedEntry } = useOpenedEntryContext();
  const { t } = useTranslation();
  const {
    toggleEntryFullWidth,
    openLink,
    sharingLink,
    sharingParentFolderLink,
  } = useOpenedEntryContext();
  const keyBindings = useSelector(getKeyBindingObject);
  const { openRenameEntryDialog } = useMenuContext();
  const { currentLocation } = useCurrentLocationContext();
  const { deleteDirectory, deleteFile, downloadFsEntry } =
    useIOActionsContext();
  const { openConfirmDialog } = useNotificationContext();
  const desktopMode = useSelector(isDesktopMode);
  const hideProFeatures: boolean = useSelector(isHideProFeatures);
  const warningOpeningFilesExternally = useSelector(
    getWarningOpeningFilesExternally,
  );
  const [, forceUpdate] = useReducer((x: number) => x + 1, 0);

  const bookmarksContext = Pro?.contextProviders?.BookmarksContext
    ? useContext<TS.BookmarksContextData>(Pro.contextProviders.BookmarksContext)
    : undefined;

  const isBookmarked =
    !!bookmarksContext && bookmarksContext.haveBookmark(openedEntry.path);

  const toggleBookmark = () => {
    if (Pro && bookmarksContext) {
      if (isBookmarked) {
        bookmarksContext.delBookmark(openedEntry.path);
      } else {
        bookmarksContext.setBookmark(openedEntry.path, sharingLink);
      }
      forceUpdate();
    }
    handleClose();
  };

  function setDeleteEntryModalOpened() {
    const title = openedEntry.isFile
      ? t('core:deleteConfirmationTitle')
      : t('core:deleteDirectory');
    const content = openedEntry.isFile
      ? t('core:doYouWantToDeleteFile')
      : t('core:deleteDirectoryContentConfirm', {
          dirPath: entryName,
        });

    openConfirmDialog(
      title,
      content,
      (result) => {
        if (result) {
          return openedEntry.isFile
            ? deleteFile(openedEntry.path, openedEntry.uuid)
            : deleteDirectory(openedEntry.path);
        }
      },
      'cancelDeleteTID',
      'confirmDeleteTID',
      'confirmDialogContentTID',
      openedEntry.isFile && [entryName],
    );
  }

  const navigateToFolder = () => {
    if (openedEntry.isFile) {
      openLink(sharingParentFolderLink);
    } else {
      openLink(sharingLink);
    }
    handleClose();
  };

  const openInNewWindow = () => {
    createNewInstance(window.location.href);
    handleClose();
  };

  const shareFile = (filePath: string) => {
    currentLocation.shareFiles([filePath]);
    handleClose();
  };

  const openNatively = () => {
    if (openedEntry.path) {
      if (openedEntry.isFile) {
        openFileMessage(openedEntry.path, warningOpeningFilesExternally);
      } else {
        openDirectoryMessage(openedEntry.path);
      }
    }
    handleClose();
  };

  const menuItems = [];
  if (openedEntry.isFile) {
    menuItems.push(
      <MenuItem
        key={'reloadPropertiesKey'}
        data-tid="reloadPropertiesTID"
        aria-label={t('core:reloadFile')}
        onClick={() => {
          reloadDocument();
          handleClose();
        }}
      >
        <ListItemIcon>
          <ReloadIcon />
        </ListItemIcon>
        <ListItemText primary={t('core:reloadFile')} />
        <MenuKeyBinding keyBinding={keyBindings['reloadDocument']} />
      </MenuItem>,
    );
    menuItems.push(
      <MenuItem
        key={'downloadFileKey'}
        data-tid="downloadFileTID"
        aria-label={t('core:downloadFile')}
        onClick={() => {
          downloadFsEntry(openedEntry);
          /*if (openedEntry.isEncrypted) {
            currentLocation
              .getFileContentPromise(openedEntry.path, 'arraybuffer')
              .then((arrayBuffer) => {
                const url = window.URL || window.webkitURL;
                const openedEntryUrl = url.createObjectURL(
                  new Blob([arrayBuffer]),
                );
                const downloadResult = downloadFile(
                  openedEntry.path,
                  openedEntryUrl,
                  currentLocation?.getDirSeparator(),
                );
                if (downloadResult === -1) {
                  showNotification(t('core:cantDownloadLocalFile'));
                }
              });
          } else {
            const downloadResult = downloadFile(
              openedEntry.path,
              openedEntry.url,
              currentLocation?.getDirSeparator(),
            );
            if (downloadResult === -1) {
              showNotification(t('core:cantDownloadLocalFile'));
            }
          }*/
          handleClose();
        }}
      >
        <ListItemIcon>
          <DownloadIcon />
        </ListItemIcon>
        <ListItemText primary={t('core:downloadFile')} />
      </MenuItem>,
    );
    // Bookmarking is a Pro feature. Hide the entry entirely when the user
    // opted out of Pro teasers (isHideProFeatures); otherwise show it —
    // functional on Pro, disabled with a PRO badge on the free version.
    if (!hideProFeatures || Pro) {
      menuItems.push(
        <MenuItem
          key={'toggleBookmarkKey'}
          data-tid="toggleBookmarkTID"
          disabled={!Pro}
          aria-label={t(
            isBookmarked ? 'core:removeBookmark' : 'core:addBookmark',
          )}
          onClick={toggleBookmark}
        >
          <ListItemIcon>
            {isBookmarked ? (
              <EntryBookmarkIcon sx={{ color: 'primary.main' }} />
            ) : (
              <EntryBookmarkAddIcon />
            )}
          </ListItemIcon>
          <ListItemText
            primary={
              <>
                {t(isBookmarked ? 'core:removeBookmark' : 'core:addBookmark')}
                {!Pro && <ProLabel />}
              </>
            }
          />
        </MenuItem>,
      );
    }
    menuItems.push(<Divider key={`divider-${menuItems.length}`} />);
    menuItems.push(
      <MenuItem
        key={'fileContainerSwitchToFullScreenKey'}
        data-tid="fileContainerSwitchToFullScreen"
        aria-label={t('core:switchToFullscreen')}
        onClick={() => {
          toggleFullScreen(fileViewerContainer);
          handleClose();
        }}
      >
        <ListItemIcon>
          <FullScreenIcon />
        </ListItemIcon>
        <ListItemText primary={t('core:switchToFullscreen')} />
        <MenuKeyBinding keyBinding={keyBindings['toggleFullScreen']} />
      </MenuItem>,
    );
    if (desktopMode) {
      menuItems.push(
        <MenuItem
          key={'openInFullWidthKey'}
          data-tid="openInFullWidthTID"
          aria-label={t('core:openInFullWidth')}
          onClick={() => {
            toggleEntryFullWidth();
            handleClose();
          }}
        >
          <ListItemIcon>
            <FullWidthIcon />
          </ListItemIcon>
          <ListItemText primary={t('core:openInFullWidth')} />
          <MenuKeyBinding keyBinding={keyBindings['openInFullWidth']} />
        </MenuItem>,
      );
    }
    if (!currentLocation?.isReadOnly) {
      menuItems.push(<Divider key={`divider-${menuItems.length}`} />);
      menuItems.push(
        <MenuItem
          key={'renameEntryKey'}
          data-tid="renameEntryTID"
          aria-label={t('core:renameFile')}
          onClick={() => {
            openRenameEntryDialog();
            handleClose();
          }}
        >
          <ListItemIcon>
            <RenameIcon />
          </ListItemIcon>
          <ListItemText primary={t('core:renameFile')} />
          <MenuKeyBinding keyBinding={keyBindings['renameFile']} />
        </MenuItem>,
      );
      menuItems.push(
        <MenuItem
          key={'deleteEntryKey'}
          data-tid="deleteEntryTID"
          aria-label={t('core:deleteEntry')}
          onClick={() => {
            setDeleteEntryModalOpened();
            handleClose();
          }}
        >
          <ListItemIcon>
            <DeleteIcon />
          </ListItemIcon>
          <ListItemText primary={t('core:deleteEntry')} />
        </MenuItem>,
      );
    }
    menuItems.push(<Divider key={`divider-${menuItems.length}`} />);
    menuItems.push(
      <MenuItem
        key={'navigateToParentKey'}
        data-tid="navigateToParentTID"
        aria-label={t('core:navigateToParentDirectory')}
        onClick={navigateToFolder}
      >
        <ListItemIcon>
          <ParentFolderIcon />
        </ListItemIcon>
        <ListItemText primary={t('core:navigateToParentDirectory')} />
      </MenuItem>,
    );
    if (!AppConfig.isNativeMobile) {
      menuItems.push(
        <MenuItem
          key={'openInWindowKey'}
          data-tid="openInWindowTID"
          aria-label={t('core:openInWindow')}
          onClick={openInNewWindow}
        >
          <ListItemIcon>
            <OpenNewWindowIcon />
          </ListItemIcon>
          <ListItemText primary={t('core:openInWindow')} />
        </MenuItem>,
      );
    }
    if (AppConfig.isNativeMobile) {
      menuItems.push(
        <MenuItem
          key={'shareFileKey'}
          data-tid="shareFileTID"
          aria-label={t('core:shareFile')}
          onClick={() => shareFile(`file:///${openedEntry.path}`)}
        >
          <ListItemIcon>
            <LinkIcon />
          </ListItemIcon>
          <ListItemText primary={t('core:shareFile')} />
        </MenuItem>,
      );
    }
    if (
      !(
        currentLocation?.haveObjectStoreSupport() ||
        currentLocation?.haveWebDavSupport() ||
        AppConfig.isWeb ||
        AppConfig.isNativeMobile
      ) &&
      !(AppConfig.isAndroid && !openedEntry.isFile)
    ) {
      menuItems.push(
        <MenuItem
          key={'openFileExternallyKey'}
          data-tid="openFileExternallyTID"
          aria-label={t('core:openFileExternally')}
          onClick={openNatively}
        >
          <ListItemIcon>
            <OpenEntryNativelyIcon />
          </ListItemIcon>
          <ListItemText
            primary={t(
              openedEntry.isFile
                ? 'core:openFileNatively'
                : 'core:openDirectoryExternally',
            )}
          />
        </MenuItem>,
      );
    }
  } else {
    // folder
    menuItems.push(
      <MenuItem
        key={'reloadFolderKey'}
        data-tid="reloadFolderTID"
        aria-label={t('core:reloadDirectory')}
        onClick={() => {
          reloadDocument();
          handleClose();
        }}
      >
        <ListItemIcon>
          <ReloadIcon />
        </ListItemIcon>
        <ListItemText primary={t('core:reloadDirectory')} />
        <MenuKeyBinding keyBinding={keyBindings['reloadDocument']} />
      </MenuItem>,
    );
    // Bookmarking is a Pro feature. Hide the entry entirely when the user
    // opted out of Pro teasers (isHideProFeatures); otherwise show it —
    // functional on Pro, disabled with a PRO badge on the free version.
    if (!hideProFeatures || Pro) {
      menuItems.push(
        <MenuItem
          key={'toggleBookmarkKey'}
          data-tid="toggleBookmarkTID"
          disabled={!Pro}
          aria-label={t(
            isBookmarked ? 'core:removeBookmark' : 'core:addBookmark',
          )}
          onClick={toggleBookmark}
        >
          <ListItemIcon>
            {isBookmarked ? (
              <EntryBookmarkIcon sx={{ color: 'primary.main' }} />
            ) : (
              <EntryBookmarkAddIcon />
            )}
          </ListItemIcon>
          <ListItemText
            primary={
              <>
                {t(isBookmarked ? 'core:removeBookmark' : 'core:addBookmark')}
                {!Pro && <ProLabel />}
              </>
            }
          />
        </MenuItem>,
      );
    }
    menuItems.push(<Divider key={`divider-${menuItems.length}`} />);
    menuItems.push(
      <MenuItem
        key={'openInMainAreaKey'}
        data-tid="openInMainAreaTID"
        aria-label={t('core:openInMainArea')}
        onClick={navigateToFolder}
      >
        <ListItemIcon>
          <NavigateToFolderIcon />
        </ListItemIcon>
        <ListItemText primary={t('core:openInMainArea')} />
      </MenuItem>,
    );
    if (!AppConfig.isNativeMobile) {
      menuItems.push(
        <MenuItem
          key={'openInWindowKey'}
          data-tid="openInWindowTID"
          aria-label={t('core:openInWindow')}
          onClick={openInNewWindow}
        >
          <ListItemIcon>
            <OpenNewWindowIcon />
          </ListItemIcon>
          <ListItemText primary={t('core:openInWindow')} />
        </MenuItem>,
      );
    }
    if (
      !(
        currentLocation?.haveObjectStoreSupport() ||
        currentLocation?.haveWebDavSupport() ||
        AppConfig.isWeb ||
        AppConfig.isNativeMobile
      )
    ) {
      menuItems.push(
        <MenuItem
          key={'openDirectoryExternallyKey'}
          data-tid="openDirectoryExternallyTID"
          aria-label={t('core:openDirectoryExternally')}
          onClick={openNatively}
        >
          <ListItemIcon>
            <OpenEntryNativelyIcon />
          </ListItemIcon>
          <ListItemText primary={t('core:openDirectoryExternally')} />
        </MenuItem>,
      );
    }
    if (desktopMode) {
      menuItems.push(
        <MenuItem
          key={'openInFullWidthKey'}
          data-tid="openInFullWidthTID"
          aria-label={t('core:openInFullWidth')}
          onClick={() => {
            toggleEntryFullWidth();
            handleClose();
          }}
        >
          <ListItemIcon>
            <FullWidthIcon />
          </ListItemIcon>
          <ListItemText primary={t('core:openInFullWidth')} />
          <MenuKeyBinding keyBinding={keyBindings['openInFullWidth']} />
        </MenuItem>,
      );
    }
    if (!currentLocation?.isReadOnly) {
      menuItems.push(<Divider key={`divider-${menuItems.length}`} />);
      menuItems.push(
        <MenuItem
          key={'renameFolderKey'}
          data-tid="renameFolderTID"
          aria-label={t('core:renameDirectory')}
          onClick={() => {
            openRenameEntryDialog();
            handleClose();
          }}
        >
          <ListItemIcon>
            <RenameIcon />
          </ListItemIcon>
          <ListItemText primary={t('core:renameDirectory')} />
          <MenuKeyBinding keyBinding={keyBindings['renameFile']} />
        </MenuItem>,
      );
      menuItems.push(
        <MenuItem
          key={'deleteFolderKey'}
          data-tid="deleteFolderTID"
          aria-label={t('core:deleteDirectory')}
          onClick={() => {
            setDeleteEntryModalOpened();
            handleClose();
          }}
        >
          <ListItemIcon>
            <DeleteIcon />
          </ListItemIcon>
          <ListItemText primary={t('core:deleteDirectory')} />
        </MenuItem>,
      );
    }
  }

  menuItems.push(<Divider key={`divider-${menuItems.length}`} />);
  menuItems.push(
    <MenuItem
      key={'openDirectoryExternallyKey'}
      data-tid="closeEntryTID"
      aria-label={t('core:closeEntry')}
      onClick={startClosingEntry}
    >
      <ListItemIcon>
        <CloseIcon />
      </ListItemIcon>
      <ListItemText primary={t('core:closeEntry')} />
      <MenuKeyBinding keyBinding={keyBindings['closeViewer']} />
    </MenuItem>,
  );

  const entryName = openedEntry.path
    ? extractDirectoryName(openedEntry.path, currentLocation?.getDirSeparator())
    : '';

  return (
    <>
      <Menu
        id="basic-menu"
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleClose}
        anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'left',
        }}
        transformOrigin={{
          vertical: 'top',
          horizontal: 'left',
        }}
      >
        <TsMenuList sx={{ minWidth: 300 }}>{menuItems}</TsMenuList>
      </Menu>
    </>
  );
}

export default EntryContainerMenu;
