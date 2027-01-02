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
import { FolderOutlineIcon } from '-/components/CommonIcons';
import DragItemTypes from '-/components/DragItemTypes';
import TargetFileBox from '-/components/TargetFileBox';
import TargetMoveFileBox from '-/components/TargetMoveFileBox';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import {
  canExpand,
  findFolder,
  getFolderId,
  SubFolder,
} from '-/utils/folderTree';
import { Box, CircularProgress, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { SimpleTreeView } from '@mui/x-tree-view/SimpleTreeView';
import {
  TreeItem,
  treeItemClasses,
  TreeItemContent,
} from '@mui/x-tree-view/TreeItem';
import { locationType } from '@tagspaces/tagspaces-common/misc';
import {
  ComponentProps,
  KeyboardEvent,
  MouseEvent,
  SyntheticEvent,
  useState,
} from 'react';
import { NativeTypes } from 'react-dnd-html5-backend';

type FileDropHandler = (item: any, monitor: any) => void;

/** With it the tree view skips its own handling of an event */
type TreeViewEvent<E> = E & { defaultMuiPrevented?: boolean };

/** Used by the tree, but some are also key bindings for the opened folder */
const TREE_KEYS = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'Enter',
  ' ',
];

/**
 * The row of a folder without its subfolders, which is the drop target for
 * files. It has to stay outside of FolderTree: as a component created while
 * rendering, it would be mounted again every time.
 */
function FolderTreeItemContent({
  folder,
  onFileMoveDrop,
  ...contentProps
}: ComponentProps<typeof TreeItemContent> & {
  folder: SubFolder;
  onFileMoveDrop: FileDropHandler;
}) {
  const { findLocation } = useCurrentLocationContext();
  const content = <TreeItemContent {...contentProps} />;
  if (
    !AppConfig.isElectron &&
    findLocation(folder.locationID)?.type === locationType.TYPE_CLOUD
  ) {
    // DnD to S3 location is not permitted in web browser without <input> element
    return content;
  }
  return (
    <TargetFileBox
      accepts={[NativeTypes.FILE]}
      directoryPath={folder.path}
      locationId={folder.locationID}
    >
      <Box sx={{ position: 'relative' }}>
        <TargetMoveFileBox
          accepts={[DragItemTypes.FILE]}
          onDrop={onFileMoveDrop}
          targetLocation={folder}
        >
          {content}
        </TargetMoveFileBox>
      </Box>
    </TargetFileBox>
  );
}

function LoadingIcon() {
  return <CircularProgress size={12} thickness={6} color="inherit" />;
}

/** The arrow keys should stay usable for the files after a click in the tree */
function releaseFocus(event: MouseEvent<HTMLElement>) {
  event.currentTarget.closest<HTMLElement>('[role="treeitem"]')?.blur();
}

interface Props {
  label: string;
  folders: SubFolder[];
  currentPath: string | undefined;
  /** Loads the subfolders in `folders`, and returns them */
  loadSubFolders: (folder: SubFolder) => Promise<SubFolder[]>;
  onOpen: (folder: SubFolder) => void;
  onFileMoveDrop: FileDropHandler;
}

