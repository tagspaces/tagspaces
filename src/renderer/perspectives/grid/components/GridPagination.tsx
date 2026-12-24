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
import EntryIcon from '-/components/EntryIcon';
import TagContainer from '-/components/TagContainer';
import TagsPreview from '-/components/TagsPreview';
import TsTooltip from '-/components/TsTooltip';
import { useMenuContext } from '-/components/dialogs/hooks/useMenuContext';
import { SelectionArea } from '-/components/drag/SelectionArea';
import SelectionDragLayer from '-/components/drag/SelectionDragLayer';
import LightMdEditor from '-/components/md/LigthMdEditor';
import { TabNames } from '-/hooks/EntryPropsTabsContextProvider';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useDirectoryContentContext } from '-/hooks/useDirectoryContentContext';
import { useOpenedEntryContext } from '-/hooks/useOpenedEntryContext';
import { usePaginationContext } from '-/hooks/usePaginationContext';
import { usePerspectiveSettingsContext } from '-/hooks/usePerspectiveSettingsContext';
import { useSelectedEntriesContext } from '-/hooks/useSelectedEntriesContext';
import CellView from '-/perspectives/common/CellView';
import { CellVisibilityProvider } from '-/perspectives/grid/hooks/CellVisibilityContext';
import { useSortedDirContext } from '-/perspectives/grid/hooks/useSortedDirContext';
import { Pro } from '-/pro';
import { useSearchSummary } from '-/components/SearchResultsSummary';
import { dataTidFormat } from '-/services/test';
import { getDescriptionPreview } from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import { MilkdownProvider } from '@milkdown/react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Grid from '@mui/material/Grid';
import Pagination from '@mui/material/Pagination';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { extractDirectoryName } from '@tagspaces/tagspaces-common/paths';
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { getSelectionKey } from '-/utils/selection';
import useImageUrlLoader from '-/utils/useImageUrlLoader';
import useScrollFade from '-/utils/useScrollFade';
import GridCellsContainer from './GridCellsContainer';

// Utility: Check if Two Rectangles Intersect
function rectIntersects(r1: DOMRect, r2: DOMRect): boolean {
  return !(
    r2.left > r1.right ||
    r2.right < r1.left ||
    r2.top > r1.bottom ||
    r2.bottom < r1.top
  );
}

interface Props {
  desktopMode: boolean;
  getCellContent: (
    fsEntry: TS.FileSystemEntry,
    selected: boolean,
    selectionMode: boolean,
    index: number,
    handleGridContextMenu,
    handleGridCellClick,
    handleGridCellDblClick,
    isLast?: boolean,
  ) => any;
  currentDirectoryPath: string;
  onClick: (event: React.MouseEvent<HTMLDivElement>) => void;
  setSelectedEntries: (selectedEntries: Array<TS.FileSystemEntry>) => void;
  clearSelection: () => void;
}

