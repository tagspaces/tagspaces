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

import FolderTree from '-/components/FolderTree';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useDirectoryContentContext } from '-/hooks/useDirectoryContentContext';
import { getShowUnixHiddenEntries } from '-/reducers/settings';
import { resolveRelativePath } from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import {
  findFolder,
  getFolderId,
  getSubFolderInfo,
  getVisibleFolders,
  isDirectlyIn,
  keepLoaded,
  setSubFolders,
  SubFolder,
  SubFolderInfos,
} from '-/utils/folderTree';
import { cleanTrailingDirSeparator } from '@tagspaces/tagspaces-common/paths';
import {
  Ref,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react';
import { useSelector } from 'react-redux';

interface Props {
  location: SubFolder;
  handleFileMoveDrop: (item, monitor) => void;
}

export interface DirectoryTreeViewRef {
  changeLocation: (location: SubFolder) => void;
  closeLocation: () => void;
}

const DirectoryTreeView = forwardRef(
  (props: Props, ref: Ref<DirectoryTreeViewRef>) => {
    const { location, handleFileMoveDrop } = props;
    const { openDirectory, currentDirectoryEntries, currentDirectoryPath } =
      useDirectoryContentContext();
    const { findLocation, changeLocation, currentLocationId } =
      useCurrentLocationContext();

    // data is a map from location.uuid → SubFolder[], with the hidden folders
    const [data, setData] = useState<Record<string, SubFolder[]> | undefined>(
      undefined,
    );
    const [subFolderInfos, setSubFolderInfos] = useState<SubFolderInfos>({});
    const [isExpanded, setExpanded] = useState(false);
    const showUnixHiddenEntries = useSelector(getShowUnixHiddenEntries);
    //const dispatch: AppDispatch = useDispatch();
    const visibleFolders = useMemo(
      () =>
        getVisibleFolders(
          data?.[location.locationID] ?? [],
          showUnixHiddenEntries,
          subFolderInfos,
        ),
      [data, location.locationID, showUnixHiddenEntries, subFolderInfos],
    );

    // When currentLocationId changes refresh `data`
    /*useEffect(() => {
      if (data && currentLocationId === location.locationID) {
        setData(undefined);
      }
    }, [currentLocationId]);*/

    // initially loadSubDirectories or whenever data was just cleared from previous useEffect
    useEffect(() => {
      if (
        data === undefined &&
        currentLocationId === location.locationID &&
        currentDirectoryEntries?.length > 0
      ) {
        if (
          currentDirectoryEntries[0].locationID === location.locationID &&
          cleanTrailingDirSeparator(currentDirectoryPath) ===
            cleanTrailingDirSeparator(location.path)
        ) {
          showFolders(
            processDirs(currentDirectoryEntries, location.locationID),
          );
        }
        //loadSubDirectories(location);
      } else if (!currentLocationId) {
        setData(undefined);
        if (isExpanded) {
          setExpanded(false);
        }
      }
    }, [data, currentLocationId, currentDirectoryEntries]);

    // the folders of an opened location are taken from the current directory,
    // where the hidden ones are missing if they are not shown
    useEffect(() => {
      if (showUnixHiddenEntries && data?.[location.locationID]) {
        getDirectoriesTree(location.path, location.locationID)
          .then((folders) => {
            setData((current) => {
              const loaded = current?.[location.locationID];
              return loaded
                ? { [location.locationID]: keepLoaded(folders, loaded) }
                : current;
            });
            return checkSubFolders(folders);
          })
          .catch((error) => {
            console.error('Loading the hidden folders of a location', error);
          });
      }
    }, [showUnixHiddenEntries]);

    // a folder without subfolders has no arrow to load them again, so look
    // for new ones when it is opened
    useEffect(() => {
      const folderId = getFolderId(currentDirectoryPath);
      const folder = findFolder(visibleFolders, folderId);
      if (
        currentLocationId === location.locationID &&
        folder?.children?.length === 0 &&
        getVisibleFolders(
          processDirs(currentDirectoryEntries, location.locationID),
          showUnixHiddenEntries,
        ).some((entry) => isDirectlyIn(entry.path, currentDirectoryPath))
      ) {
        setSubFolderInfos((infos) => ({ ...infos, [folderId]: 'visible' }));
      }
    }, [
      visibleFolders,
      currentLocationId,
      currentDirectoryPath,
      currentDirectoryEntries,
    ]);

    useImperativeHandle(ref, () => ({
      changeLocation(newLocation: SubFolder) {
        if (currentLocationId === undefined) {
          changeLocation(findLocation(newLocation.locationID), true);
        }
        if (isExpanded) {
          // Collapse (and clear) if already expanded
          setData({ [newLocation.uuid]: undefined });
          setExpanded(false);
        } else {
          getDirectoriesTree(newLocation.path, newLocation.locationID)
            .then(showFolders)
            .catch((error) => {
              console.error('Loading the folders of a location', error);
            });
        }
      },
      closeLocation() {
        setData(undefined);
        if (isExpanded) {
          setExpanded(false);
        }
      },
    }));

    const onRowClick = (subDir: SubFolder) => {
      const foundLoc = findLocation(subDir.locationID);
      if (foundLoc) {
        //changeLocation(foundLoc, true);
        openDirectory(subDir.path, undefined, foundLoc);
      }
    };

    function showFolders(folders: SubFolder[]) {
      setData({ [location.locationID]: folders });
      setExpanded(true);
      checkSubFolders(folders);
    }

    /**
     * Looks in the background which folders have subfolders, the other ones
     * get no arrow. What was known before is shown until then.
     */
    async function checkSubFolders(folders: SubFolder[]): Promise<void> {
      if (folders.length === 0) {
        return;
      }
      try {
        const infos = await findLocation(
          location.locationID,
        )?.getSubFolderInfos(folders.map((folder) => folder.path));
        if (infos) {
          setSubFolderInfos((current) => ({
            ...current,
            ...Object.fromEntries(
              folders.map((folder, i) => [getFolderId(folder.path), infos[i]]),
            ),
          }));
        }
      } catch (error) {
        // the arrows stay, as for S3
        console.error('Checking for subfolders failed', error);
      }
    }

    /** Changes nothing if the tree is closed in the meantime */
    function updateSubFolders(folderId: string, children: SubFolder[]) {
      setData((current) => {
        const folders = current?.[location.locationID];
        return folders
          ? {
              ...current,
              [location.locationID]: setSubFolders(folders, folderId, children),
            }
          : current;
      });
      setSubFolderInfos((infos) => ({
        ...infos,
        [folderId]: getSubFolderInfo(children),
      }));
    }

    async function loadSubFolders(folder: SubFolder): Promise<SubFolder[]> {
      const children = await getDirectoriesTree(folder.path, folder.locationID);
      updateSubFolders(getFolderId(folder.path), children);
      checkSubFolders(children);
      return getVisibleFolders(children, showUnixHiddenEntries);
    }

    async function getDirectoriesTree(
      path: string,
      locationID: string,
    ): Promise<SubFolder[]> {
      const loc = findLocation(locationID);
      const entries = await loc.listDirectoryPromise(
        await resolveRelativePath(path),
        [],
      );
      if (entries === undefined) {
        throw new Error('Listing ' + path + ' failed');
      }
      return processDirs(entries, loc.uuid);
    }

    /** The folders of a listing, with the hidden ones */
    function processDirs(
      entries: TS.FileSystemEntry[] | undefined,
      locationID: string,
    ): SubFolder[] {
      return (entries ?? [])
        .filter((entry) => !entry.isFile)
        .map((entry) => ({ ...entry, locationID, children: undefined }));
    }

    if (isExpanded && data !== undefined) {
      return (
        <FolderTree
          key={location.locationID}
          label={location.name}
          folders={visibleFolders}
          currentPath={currentDirectoryPath}
          loadSubFolders={loadSubFolders}
          onOpen={onRowClick}
          onFileMoveDrop={handleFileMoveDrop}
        />
      );
    }
    return null;
  },
);

export default DirectoryTreeView;