function FolderTree(props: Props) {
  const {
    label,
    folders,
    currentPath,
    loadSubFolders,
    onOpen,
    onFileMoveDrop,
  } = props;
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [loadingIds, setLoadingIds] = useState<string[]>([]);

  const addExpanded = (id: string) =>
    setExpandedIds((ids) => (ids.includes(id) ? ids : [...ids, id]));

  const collapse = (id: string) =>
    setExpandedIds((ids) => ids.filter((i) => i !== id));

  const expand = (folder: SubFolder) => {
    const id = getFolderId(folder.path);
    // known subfolders are shown at once, and loaded again in the background
    const isLoaded = folder.children !== undefined;
    if (isLoaded) {
      addExpanded(id);
    }
    if (loadingIds.includes(id)) {
      return;
    }
    setLoadingIds((ids) => [...ids, id]);
    loadSubFolders(folder)
      .then((children) => {
        if (children.length === 0) {
          collapse(id);
        } else if (!isLoaded) {
          addExpanded(id);
        }
        return true;
      })
      .catch((error) => {
        // the folder stays collapsed, so loading it can be tried again
        console.error('Loading the subfolders of ' + folder.path, error);
      })
      .finally(() => setLoadingIds((ids) => ids.filter((i) => i !== id)));
  };

  // from the keyboard, clicks are handled in the items
  const handleExpandedItemsChange = (
    _event: SyntheticEvent | null,
    ids: string[],
  ) => {
    expandedIds.filter((id) => !ids.includes(id)).forEach(collapse);
    ids
      .filter((id) => !expandedIds.includes(id))
      .forEach((id) => {
        const folder = findFolder(folders, id);
        if (folder) {
          expand(folder);
        }
      });
  };

  const renderFolder = (folder: SubFolder) => {
    const id = getFolderId(folder.path);
    const isLoading = folder.children === undefined && loadingIds.includes(id);

    const handleOpen = (event: TreeViewEvent<MouseEvent<HTMLElement>>) => {
      event.defaultMuiPrevented = true;
      releaseFocus(event);
      onOpen(folder);
    };
    const handleToggle = (event: TreeViewEvent<MouseEvent<HTMLElement>>) => {
      event.defaultMuiPrevented = true;
      if (!canExpand(folder)) {
        return; // no arrow, a part of the row as any other
      }
      event.stopPropagation();
      releaseFocus(event);
      if (expandedIds.includes(id)) {
        collapse(id);
      } else {
        expand(folder);
      }
    };
    const handleKeyDown = (
      event: TreeViewEvent<KeyboardEvent<HTMLLIElement>>,
    ) => {
      // the events of the subfolders are bubbling
      if (
        event.target === event.currentTarget &&
        (event.key === 'Enter' || event.key === ' ') &&
        !(event.ctrlKey || event.metaKey || event.altKey)
      ) {
        event.defaultMuiPrevented = true;
        event.preventDefault();
        onOpen(folder);
      }
    };

    return (
      <TreeItem
        key={id}
        itemId={id}
        label={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <FolderOutlineIcon />
            <Typography noWrap title={folder.name}>
              {folder.name}
            </Typography>
          </Box>
        }
        onKeyDown={handleKeyDown}
        slots={{
          content: FolderTreeItemContent,
          ...(isLoading && { expandIcon: LoadingIcon }),
        }}
        slotProps={{
          content: {
            folder,
            onFileMoveDrop,
            onClick: handleOpen,
            'data-tid': 'folderTreeItem_' + folder.name.replace(/ /g, '_'),
          } as any,
          iconContainer: {
            onClick: handleToggle,
            'data-tid': 'folderTreeToggle',
          } as any,
        }}
      >
        {folder.children === undefined ? (
          // never shown, but it makes the folder expandable
          <></>
        ) : (
          folder.children.length > 0 && folder.children.map(renderFolder)
        )}
      </TreeItem>
    );
  };

  return (
    <SimpleTreeView
      aria-label={label}
      data-tid="folderTree"
      itemChildrenIndentation={20}
      expandedItems={expandedIds}
      onExpandedItemsChange={handleExpandedItemsChange}
      selectedItems={getFolderId(currentPath) || null}
      onKeyDown={(event) => {
        if (
          TREE_KEYS.includes(event.key) &&
          !(event.ctrlKey || event.metaKey || event.altKey)
        ) {
          event.stopPropagation();
        }
      }}
      sx={{
        borderRadius: AppConfig.defaultCSSRadius,
        backgroundColor: (theme) => alpha(theme.palette.grey.A400, 0.2),
        marginBottom: '5px',
        color: 'text.secondary',
        [`& .${treeItemClasses.content}`]: {
          padding: '8px',
          paddingLeft:
            'calc(8px + var(--TreeView-itemChildrenIndentation) * var(--TreeView-itemDepth))',
          borderRadius: '5px',
          gap: '6px',
          '&[data-focused]': { backgroundColor: 'transparent' },
          '&[data-selected], &[data-selected][data-focused]': {
            backgroundColor: (theme) => alpha(theme.palette.primary.main, 0.15),
          },
          '&:hover, &[data-selected]:hover': {
            backgroundColor: (theme) =>
              alpha(theme.palette.primary.light, 0.53),
          },
        },
        // only for the keyboard, and not for the rows of the subfolders
        [`& .${treeItemClasses.root}:focus-visible > .${treeItemClasses.content}, & .${treeItemClasses.root}:focus-visible > div .${treeItemClasses.content}`]:
          {
            outline: (theme) => `2px solid ${theme.palette.primary.main}`,
            outlineOffset: '-2px',
          },
      }}
    >
      {folders.map(renderFolder)}
    </SimpleTreeView>
  );
}

export default FolderTree;