function GridPagination(props: Props) {
  const { t } = useTranslation();
  const { getCellContent, currentDirectoryPath, setSelectedEntries, onClick } =
    props;
  const { selectedEntries } = useSelectedEntriesContext();
  const { openDirectoryMenu, openRenameEntryDialog } = useMenuContext();
  const {
    showDetails,
    showDescription,
    showDirectories,
    showTags,
    gridPageLimit,
  } = usePerspectiveSettingsContext();
  const { findLocation } = useCurrentLocationContext();
  const { directoryMeta, getAllPropertiesPromise, isSearchMode } =
    useDirectoryContentContext();
  const { sortedDirContent } = useSortedDirContext();
  const { page, pageFiles, setCurrentPage } = usePaginationContext();
  const { openEntry, openedEntry } = useOpenedEntryContext();
  const thumbDialogContext = Pro?.contextProviders?.ThumbDialogContext
    ? useContext<TS.ThumbDialogContextData>(
        Pro.contextProviders.ThumbDialogContext,
      )
    : undefined;

  const currentLocation = findLocation();
  const theme = useTheme();

  // O(1) per-cell selection lookup. CellViews are memoised on the `selected`
  // boolean alone, so swapping a Set in here means a single click only
  // re-renders the previously-selected and the newly-selected cells.
  const selectedKeys = useMemo(() => {
    const s = new Set<string>();
    if (selectedEntries) {
      for (const e of selectedEntries) s.add(getSelectionKey(e));
    }
    return s;
  }, [selectedEntries]);
  const selectionMode = (selectedEntries?.length ?? 0) > 1;

  // Memoize derived values for performance
  const showPagination = useMemo(
    () => sortedDirContent.length !== pageFiles.length,
    [sortedDirContent.length, pageFiles.length],
  );
  const paginationCount = useMemo(
    () =>
      showPagination ? Math.ceil(sortedDirContent.length / gridPageLimit) : 10,
    [showPagination, sortedDirContent.length, gridPageLimit],
  );

  const [backgroundImage, setBackgroundImage] = useState<string>('none');
  const [thumbImage, setThumbImage] = useState<string>('none');
  const loadBgndUrl = useImageUrlLoader();
  const loadThumbUrl = useImageUrlLoader();
  const containerEl = useRef<HTMLDivElement>(null);
  useScrollFade({ ref: containerEl });

  useEffect(() => {
    if (containerEl.current) {
      containerEl.current.scrollTop = 0;
    }
    if (currentLocation) {
      loadBgndUrl(
        currentLocation.getFolderBgndPath(
          currentDirectoryPath,
          directoryMeta?.lastUpdated,
        ),
        (bgPath) => setBackgroundImage(bgPath ? `url("${bgPath}")` : 'none'),
      );
      loadThumbUrl(
        currentLocation.getFolderThumbPath(
          currentDirectoryPath,
          directoryMeta?.lastUpdated,
        ),
        (thumbPath) =>
          setThumbImage(thumbPath ? `url("${thumbPath}")` : 'none'),
      );
    }
  }, [currentDirectoryPath, directoryMeta?.lastUpdated, currentLocation]);

  // When a file is opened the perspective pane shrinks (the file viewer takes
  // part of the width), which can reflow the opened entry's cell off-screen.
  // Keep it within the visible area — including while the pane width animates.
  useEffect(() => {
    const container = containerEl.current;
    const openedPath = openedEntry?.path;
    if (!container || !openedPath) return;

    const entry = pageFiles.find((e) => e.path === openedPath);
    if (!entry) return; // opened file is on another page / not listed

    let raf = 0;
    const scrollOpenedIntoView = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const cell = container.querySelector(`[data-entry-id="${entry.uuid}"]`);
        cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
    };

    scrollOpenedIntoView();

    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scrollOpenedIntoView);
      ro.observe(container);
    }

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [openedEntry?.path, pageFiles]);

  const handleChange = useCallback(
    (event: React.ChangeEvent<unknown>, value: number) => {
      setCurrentPage(value);
      if (containerEl.current) {
        containerEl.current.scrollTop = 0;
      }
    },
    [setCurrentPage],
  );

  const folderName = useMemo(
    () => extractDirectoryName(currentDirectoryPath),
    [currentDirectoryPath],
  );

  const dirColor = useMemo(
    () => directoryMeta?.color || 'transparent',
    [directoryMeta?.color],
  );

  // Count files and directories without allocating arrays
  const { fileCount, dirCount } = useMemo(() => {
    let fileCount = 0;
    let dirCount = 0;
    for (const entry of sortedDirContent) {
      if (entry.isFile) fileCount++;
      else dirCount++;
    }
    return { fileCount, dirCount };
  }, [sortedDirContent]);

  const searchSummary = useSearchSummary();
  const folderSummary = useMemo(() => {
    if (selectedEntries && selectedEntries.length > 0) {
      return t('core:entriesSelected', { count: selectedEntries.length });
    }
    // in search mode: count, query and scope instead of the folder counts
    if (searchSummary) {
      return searchSummary.running
        ? t('core:searching')
        : searchSummary.summaryText;
    }
    return dirCount > 0
      ? t('core:foldersAndFilesFound', { folders: dirCount, files: fileCount })
      : t('core:filesFound', { files: fileCount });
  }, [
    selectedEntries,
    searchSummary?.running,
    searchSummary?.summaryText,
    dirCount,
    fileCount,
    t,
  ]);

  // Called when a selection drag ends. We look for any item elements whose
  // bounding rectangle intersects the drag rectangle.
  const handleSelect = useCallback(
    (selectionRect: DOMRect) => {
      const container = containerEl.current;
      if (!container) return;

      const newlySelected: string[] = [];
      const itemElements = container.querySelectorAll('[data-entry-id]');
      itemElements.forEach((el) => {
        const itemRect = el.getBoundingClientRect();
        if (rectIntersects(selectionRect, itemRect)) {
          const id = el.getAttribute('data-entry-id');
          if (id) newlySelected.push(id);
        }
      });
      if (newlySelected.length > 0) {
        setSelectedEntries(
          pageFiles.filter((e) => newlySelected.includes(e.uuid)),
        );
      }
    },
    [pageFiles, setSelectedEntries],
  );

  // Memoized folder details
  const folderDetails = useMemo(
    () => (
      <Grid size={12} sx={{ position: 'relative', overflowY: 'auto' }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            overflow: 'auto',
            padding: '10px',
            marginRight: '160px',
            width: 'fit-content',
            borderRadius: 8,
            color: theme.palette.text.primary,
          }}
        >
          <TsTooltip title={t('core:renameDirectory')}>
            <ButtonBase
              data-tid={`currentDir_${dataTidFormat(folderName)}`}
              sx={{
                fontSize: '1.5rem',
                filter: `drop-shadow(0px 0px 4px ${theme.palette.background.default})`,
              }}
              onClick={() => {
                setSelectedEntries([]);
                openRenameEntryDialog();
              }}
            >
              {folderName}
            </ButtonBase>
          </TsTooltip>
          {showTags ? (
            <Box sx={{ paddingLeft: '5px' }}>
              {directoryMeta?.tags?.map((tag) => (
                <TagContainer key={tag.title} tag={tag} tagMode="display" />
              ))}
            </Box>
          ) : (
            <TagsPreview showFirstTag tags={directoryMeta?.tags} />
          )}
        </Box>
        <Box
          data-tid={`allFilesCount${fileCount}`}
          sx={{
            paddingBottom: '5px',
            marginTop: '10px',
            marginRight: '160px',
            padding: '10px',
            borderRadius: '10px',
            width: 'fit-content',
            color: theme.palette.text.primary,
          }}
        >
          <Typography
            sx={{
              fontSize: '0.9rem',
              filter: `drop-shadow(0px 0px 4px ${theme.palette.background.default})`,
            }}
          >
            {folderSummary}
          </Typography>
          {!showDescription && directoryMeta?.description && (
            <Typography
              sx={{
                fontSize: '0.8rem',
                wordBreak: 'break-all',
                filter: `drop-shadow(0px 0px 2px ${theme.palette.background.default})`,
                height: 45,
                overflowY: 'auto',
              }}
            >
              {getDescriptionPreview(directoryMeta.description, 200)}
            </Typography>
          )}
        </Box>
        <TsTooltip title={t('core:changeThumbnail')} placement="bottom">
          <Box
            sx={{
              ':hover': { border: '1px dashed gray !important' },
              backgroundImage: thumbImage,
              borderRadius: AppConfig.defaultCSSRadius,
              border: '1px solid transparent',
              height: 100,
              width: 100,
              backgroundSize: 'cover',
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'center center',
              position: 'absolute',
              top: 0,
              right: 7,
              cursor: 'pointer',
            }}
            data-tid="folderThumbTID"
            onClick={() => {
              if (Pro) {
                getAllPropertiesPromise(currentDirectoryPath).then(
                  (fsEntry: TS.FileSystemEntry) =>
                    thumbDialogContext.openThumbsDialog(fsEntry),
                );
              }
            }}
          />
        </TsTooltip>
      </Grid>
    ),
    [
      folderName,
      folderSummary,
      showTags,
      showDescription,
      directoryMeta?.tags,
      directoryMeta?.description,
      thumbImage,
      fileCount,
      theme.palette.text.primary,
      theme.palette.background.default,
      currentDirectoryPath,
    ],
  );

  // Memoized folder description (MilkdownProvider is expensive to mount)
  const folderDescription = useMemo(
    () =>
      showDescription &&
      directoryMeta?.description && (
        <Grid
          title={`${t('core:folderDescription')} - ${t('core:doubleClickToEdit')}`}
          size={12}
          className="gridPagination"
          sx={{
            backgroundColor: theme.palette.background.default,
            borderBottom: `1px solid ${theme.palette.divider}`,
            marginTop: '10px',
            marginLeft: '8px',
            marginRight: '8px',
            marginBottom: '5px',
            borderRadius: AppConfig.defaultCSSRadius,
          }}
          onDoubleClick={() =>
            openEntry(currentDirectoryPath, TabNames.descriptionTab)
          }
        >
          <style>
            {`
              .gridPagination .milkdown .ProseMirror h1 { margin-top: 10px; }
              .gridPagination .milkdown { border-radius: ${AppConfig.defaultCSSRadius}; }
              .gridPagination .milkdown .ProseMirror a { color: ${theme.palette.primary.main}; }
            `}
          </style>
          <MilkdownProvider>
            <LightMdEditor
              defaultContent={directoryMeta.description}
              placeholder=""
            />
          </MilkdownProvider>
        </Grid>
      ),
    [
      showDescription,
      directoryMeta?.description,
      currentDirectoryPath,
      theme.palette.background.default,
      theme.palette.divider,
      theme.palette.primary.main,
    ],
  );

  // Render empty state
  const renderEmptyState = useCallback(
    (message: string) => (
      <Box sx={{ textAlign: 'center' }}>
        {!showDescription && directoryMeta?.description && (
          <Box sx={{ position: 'relative', mx: 'auto', maxWidth: 150 }}>
            <EntryIcon isFile={false} />
          </Box>
        )}
        <Typography
          sx={{ padding: '15px', color: theme.palette.text.secondary }}
        >
          {message}
        </Typography>
        {!AppConfig.isNativeMobile && (
          <Typography sx={{ color: theme.palette.text.secondary }}>
            {t('core:dragAndDropToImport')}
          </Typography>
        )}
      </Box>
    ),
    [showDescription, directoryMeta?.description, theme.palette.text.secondary],
  );

  return (
    <Box
      data-tid="backgroundTID"
      sx={{
        height: '100%',
        background: dirColor,
      }}
    >
      <Box
        onContextMenu={(event: React.MouseEvent<HTMLDivElement>) =>
          openDirectoryMenu(event, currentDirectoryPath)
        }
        onClick={onClick}
        sx={{
          backgroundImage: backgroundImage,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          overflowX: 'hidden',
          backgroundSize: 'cover',
          backgroundRepeat: 'no-repeat',
        }}
      >
        <Box sx={{ flexShrink: 0 }}>
          <Grid container spacing={0}>
            <Grid size={12} sx={{ height: 70 }} />
            {showDetails && folderDetails}
          </Grid>
        </Box>
        <Box
          ref={containerEl}
          sx={{ flexGrow: 1, overflowY: 'auto', overflowX: 'hidden' }}
        >
          <Grid container spacing={0}>
            {folderDescription}
          </Grid>
          <SelectionDragLayer />
          <SelectionArea onSelect={handleSelect}>
            <CellVisibilityProvider scrollRoot={containerEl}>
              <GridCellsContainer>
                {pageFiles.length < 1 &&
                  // in search mode SearchResultsSummary explains empty results
                  !isSearchMode &&
                  renderEmptyState(t('core:noFileFolderFound'))}
                {fileCount < 1 &&
                  dirCount >= 1 &&
                  !showDirectories &&
                  renderEmptyState(t('core:noFileButFoldersFound'))}
                {pageFiles.map((entry, index) => (
                  <CellView
                    // Key on the stable path, not uuid: an entry's uuid can be
                    // regenerated across directory reloads (e.g. thumbnail meta
                    // merges), which would remount the cell and blank/reload its
                    // thumbnail. Path is unique within a directory and stable.
                    key={entry.path}
                    fsEntry={entry}
                    index={index}
                    selected={selectedKeys.has(getSelectionKey(entry))}
                    selectionMode={selectionMode}
                    cellContent={getCellContent}
                    isLast={index === pageFiles.length - 1}
                  />
                ))}
                {pageFiles.length > 0 && (
                  <>
                    <Box sx={{ flexGrow: 1 }} />
                    <Box sx={{ flexGrow: 1 }} />
                  </>
                )}
              </GridCellsContainer>
            </CellVisibilityProvider>
            {showPagination && (
              <TsTooltip title={folderSummary}>
                <Pagination
                  sx={{
                    left: 15,
                    bottom: -35,
                    zIndex: 1100,
                    position: 'absolute',
                    backgroundColor: theme.palette.background.default,
                    border: '1px solid ' + theme.palette.divider,
                    opacity: 0.97,
                    padding: '2px',
                    borderRadius: AppConfig.defaultCSSRadius,
                  }}
                  count={paginationCount}
                  page={page}
                  onChange={handleChange}
                />
              </TsTooltip>
            )}
            {!showDetails &&
              // in search mode the summary is not only in the pagination tooltip
              (!showPagination || isSearchMode) &&
              pageFiles.length > 0 && (
                <Box sx={{ padding: '15px', bottom: '10px' }}>
                  <Typography
                    sx={{
                      fontSize: '0.8rem',
                      filter: `drop-shadow(0px 0px 4px ${theme.palette.background.default})`,
                      color: theme.palette.text.primary,
                    }}
                  >
                    {folderSummary}
                  </Typography>
                </Box>
              )}
          </SelectionArea>
        </Box>
      </Box>
    </Box>
  );
}

export default GridPagination;
