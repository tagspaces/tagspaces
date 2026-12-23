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

import AppConfig from '-/AppConfig';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { usePlatformFacadeContext } from '-/hooks/usePlatformFacadeContext';
import { Pro } from '-/pro';
import { getSaveTagInLocation } from '-/reducers/settings';
import { mergeFsEntryMeta } from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import { CommonLocation } from '-/utils/CommonLocation';
import {
  addTagGroup,
  editTagGroup,
  mergeTagGroup,
  removeTagGroup,
} from '-/utils/locationTagGroups';
import { loadStoredMeta } from '-/utils/storedMeta';
import versionMeta from '-/version.json';
import {
  getMetaDirectoryPath,
  getMetaFileLocationForDir,
} from '@tagspaces/tagspaces-common/paths';
import React, { createContext, useMemo } from 'react';
import { useSelector } from 'react-redux';

type TagGroupsLocationContextData = {
  getTagGroups: (location: CommonLocation) => Promise<TS.TagGroup[]>;
  createLocationTagGroup: (
    location: CommonLocation,
    tagGroup: TS.TagGroup,
  ) => Promise<TS.FileSystemEntryMeta>;
  editLocationTagGroup: (
    location: CommonLocation,
    tagGroup: TS.TagGroup,
    replaceTags?,
  ) => Promise<TS.FileSystemEntryMeta>;
  removeLocationTagGroup: (
    location: CommonLocation,
    tagGroupUuid: string,
  ) => Promise<TS.FileSystemEntryMeta>;
  mergeLocationTagGroup: (
    location: CommonLocation,
    tagGroup: TS.TagGroup,
  ) => Promise<TS.FileSystemEntryMeta>;
  loadLocationDataPromise: (
    location: CommonLocation,
    metaFile?,
  ) => Promise<TS.FileSystemEntryMeta>;
  getTagsFromLocations: () => Promise<TagGroupsByLocation>;
};

export const TagGroupsLocationContext =
  createContext<TagGroupsLocationContextData>({
    getTagGroups: undefined,
    createLocationTagGroup: undefined,
    editLocationTagGroup: undefined,
    removeLocationTagGroup: undefined,
    mergeLocationTagGroup: undefined,
    loadLocationDataPromise: undefined,
    getTagsFromLocations: undefined,
  });

export type TagGroupsByLocation = Record<string, TS.TagGroup[]>;
export type TagGroupsLocationContextProviderProps = {
  children: React.ReactNode;
};

