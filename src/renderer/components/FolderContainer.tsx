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
import { BetaLabel } from '-/components/HelperComponents';
import PathBreadcrumbs from '-/components/PathBreadcrumbs';
import RenderPerspective from '-/components/RenderPerspective';
import SearchBox from '-/components/SearchBox';
import SearchResultsSummary, {
  SearchNoResults,
} from '-/components/SearchResultsSummary';
import TsButton from '-/components/TsButton';
import TsIconButton from '-/components/TsIconButton';
import TsMenuList from '-/components/TsMenuList';
import TsTooltip from '-/components/TsTooltip';
import { AIProvider } from '-/components/chat/ChatTypes';
import { adjustKeyBinding } from '-/components/dialogs/KeyboardDialog';
import { useFileUploadDialogContext } from '-/components/dialogs/hooks/useFileUploadDialogContext';
import { useProTeaserDialogContext } from '-/components/dialogs/hooks/useProTeaserDialogContext';
import { TabNames } from '-/hooks/EntryPropsTabsContextProvider';
import { useBrowserHistoryContext } from '-/hooks/useBrowserHistoryContext';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useDirectoryContentContext } from '-/hooks/useDirectoryContentContext';
import { useOpenedEntryContext } from '-/hooks/useOpenedEntryContext';
import { usePerspectivesUsedInFolder } from '-/hooks/usePerspectivesUsedInFolder';
import { getVisiblePerspectives, PerspectiveIDs } from '-/perspectives';
import { getSwitcherPerspectives } from '-/perspectives/availability';
import { Pro } from '-/pro';
import { getProgress } from '-/reducers/app';
import {
  getDefaultAIProvider,
  getDesktopMode,
  getEnabledPerspectives,
  getHiddenSwitcherPerspectives,
  getKeyBindingObject,
  isDevMode,
  isHideProFeatures,
} from '-/reducers/settings';
import { CommonLocation } from '-/utils/CommonLocation';
import { Fab, ListItemIcon, ListItemText, Menu, MenuItem } from '@mui/material';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';
import {
  AIIcon,
  GoBackIcon,
  GoForwardIcon,
  MainMenuIcon,
  PerspectiveIcon,
  SearchIcon,
} from './CommonIcons';
import TsToggleButton from './TsToggleButton';

interface Props {
  toggleDrawer?: () => void;
  drawerOpened: boolean;
  hidden?: boolean;
}