export const TagGroupsLocationContextProvider = ({
  children,
}: TagGroupsLocationContextProviderProps) => {
  const { createDirectoryPromise, saveTextFilePromise } =
    usePlatformFacadeContext();
  const { locations } = useCurrentLocationContext();
  const saveTagInLocation: boolean = useSelector(getSaveTagInLocation);

  async function getTagsFromLocations(): Promise<TagGroupsByLocation> {
    const result: TagGroupsByLocation = {};

    if (locations && locations.length > 0) {
      const allFetches = locations.map(async (location) => {
        const groups = await getTagGroups(location);
        if (groups && groups.length > 0) {
          result[location.uuid] = groups;
        }
      });

      await Promise.all(allFetches);
    }

    return result;
  }

  function getTagGroups(location: CommonLocation): Promise<TS.TagGroup[]> {
    return loadLocationDataPromise(location).then(
      (fsEntryMeta: TS.FileSystemEntryMeta) => {
        if (fsEntryMeta?.tagGroups) {
          // Stamp locationId and inherit workSpaceId from the parent location
          // so workspace-filter logic can match location-stored tag groups.
          // An explicit workSpaceId on the tag group wins over the location's.
          return fsEntryMeta.tagGroups.map((g) => ({
            ...g,
            locationId: location.uuid,
            workSpaceId: g.workSpaceId ?? location.workSpaceId,
          }));
        }
        return undefined;
      },
    );
  }

  async function loadLocationDataPromise(
    location: CommonLocation,
    metaFile = AppConfig.folderLocationsFile,
  ): Promise<TS.FileSystemEntryMeta> {
    if (saveTagInLocation) {
      const metaFilePath = getMetaFileLocationForDir(
        location.path,
        location.getDirSeparator(),
        metaFile,
      );
      return location.loadJSONFile(metaFilePath);
    }
    return Promise.resolve(undefined);
  }

  /**
   * Changes the tag groups stored in the location. Rejects if they cannot be
   * read or saved: saving after a failed read would replace all of them.
   * @param change returns undefined if there is nothing to save
   */
  async function changeLocationTagGroups(
    location: CommonLocation,
    change: (stored?: TS.TagGroup[]) => TS.TagGroup[] | undefined,
  ): Promise<TS.FileSystemEntryMeta> {
    if (!saveTagInLocation || !Pro || !location) {
      return undefined;
    }
    const stored = await loadStoredMeta(
      location,
      getMetaFileLocationForDir(
        location.path,
        location.getDirSeparator(),
        AppConfig.folderLocationsFile,
      ),
    );
    const tagGroups = change(stored?.tagGroups);
    if (!tagGroups) {
      return stored;
    }
    const updatedEntryMeta: TS.FileSystemEntryMeta = stored
      ? { ...stored, tagGroups }
      : mergeFsEntryMeta({ tagGroups });
    await saveLocationDataPromise(location, updatedEntryMeta);
    return updatedEntryMeta;
  }

  function createLocationTagGroup(
    location: CommonLocation,
    tagGroup: TS.TagGroup,
  ): Promise<TS.FileSystemEntryMeta> {
    return changeLocationTagGroups(location, (stored) =>
      addTagGroup(stored, tagGroup),
    );
  }

  function editLocationTagGroup(
    location: CommonLocation,
    tagGroup: TS.TagGroup,
    replaceTags = false,
  ): Promise<TS.FileSystemEntryMeta> {
    return changeLocationTagGroups(location, (stored) =>
      editTagGroup(stored, tagGroup, replaceTags),
    );
  }

  function removeLocationTagGroup(
    location: CommonLocation,
    tagGroupUuid: string,
  ): Promise<TS.FileSystemEntryMeta> {
    return changeLocationTagGroups(location, (stored) =>
      removeTagGroup(stored, tagGroupUuid),
    );
  }

  function mergeLocationTagGroup(
    location: CommonLocation,
    tagGroup: TS.TagGroup,
  ): Promise<TS.FileSystemEntryMeta> {
    return changeLocationTagGroups(location, (stored) =>
      mergeTagGroup(stored, tagGroup),
    );
  }

  async function saveLocationDataPromise(
    location: CommonLocation,
    metaData: any,
  ): Promise<any> {
    if (!saveTagInLocation || !location) {
      return Promise.resolve(undefined);
    }
    let metaFilePath;
    // if (!entryProperties.isFile) {
    // check and create meta folder if not exist
    // todo not need to check if folder exist first createDirectoryPromise() recursively will skip creation of existing folders https://nodejs.org/api/fs.html#fs_fs_mkdir_path_options_callback
    const metaDirectoryPath = getMetaDirectoryPath(
      location.path,
      location.getDirSeparator(),
    );
    const metaDirectoryProperties =
      await location.getPropertiesPromise(metaDirectoryPath);
    if (!metaDirectoryProperties) {
      await createDirectoryPromise(metaDirectoryPath, location.uuid, false);
    }

    metaFilePath = getMetaFileLocationForDir(
      location.path,
      location.getDirSeparator(),
      AppConfig.folderLocationsFile,
    );
    //}
    const content = JSON.stringify(
      {
        ...metaData,
        appName: versionMeta.name,
        appVersion: versionMeta.version,
        lastUpdated: new Date().toJSON(),
      },
      null,
      2,
    );
    return saveTextFilePromise(
      { path: metaFilePath, locationID: location.uuid },
      content,
      true,
    );
  }

  const context = useMemo(() => {
    return {
      getTagGroups,
      createLocationTagGroup,
      editLocationTagGroup,
      removeLocationTagGroup,
      mergeLocationTagGroup,
      loadLocationDataPromise,
      getTagsFromLocations,
    };
    // `locations` must be a dependency: getTagsFromLocations closes over it, and
    // on first launch locations populate (async Redux rehydration) AFTER this
    // provider first renders. Without it the closure stays bound to the empty
    // initial array, so location tag groups never load until something else
    // (e.g. a second window) rebuilds the context. Its identity changes when
    // CurrentLocationContext reassigns allLocations.current.
  }, [saveTagInLocation, locations]);

  return (
    <TagGroupsLocationContext.Provider value={context}>
      {children}
    </TagGroupsLocationContext.Provider>
  );
};