function FolderContainer({ toggleDrawer, drawerOpened, hidden }: Props) {
  const devMode = useSelector(isDevMode);
  const { t } = useTranslation();
  const theme = useTheme();
  const keyBindings = useSelector(getKeyBindingObject);
  const { findLocation } = useCurrentLocationContext();
  const { goForward, goBack, canGoBack, canGoForward } =
    useBrowserHistoryContext();
  const { openFileUploadDialog } = useFileUploadDialogContext();
  const { openProTeaserDialog } = useProTeaserDialogContext();
  const { openEntry } = useOpenedEntryContext();
  const aiDefaultProvider: AIProvider = useSelector(getDefaultAIProvider);
  const {
    currentDirectoryEntries,
    currentDirectory,
    currentPerspective,
    setManualDirectoryPerspective,
    enterSearchMode,
    isSearchMode,
  } = useDirectoryContentContext();

  // Grid and List show the search summary in their folder details line
  const showSearchSummary =
    isSearchMode &&
    !!currentPerspective &&
    currentPerspective !== PerspectiveIDs.UNSPECIFIED &&
    currentPerspective !== PerspectiveIDs.GRID &&
    currentPerspective !== PerspectiveIDs.LIST;

  const isDesktopMode = useSelector(getDesktopMode);
  const hideProFeatures: boolean = useSelector(isHideProFeatures);
  const enabledPerspectives: string[] = useSelector(getEnabledPerspectives);
  const progress = useSelector(getProgress);

  const visiblePerspectives = useMemo(
    () => getVisiblePerspectives(enabledPerspectives, hideProFeatures, Pro),
    [enabledPerspectives, hideProFeatures],
  );

  const hiddenPerspectives: string[] = useSelector(
    getHiddenSwitcherPerspectives,
  );
  const usedPerspectives = usePerspectivesUsedInFolder(
    `${currentDirectory?.locationID}:${currentDirectory?.path}`,
    currentPerspective,
    hiddenPerspectives,
  );
  const switcherPerspectives = useMemo(
    () =>
      getSwitcherPerspectives(
        visiblePerspectives,
        hiddenPerspectives,
        usedPerspectives,
        !!Pro,
      ),
    [visiblePerspectives, hiddenPerspectives, usedPerspectives],
  );

  const [perspectiveMenuAnchorEl, setPerspectiveMenuAnchorEl] =
    useState<null | HTMLElement>(null);
  const [hasAIChat, setHasAIChat] = useState<boolean>(false);

  // Check if AI chat folder exists
  useEffect(() => {
    haveAIChat()
      .then((hasChat) => setHasAIChat(hasChat))
      .catch(() => setHasAIChat(false));
  }, [currentDirectory?.path]);

  const openPerspectiveMenu = useCallback(
    (event: React.MouseEvent<HTMLElement>) =>
      setPerspectiveMenuAnchorEl(event.currentTarget),
    [],
  );
  const handlePerspectiveMenuClose = useCallback(
    () => setPerspectiveMenuAnchorEl(null),
    [],
  );

  const showWelcomePanel =
    !currentDirectory?.path && currentDirectoryEntries.length < 1;

  // Memoized progress value calculation
  const getProgressValue = useCallback(() => {
    const objProgress = progress.find(
      (fileProgress) =>
        fileProgress.progress < 100 && fileProgress.progress > -1,
    );
    return objProgress ? objProgress.progress : 100;
  }, [progress]);

  function haveAIChat(): Promise<boolean> {
    if (!currentDirectory || !currentDirectory.path)
      return Promise.resolve(false);
    const location: CommonLocation = findLocation();
    const dirSeparator = location
      ? location.getDirSeparator()
      : AppConfig.dirSeparator;
    const aiChatPath =
      currentDirectory.path +
      dirSeparator +
      AppConfig.metaFolder +
      dirSeparator +
      AppConfig.aiFolder;
    return location?.checkDirExist(aiChatPath);
  }

  // Memoized search key binding
  const openSearchKeyBinding = useMemo(
    () => adjustKeyBinding(keyBindings.openSearch),
    [keyBindings.openSearch],
  );

  // Memoized toggle buttons for perspectives
  const perspectiveToggleButtons = useMemo(
    () =>
      switcherPerspectives.map((perspective) => (
        <TsToggleButton
          value={perspective.id}
          aria-label={perspective.id}
          key={perspective.id}
          data-tid={perspective.key}
          onClick={() => switchPerspective(perspective.id)}
          sx={{
            opacity: 0.9,
            backgroundColor: theme.palette.background.default,
            border: `1px solid ${theme.palette.divider}`,
            '&:hover, &.Mui-selected, &.Mui-selected:hover': {
              backgroundColor:
                theme.palette.mode === 'dark'
                  ? theme.palette.grey[800]
                  : theme.palette.grey[200],
            },
          }}
        >
          <TsTooltip
            title={
              perspective.title +
              (perspective.beta ? ' ' + t('core:betaStatus').toUpperCase() : '')
            }
          >
            <Box sx={{ display: 'flex' }}>{perspective.icon}</Box>
          </TsTooltip>
        </TsToggleButton>
      )),
    [
      switcherPerspectives,
      theme.palette.background.default,
      theme.palette.divider,
      t,
    ],
  );

  // Memoized menu items for perspectives
  const perspectiveMenuItems = useMemo(
    () =>
      switcherPerspectives.map((perspective) => (
        <MenuItem
          key={perspective.key}
          data-tid={perspective.key}
          onClick={() => {
            handlePerspectiveMenuClose();
            switchPerspective(perspective.id);
          }}
        >
          <ListItemIcon>{perspective.icon}</ListItemIcon>
          <ListItemText
            primary={
              <>
                {perspective.title}
                {perspective.beta && <BetaLabel />}
              </>
            }
          />
        </MenuItem>
      )),
    [switcherPerspectives, handlePerspectiveMenuClose],
  );

  // Memoized CircularProgress with label
  const CircularProgressWithLabel = useCallback(
    (prop: { value: number }) => (
      <Box
        sx={{
          position: 'relative',
          display: 'inline-flex',
        }}
      >
        <CircularProgress size={24} variant="determinate" {...prop} />
        <Box
          sx={{
            top: 0,
            left: 0,
            bottom: 0,
            right: 0,
            position: 'absolute',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Typography
            variant="caption"
            component="div"
            sx={{ color: theme.palette.text.primary, fontSize: '8px' }}
          >
            {`${prop.value}%`}
          </Typography>
        </Box>
      </Box>
    ),
    [theme.palette.text.primary],
  );

  // Memoized switchPerspective handler
  const switchPerspective = useCallback(
    (perspectiveId: string) => {
      if (
        Pro ||
        perspectiveId === PerspectiveIDs.GRID ||
        perspectiveId === PerspectiveIDs.LIST
      ) {
        setManualDirectoryPerspective(perspectiveId);
      } else if (
        [
          PerspectiveIDs.GALLERY,
          PerspectiveIDs.STREAM,
          PerspectiveIDs.MAPIQUE,
          PerspectiveIDs.KANBAN,
          PerspectiveIDs.FOLDERVIZ,
          PerspectiveIDs.CALENDAR,
        ].includes(perspectiveId)
      ) {
        openProTeaserDialog(perspectiveId);
      }
    },
    [setManualDirectoryPerspective, openProTeaserDialog],
  );

  const openSearchMode = useCallback(() => {
    enterSearchMode();
  }, [enterSearchMode]);

  const smallScreen = useMediaQuery(theme.breakpoints.down('md'));
  const readOnlyLocation = findLocation()?.isReadOnly;

  return (
    <Box
      sx={{
        width: '100%',
        display: hidden ? 'none' : 'flex',
        height: 'calc(100% - 50px)',
        backgroundColor: theme.palette.background.default,
        flexDirection: 'column',
        position: 'relative',
      }}
      data-tid="folderContainerTID"
    >
      {/* Top Bar */}
      <Box
        sx={{
          paddingLeft: '5px',
          paddingRight: '5px',
          display: 'flex',
          alignItems: 'center',
          minHeight: 50,
          WebkitAppRegion: 'drag',
          marginLeft:
            AppConfig.isMacLike &&
            isDesktopMode &&
            !AppConfig.isWeb &&
            !drawerOpened
              ? '60px'
              : 0,
        }}
      >
        <TsIconButton
          id="mobileMenuButton"
          sx={{ WebkitAppRegion: 'no-drag' }}
          onClick={toggleDrawer}
          tooltip={t('core:toggleSidebar')}
        >
          <MainMenuIcon />
        </TsIconButton>
        <TsIconButton
          tooltip={
            t('core:goback') + ' - BETA - ' + t('core:gobackClarification')
          }
          id="goBackButton"
          disabled={!canGoBack}
          onClick={goBack}
          sx={{ WebkitAppRegion: 'no-drag' }}
        >
          <GoBackIcon />
        </TsIconButton>
        {!smallScreen && (
          <TsIconButton
            tooltip={t('core:goforward') + ' - BETA'}
            id="goForwardButton"
            disabled={!canGoForward}
            onClick={goForward}
            sx={{ WebkitAppRegion: 'no-drag' }}
          >
            <GoForwardIcon />
          </TsIconButton>
        )}
        {isSearchMode ? (
          <SearchBox />
        ) : (
          <>
            <Box
              sx={{
                margin: '0 10px',
                flex: '1 1 1%',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <TsButton
                data-tid="toggleSearch"
                onClick={openSearchMode}
                startIcon={<SearchIcon />}
                sx={{
                  borderColor: theme.palette.divider,
                  color: theme.palette.text.primary,
                  marginTop: '-2px',
                  marginRight: 0,
                  marginLedt: 0,
                  minWidth: '80px',
                  maxHeight: 32,
                  width: 'stretch',
                  maxWidth: '200px',
                  margin: '0 auto',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  WebkitAppRegion: 'no-drag',
                }}
              >
                {t('core:searchTitle')}
                {isDesktopMode && (
                  <>
                    <Box sx={{ width: 10 }} />
                    {openSearchKeyBinding}{' '}
                  </>
                )}
              </TsButton>
            </Box>
            {progress?.length > 0 && (
              <TsIconButton
                id="progressButton"
                title={t('core:progress')}
                data-tid="uploadProgress"
                onClick={() => openFileUploadDialog()}
                sx={{
                  position: 'relative',
                  padding: '8px 12px 6px 8px',
                  margin: 0,
                  WebkitAppRegion: 'no-drag',
                }}
              >
                <CircularProgressWithLabel value={getProgressValue()} />
              </TsIconButton>
            )}
            <PathBreadcrumbs
              switchPerspective={switchPerspective}
              isDesktopMode={isDesktopMode}
            />
          </>
        )}
      </Box>
      {/* Content Area */}
      <Box sx={{ minHeight: '100%', width: '100%', overflowY: 'auto' }}>
        {/* eslint-disable-next-line jsx-a11y/anchor-has-content,jsx-a11y/anchor-is-valid */}
        <a href="#" id="downloadFile" />
        <RenderPerspective />
      </Box>
      {isSearchMode && <SearchNoResults />}
      {/* Perspective Switcher */}
      {isDesktopMode ? (
        <Box
          sx={{
            bottom: -35,
            right: 15,
            zIndex: 1000,
            position: 'absolute',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          {/* right side, so the bottom-left stays free for the pagination */}
          {showSearchSummary && <SearchResultsSummary />}
          <ToggleButtonGroup
            value={currentPerspective}
            size="small"
            data-tid="floatingPerspectiveSwitcher"
            disabled={showWelcomePanel}
            aria-label="change perspective"
            color="primary"
            exclusive
          >
            {perspectiveToggleButtons}
          </ToggleButtonGroup>
          {aiDefaultProvider && (
            <ToggleButtonGroup
              size="small"
              disabled={showWelcomePanel}
              aria-label="open folder ai chat"
              exclusive
            >
              <TsToggleButton
                value=""
                tooltip={
                  readOnlyLocation
                    ? t('core:aiChatForFolderDisabled')
                    : hasAIChat
                      ? t('core:aiChatAvailable')
                      : t('core:aiChatForFolder')
                }
                aria-label="chat-label"
                data-tid="chatTID"
                sx={{
                  marginLeft: '5px',
                  backgroundColor: theme.palette.background.default,
                  border: `1px solid ${theme.palette.divider}`,
                  '&:hover': {
                    backgroundColor:
                      theme.palette.mode === 'dark'
                        ? theme.palette.grey[800]
                        : theme.palette.grey[200],
                    borderColor: theme.palette.text.secondary,
                  },
                }}
                onClick={() => {
                  if (readOnlyLocation) return;
                  openEntry(currentDirectory.path, TabNames.aiTab);
                }}
              >
                <AIIcon color={hasAIChat ? 'primary' : 'inherit'} />
              </TsToggleButton>
            </ToggleButtonGroup>
          )}
        </Box>
      ) : (
        <>
          <Fab
            size="medium"
            color="primary"
            aria-label="add"
            data-tid="perspectiveMenuButtonTID"
            sx={{
              bottom: -30,
              right: 20,
              position: 'absolute',
            }}
            onClick={openPerspectiveMenu}
          >
            <PerspectiveIcon />
          </Fab>
          {showSearchSummary && (
            <Box
              sx={{
                position: 'absolute',
                bottom: -24,
                right: 80,
                zIndex: 1000,
              }}
            >
              <SearchResultsSummary />
            </Box>
          )}
          <Menu
            id="demo-positioned-menu"
            aria-labelledby="demo-positioned-button"
            anchorEl={perspectiveMenuAnchorEl}
            open={Boolean(perspectiveMenuAnchorEl)}
            onClose={handlePerspectiveMenuClose}
            anchorOrigin={{
              vertical: 'top',
              horizontal: 'left',
            }}
            transformOrigin={{
              vertical: 'bottom',
              horizontal: 'center',
            }}
          >
            <TsMenuList>{perspectiveMenuItems}</TsMenuList>
          </Menu>
        </>
      )}
    </Box>
  );
}

export default React.memo(FolderContainer);
