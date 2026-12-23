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
import {
  AddIcon,
  AllLocationsIcon,
  ArrowDropDownIcon,
  CaseSensitiveMatchIcon,
  CloseIcon,
  ExactMatchIcon,
  FolderIcon,
  LocalLocationIcon,
  OrIcon,
  RemoveIcon,
  RemoveTagIcon,
  SimilarMatchIcon,
} from '-/components/CommonIcons';
import {
  ActionType,
  ExecActions,
  ScopeType,
  SearchActions,
  SearchOptionType,
  SearchQueryComposition,
  accuracy,
  accuracyLabelKeys,
  findAction,
  isAction,
  scope,
} from '-/components/SearchOptions';
import { getSearchOptions } from '-/components/SearchOptionsMenu';
import TsButton from '-/components/TsButton';
import TsIconButton from '-/components/TsIconButton';
import TsTextField from '-/components/TsTextField';
import { useBrowserHistoryContext } from '-/hooks/useBrowserHistoryContext';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useDirectoryContentContext } from '-/hooks/useDirectoryContentContext';
import { useEditedTagLibraryContext } from '-/hooks/useEditedTagLibraryContext';
import { useHistoryContext } from '-/hooks/useHistoryContext';
import { useLocationIndexContext } from '-/hooks/useLocationIndexContext';
import { useOpenedEntryContext } from '-/hooks/useOpenedEntryContext';
import { useSavedSearchesContext } from '-/hooks/useSavedSearchesContext';
import { useSearchQueryContext } from '-/hooks/useSearchQueryContext';
import { Pro } from '-/pro';
import {
  getMaxSearchResults,
  getShowUnixHiddenEntries,
  isDesktopMode,
} from '-/reducers/settings';
import { defaultTitle, haveSearchFilters } from '-/services/search';
import { dataTidFormat } from '-/services/test';
import { removePrefix } from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import useFirstRender from '-/utils/useFirstRender';
import AdvancedSearchIcon from '@mui/icons-material/TuneOutlined';
import { Autocomplete, Box } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { formatFileSize } from '@tagspaces/tagspaces-common/misc';
import { format, formatDistanceToNow } from 'date-fns';
import Fuse from 'fuse.js';
import React, {
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { actions as AppActions, AppDispatch } from '../reducers/app';

interface Props {
  style?: any;
  //open: boolean;
  setAnchorSearch: (el: HTMLButtonElement) => void;
}

function SearchAutocomplete(props: Props) {
  const { t } = useTranslation();
  const desktopMode = useSelector(isDesktopMode);
  const theme = useTheme();
  const { openLink } = useOpenedEntryContext();
  const { locations, currentLocationId, changeLocationByID, openLocationById } =
    useCurrentLocationContext();
  const {
    currentDirectoryPath,
    exitSearchMode,
    openCurrentDirectory,
    searchQuery,
    setSearchQuery,
    isSearchMode,
  } = useDirectoryContentContext();
  const { tempSearchQuery, setTempSearchQuery } = useSearchQueryContext();
  const { openHistoryItem } = useBrowserHistoryContext();
  const { tagGroups } = useEditedTagLibraryContext();
  const { isIndexing, searchAllLocations, searchLocationIndex, getIndex } =
    useLocationIndexContext();
  const { searches } = useSavedSearchesContext();
  const { fileOpenHistory, fileEditHistory, folderOpenHistory, searchHistory } =
    useHistoryContext();

  const bookmarksContext = Pro?.contextProviders?.BookmarksContext
    ? useContext<TS.BookmarksContextData>(Pro.contextProviders.BookmarksContext)
    : undefined;
  const dispatch: AppDispatch = useDispatch();
  const maxSearchResults = useSelector(getMaxSearchResults);
  const showUnixHiddenEntries = useSelector(getShowUnixHiddenEntries);

  const openLinkDispatch = (link, options) => openLink(link, options);

  const { setAnchorSearch } = props;
  const [openSavedSearches, setOpenSavedSearches] =
    useState<null | HTMLElement>(null);
  const searchOptions = useRef<Array<SearchOptionType>>(getSearchOptions());
  const currentOptions = useRef<string>(undefined);
  const fileTypes = useRef<Array<string>>(
    searchQuery.fileTypes
      ? searchQuery.fileTypes
      : AppConfig.SearchTypeGroups?.any,
  );
  const [ignored, forceUpdate] = useReducer((x: number) => x + 1, 0, undefined);
  const actionValues = useRef<Array<SearchOptionType>>([]);
  const [searchBoxing, setSearchBoxing] = useState<ScopeType>(
    searchQuery.searchBoxing || scope.location,
  );

  const searchType = useRef<'fuzzy' | 'semistrict' | 'strict'>(
    searchQuery.searchType ? searchQuery.searchType : 'fuzzy',
  );
  const lastModified = useRef<string>(
    searchQuery.lastModified ? searchQuery.lastModified : '',
  );
  const dateCreated = useRef<string>(
    searchQuery.dateCreated ? searchQuery.dateCreated : '',
  );
  const tagTimePeriod = useRef<string>('');
  const tagTimePeriodHelper = useRef<string>(' ');
  const tagTimePeriodFrom = useRef<number | null>(
    searchQuery.tagTimePeriodFrom ? searchQuery.tagTimePeriodFrom : null,
  );
  const tagTimePeriodTo = useRef<number | null>(
    searchQuery.tagTimePeriodTo ? searchQuery.tagTimePeriodTo : null,
  );
  const [tagPlaceLat, setTagPlaceLat] = useState<number | null>(null);
  const [tagPlaceLong, setTagPlaceLong] = useState<number | null>(null);
  // const [tagPlaceRadius, setTagPlaceRadius] = useState<number>(0);
  const forceIndexing = useRef<boolean>(
    searchQuery.forceIndexing ? searchQuery.forceIndexing : false,
  );
  const fileSize = useRef<string>(
    searchQuery.fileSize ? searchQuery.fileSize : '',
  );

  // const mainSearchField = useRef<HTMLInputElement>(null);
  const isOpen = useRef<boolean>(true);
  const workSpacesContext = Pro?.contextProviders?.WorkSpacesContext
    ? useContext<TS.WorkSpacesContextData>(
        Pro.contextProviders.WorkSpacesContext,
      )
    : undefined;

  const currentWorkSpace =
    workSpacesContext && workSpacesContext.getCurrentWorkSpace
      ? workSpacesContext?.getCurrentWorkSpace()
      : undefined;

  const firstRender = useFirstRender();
  /** true once a search was executed in this search session */
  const hasSearched = useRef<boolean>(false);
  /**
   * true once a type / size / date filter was picked from the dropdown: like
   * a search, that asks for narrowed results, so the auto-run applies it
   * instead of leaving the plain folder listing on screen
   */
  const filterChosen = useRef<boolean>(false);
  /**
   * true while the options of a chip, opened by a click on it, are shown: the
   * delayed auto-run of an earlier change must not close them
   */
  const chipMenuOpened = useRef<boolean>(false);
  const autoRunTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** refreshed every render, so the delayed call sees the latest state */
  const autoRun = useRef<() => void>(() => {});

  useEffect(() => {
    if (!firstRender || searchQuery?.executeSearch) {
      processSearchQuery();
    }
  }, [searchQuery]);

  /**
   * todo move in useDirectoryContentContext or create SearchContextProvider
   */
  function processSearchQuery() {
    if (Object.keys(searchQuery).length > 0) {
      let emptySearch = true;
      const actions: SearchOptionType[] = [];

      // searchQuery is the source of truth for the filters: sync every ref
      // (falling back to the defaults), so a filter cleared elsewhere (e.g.
      // in the advanced search panel) does not linger in the next search.
      fileTypes.current =
        searchQuery.fileTypes || AppConfig.SearchTypeGroups?.any;
      searchType.current = searchQuery.searchType || 'fuzzy';
      lastModified.current = searchQuery.lastModified || '';
      dateCreated.current = searchQuery.dateCreated || '';
      fileSize.current = searchQuery.fileSize || '';
      tagTimePeriodFrom.current = searchQuery.tagTimePeriodFrom || null;
      tagTimePeriodTo.current = searchQuery.tagTimePeriodTo || null;
      // forceIndexing is a one-shot of the executed query, never sticky
      forceIndexing.current = false;
      const sBoxing: ScopeType = !currentLocationId
        ? scope.global
        : searchQuery.searchBoxing || scope.location;
      setSearchBoxing(sBoxing);

      if (searchQuery.tagsAND && searchQuery.tagsAND.length > 0) {
        searchQuery.tagsAND.forEach((tag) => {
          actions.push({
            action: SearchQueryComposition.TAG_AND.shortName,
            label: SearchQueryComposition.TAG_AND.shortName + tag.title,
            color: tag.color,
            textcolor: tag.textcolor,
          });
        });
        emptySearch = false;
      }
      if (searchQuery.tagsOR && searchQuery.tagsOR.length > 0) {
        searchQuery.tagsOR.forEach((tag) => {
          actions.push({
            action: SearchQueryComposition.TAG_OR.shortName,
            label: SearchQueryComposition.TAG_OR.shortName + tag.title,
            color: tag.color,
            textcolor: tag.textcolor,
          });
        });
        emptySearch = false;
      }
      if (searchQuery.tagsNOT && searchQuery.tagsNOT.length > 0) {
        searchQuery.tagsNOT.forEach((tag) => {
          actions.push({
            action: SearchQueryComposition.TAG_NOT.shortName,
            label: SearchQueryComposition.TAG_NOT.shortName + tag.title,
            color: tag.color,
            textcolor: tag.textcolor,
          });
        });
        emptySearch = false;
      }

      let txtQuery = '';
      if (searchQuery.textQuery) {
        txtQuery = searchQuery.textQuery;
        emptySearch = false;
      } else if (tempSearchQuery && tempSearchQuery.textQuery) {
        txtQuery = tempSearchQuery.textQuery;
        emptySearch = false;
      }

      if (searchQuery.searchBoxing) {
        emptySearch = false;
        actions.push({
          action: SearchQueryComposition.SCOPE.fullName,
          label:
            SearchQueryComposition.SCOPE.fullName + ' ' + t('core:' + sBoxing),
        });
      }
      if (
        searchQuery.fileTypes &&
        JSON.stringify(searchQuery.fileTypes) !==
          JSON.stringify(AppConfig.SearchTypeGroups?.any)
      ) {
        emptySearch = false;
        let keyFileType;
        Object.entries(AppConfig.SearchTypeGroups).forEach(([key, value]) => {
          if (JSON.stringify(value) === JSON.stringify(searchQuery.fileTypes)) {
            keyFileType = key;
          }
        });
        actions.push({
          action: SearchQueryComposition.TYPE.fullName,
          label:
            SearchQueryComposition.TYPE.fullName +
            ' ' +
            (keyFileType ? t('core:' + keyFileType) : searchQuery.fileTypes),
        });
      }
      if (searchQuery.searchType) {
        emptySearch = false;
        actions.push({
          action: SearchQueryComposition.ACCURACY.fullName,
          label:
            SearchQueryComposition.ACCURACY.fullName +
            ' ' +
            t(accuracyLabelKeys[searchQuery.searchType]),
        });
      }
      if (searchQuery.lastModified) {
        emptySearch = false;
        actions.push({
          action: SearchQueryComposition.LAST_MODIFIED.fullName,
          label:
            SearchQueryComposition.LAST_MODIFIED.fullName +
            ' ' +
            t('core:' + searchQuery.lastModified),
        });
      }
      if (searchQuery.dateCreated) {
        emptySearch = false;
        actions.push({
          action: SearchQueryComposition.DATE_CREATED.fullName,
          label:
            SearchQueryComposition.DATE_CREATED.fullName +
            ' ' +
            t('core:' + searchQuery.dateCreated),
        });
      }
      if (searchQuery.tagTimePeriodFrom || searchQuery.tagTimePeriodTo) {
        emptySearch = false;
      }
      if (searchQuery.fileSize) {
        emptySearch = false;
        actions.push({
          action: SearchQueryComposition.SIZE.fullName,
          label:
            SearchQueryComposition.SIZE.fullName +
            ' ' +
            t('core:' + searchQuery.fileSize),
        });
      }
      if (!emptySearch) {
        if (actions.length > 0) {
          actionValues.current = execActions(
            actions, // todo set tag in actions
            actionValues.current,
            false,
          );
          isOpen.current = isOpen.current && chipMenuOpened.current;
          forceUpdate();
        }
        if (searchQuery.executeSearch) {
          hasSearched.current = true;
          const sQuery = {
            ...searchQuery,
            textQuery: txtQuery,
          };
          // use the scope of this query, the searchBoxing state is only
          // updated on the next render
          if (sBoxing === scope.global) {
            searchAllLocations(sQuery, currentWorkSpace);
          } else {
            searchLocationIndex(sQuery);
          }
        } else {
          // a filter changed after results are shown: refresh them
          scheduleAutoRun();
        }
      }
    }
  }

  /**
   * Re-run an already executed search shortly after its filters change (or
   * run it, when a type / size / date filter was picked).
   * Limited to cheap searches: the in-memory index of the current location.
   * Global searches, missing indexes and running indexing keep requiring
   * an explicit Search.
   */
  function scheduleAutoRun() {
    clearTimeout(autoRunTimer.current);
    autoRunTimer.current = setTimeout(() => autoRun.current(), 300);
  }

  autoRun.current = () => {
    const index = getIndex();
    const hasIndex = index && index.length > 0;
    if (
      searchBoxing === scope.global ||
      isIndexing !== undefined ||
      // the next filter is being typed ("-" waits for its tag name): a run
      // would rebuild the chips without it and turn the name into plain text.
      // Completing or removing that chip schedules a new run.
      haveEmptyAction() ||
      // a re-run needs the in-memory index; the first run after picking a
      // filter loads it like any search does
      !(hasSearched.current ? hasIndex : filterChosen.current)
    ) {
      return;
    }
    if (haveSearchFilters(buildSearchQuery())) {
      // The new query overwrites chips and typed text in effects. Apply it in
      // one go, so no key press gets in between and is lost.
      flushSync(executeSearch);
    }
  };

  useEffect(() => () => clearTimeout(autoRunTimer.current), []);

  const clickSearchButton = () => {
    executeSearch();
  };

  const closeDropdown = () => {
    isOpen.current = false;
    chipMenuOpened.current = false;
    forceUpdate();
  };

  /**
   * Runs before MUI's own Autocomplete key handling (MUI calls the root
   * onKeyDown first and honours `defaultMuiPrevented`).
   */
  const onKeyDownHandler = (event) => {
    if (event.key === 'Enter' || event.keyCode === 13) {
      // A keyboard/mouse-highlighted option is pending selection when the
      // input carries a non-empty aria-activedescendant.
      const hasHighlightedOption =
        isOpen.current &&
        !!event.target?.getAttribute?.('aria-activedescendant');
      const inFilterMode = actionValues.current.some((action) =>
        isAction(action.action, SearchActions.FILTER),
      );
      if (hasHighlightedOption || haveEmptyAction() || inFilterMode) {
        // Let MUI commit the option / the value of a pending action
        // (e.g. "+" followed by a free tag name, "f:" filter text).
        if (!isOpen.current) {
          executeSearch();
        } else {
          closeDropdown();
        }
        return;
      }
      // Plain text and/or completed chips: search on the first Enter.
      event.preventDefault();
      event.defaultMuiPrevented = true;
      closeDropdown();
      if (haveSearchFilters(buildSearchQuery())) {
        executeSearch();
      }
    } else if (event.key === 'Escape' || event.keyCode === 27) {
      // First Esc closes the suggestions, the second one clears the search.
      event.preventDefault();
      event.stopPropagation();
      event.defaultMuiPrevented = true;
      if (isOpen.current) {
        closeDropdown();
      } else {
        clearSearch();
      }
    } else if (event.key === 'ArrowDown' || event.keyCode === 40) {
      if (!isOpen.current) {
        isOpen.current = true;
        forceUpdate();
      }
    } else if (event.key === 'Backspace' || event.keyCode === 8) {
      // Read the input itself: textQuery is undefined after a search
      // without text (only tags/filters), and the context value can lag
      // behind the last keystroke.
      const inputText = (event.target as HTMLInputElement)?.value ?? '';
      if (inputText.length === 0 && actionValues.current.length > 0) {
        // MUI would remove its last value itself and call onChange with
        // 'removeOption', which is not handled — keep it out of the way.
        event.preventDefault();
        event.defaultMuiPrevented = true;
        // remove the chip shown last, not the last one added
        const chips = chipsInDisplayOrder();
        const lastChip = chips[chips.length - 1];
        actionValues.current = actionValues.current.filter(
          (v) => v !== lastChip,
        );
        resetActions(actionValues.current);
        isOpen.current = true;
        forceUpdate();
        syncQueryFromChips();
      }
    } else {
      isOpen.current = true;
    }
  };

  /**
   * Chips in the order they are shown:
   *   1. scope and accuracy first (search-wide modifiers)
   *   2. other filters next (type, size, dates)
   *   3. tag chips (+/-/|) last
   * Only visual — actionValues.current itself isn't reordered.
   */
  function chipsInDisplayOrder(): Array<SearchOptionType> {
    return actionValues.current
      .map((v, i) => {
        let priority = 1; // other filters
        if (
          v.action === SearchQueryComposition.SCOPE.fullName ||
          v.action === SearchQueryComposition.ACCURACY.fullName
        ) {
          priority = 0;
        } else if (
          v.action === SearchQueryComposition.TAG_AND.shortName ||
          v.action === SearchQueryComposition.TAG_OR.shortName ||
          v.action === SearchQueryComposition.TAG_NOT.shortName
        ) {
          priority = 2;
        }
        return { v, i, priority };
      })
      .sort((a, b) =>
        a.priority !== b.priority ? a.priority - b.priority : a.i - b.i,
      )
      .map(({ v }) => v);
  }

  function resetValues(exceptions: Array<SearchOptionType>, keepText = false) {
    if (!keepText) {
      setTempSearchQuery({ textQuery: '' }, true);
    }
    if (
      !exceptions.some((action) =>
        isAction(action.action, SearchQueryComposition.SCOPE),
      )
    ) {
      setSearchBoxing(scope.location);
    }
    if (
      !exceptions.some((action) =>
        isAction(action.action, SearchQueryComposition.ACCURACY),
      )
    ) {
      searchType.current = 'fuzzy';
    }
    if (
      !exceptions.some((action) =>
        isAction(action.action, SearchQueryComposition.TYPE),
      )
    ) {
      fileTypes.current = AppConfig.SearchTypeGroups.any;
    }
    if (
      !exceptions.some((action) =>
        isAction(action.action, SearchQueryComposition.LAST_MODIFIED),
      )
    ) {
      lastModified.current = '';
    }
    if (
      !exceptions.some((action) =>
        isAction(action.action, SearchQueryComposition.DATE_CREATED),
      )
    ) {
      dateCreated.current = '';
    }
    tagTimePeriod.current = '';
    tagTimePeriodHelper.current = ' ';
    tagTimePeriodFrom.current = null;
    tagTimePeriodTo.current = null;
    setTagPlaceLat(null);
    setTagPlaceLong(null);
    forceIndexing.current = false;
    if (
      !exceptions.some((action) =>
        isAction(action.action, SearchQueryComposition.SIZE),
      )
    ) {
      fileSize.current = '';
    }
  }
  const clearSearch = () => {
    openCurrentDirectory().then(() => {
      resetValues([]);
      setSearchQuery({});
      exitSearchMode();
    });
  };

  function removeActionsFromQuery(
    query: string,
    actions: Array<SearchOptionType>,
  ) {
    if (actions && actions.length > 0) {
      const queryArr = query
        .split(' ')
        .filter((q) => actions.some((action) => q !== action.label));
      return queryArr.join(' ');
    }
    return query;
  }

  const handleOpenSavedSearches = (
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    setOpenSavedSearches(event.currentTarget);
  };

  function getTags(
    actions: Array<SearchOptionType>,
    action: ActionType,
  ): TS.Tag[] {
    if (actions.length > 0) {
      const actionsArr = actions.filter((a) => isAction(a.action, action));
      if (actionsArr.length > 0) {
        return (
          actionsArr
            .map((a) => ({
              title:
                a.label.indexOf(action.shortName) === 0
                  ? a.label.substring(action.shortName.length)
                  : action.fullName && a.label.indexOf(action.fullName) === 0
                    ? a.label.substring(action.fullName.length)
                    : a.label,
            }))
            // a bare "+"/"-"/"|" chip still waits for its tag name
            .filter((tag) => tag.title)
        );
      }
    }
    return [];
  }

  function buildSearchQuery(): TS.SearchQuery {
    const tagsAND = getTags(
      actionValues.current,
      SearchQueryComposition.TAG_AND,
    );
    const tagsOR = getTags(actionValues.current, SearchQueryComposition.TAG_OR);
    const tagsNOT = getTags(
      actionValues.current,
      SearchQueryComposition.TAG_NOT,
    );
    return {
      textQuery: tempSearchQuery.textQuery,
      tagsAND,
      tagsOR,
      tagsNOT,
      searchBoxing,
      searchType: searchType.current,
      fileTypes: fileTypes.current,
      lastModified: lastModified.current,
      dateCreated: dateCreated.current,
      fileSize: fileSize.current,
      tagTimePeriodFrom: tagTimePeriodFrom.current,
      tagTimePeriodTo: tagTimePeriodTo.current,
      tagPlaceLat,
      tagPlaceLong,
      // tagPlaceRadius,
      maxSearchResults: maxSearchResults,
      currentDirectory: currentDirectoryPath,
      forceIndexing: forceIndexing.current,
      showUnixHiddenEntries: showUnixHiddenEntries,
      executeSearch: true,
    };
  }

  const executeSearch = () => {
    if (
      actionValues.current.some((action) =>
        isAction(action.action, SearchActions.FILTER),
      )
    ) {
      // don't execute search on search filter
      return;
    }
    if (
      tempSearchQuery.textQuery &&
      (tempSearchQuery.textQuery.startsWith('ts:?ts') ||
        tempSearchQuery.textQuery.startsWith(AppConfig.tsProtocol + '?ts'))
    ) {
      openLinkDispatch(tempSearchQuery.textQuery, { fullWidth: false });
      clearSearch();
      return;
    }
    const sQuery = buildSearchQuery();
    if (!haveSearchFilters(sQuery)) {
      clearSearch();
    } else {
      console.log('Search object: ' + JSON.stringify(sQuery));
      setSearchQuery(sQuery);
    }
  };

  function getHistoryOptions(
    items: TS.HistoryItem[],
    group: string,
  ): SearchOptionType[] {
    if (!items) {
      return [];
    }
    return items.map((item: TS.HistoryItem) => ({
      id: item.lid,
      descr: formatDistanceToNow(item.creationTimeStamp, {
        includeSeconds: true,
        addSuffix: true,
        // locale: https://date-fns.org/v2.29.3/docs/formatDistanceToNow#usage
      }),
      action: ExecActions.OPEN_HISTORY,
      fullName: item.url,
      label: item.path,
      group: group,
      ...(item.searchQuery && { searchQuery: item.searchQuery }),
    }));
  }

  function changeOptions(action: string, filter = true) {
    let optionsChanged = false;
    if (isAction(action, SearchActions.LOCATION)) {
      if (currentOptions.current !== action) {
        currentOptions.current = action;
        const seen = new Set<string>();
        const uniqueLocations = locations.filter((location) => {
          if (seen.has(location.uuid)) {
            return false;
          }
          seen.add(location.uuid);
          return true;
        });
        searchOptions.current = uniqueLocations.map((location) => {
          return {
            id: location.uuid,
            descr: location.path,
            action: ExecActions.OPEN_LOCATION,
            label: location.name,
            filter,
          };
        });
        optionsChanged = true;
      }
    } else if (isAction(action, SearchActions.HISTORY)) {
      if (currentOptions.current !== action) {
        currentOptions.current = action;

        searchOptions.current = [
          ...getHistoryOptions(fileOpenHistory, t('core:fileOpenHistory')),
          ...getHistoryOptions(folderOpenHistory, t('core:folderOpenHistory')),
          ...getHistoryOptions(fileEditHistory, t('core:fileEditHistory')),
        ];
      }
    } else if (isAction(action, SearchActions.BOOK)) {
      if (currentOptions.current !== action) {
        currentOptions.current = action;
        const bookmarks: Array<TS.BookmarkItem> =
          Pro && bookmarksContext && bookmarksContext.bookmarks; //getBookmarks();

        function getOptions(
          items: TS.BookmarkItem[],
          group: string,
        ): SearchOptionType[] {
          if (!items) {
            return [];
          }
          return items.map((item: TS.BookmarkItem) => ({
            id: item.creationTimeStamp.toString(),
            descr:
              '(' + format(item.creationTimeStamp, 'yyyy-MM-dd HH:mm') + ')',
            action: ExecActions.OPEN_BOOKMARK,
            fullName: item.url,
            label: item.path,
            group: group,
            filter,
          }));
        }

        searchOptions.current = getOptions(
          bookmarks,
          t('core:searchBookmarks'),
        );
      }
    } else if (isAction(action, SearchActions.SEARCH_HISTORY)) {
      searchOptions.current = getHistoryOptions(
        searchHistory,
        t('core:searchHistory'),
      );
    } else if (isAction(action, SearchActions.SEARCH)) {
      if (currentOptions.current !== action) {
        currentOptions.current = action;

        function getOptions(
          items: TS.SearchQuery[],
          group: string,
        ): SearchOptionType[] {
          if (!items) {
            return [];
          }
          return items.map((item: TS.SearchQuery) => ({
            id: item.uuid,
            action: ExecActions.OPEN_SAVED_SEARCHES,
            label: item.title,
            fullName: JSON.stringify(item),
            group: group,
            filter,
          }));
        }

        searchOptions.current = getOptions(
          searches,
          t('core:savedSearchesTitle'),
        );
      }
    } else if (
      isAction(action, SearchQueryComposition.TAG_AND) ||
      isAction(action, SearchQueryComposition.TAG_OR) ||
      isAction(action, SearchQueryComposition.TAG_NOT)
    ) {
      currentOptions.current = action;
      const searchAction = toExecAction(action);
      const options = [];
      for (let j = 0; j < tagGroups.length; j++) {
        tagGroups[j].children.forEach((tag: TS.Tag) => {
          options.push({
            id: tag.id,
            action: searchAction,
            label: tag.title,
            color: tag.color,
            textcolor: tag.textcolor,
            group: tagGroups[j].title,
            filter,
          });
        });
      }
      searchOptions.current = options;
      optionsChanged = true;
    } else if (isAction(action, SearchQueryComposition.TYPE)) {
      if (currentOptions.current !== SearchQueryComposition.TYPE.shortName) {
        currentOptions.current = action;
        const options = [];
        Object.entries(AppConfig.SearchTypeGroups).forEach(([key, value]) => {
          const typedValue = value as string[];
          options.push({
            id: key,
            action: ExecActions.TYPE_SEARCH,
            label: t('core:' + key),
            descr: typedValue.join(', '),
            filter,
          });
        });
        searchOptions.current = options;
        optionsChanged = true;
      }
    } else if (isAction(action, SearchQueryComposition.SIZE)) {
      if (currentOptions.current !== SearchQueryComposition.SIZE.shortName) {
        currentOptions.current = action;
        const options = [];

        Object.entries(AppConfig.SearchSizes).forEach((size: any) => {
          let descr = '';
          if (size[1].key === AppConfig.SearchSizes.empty.key) {
            descr = formatFileSize(size[1].thresholdBytes);
          } else if (size[1].key === AppConfig.SearchSizes.tiny.key) {
            descr =
              formatFileSize(AppConfig.SearchSizes.empty.thresholdBytes) +
              ' < ' +
              formatFileSize(AppConfig.SearchSizes.tiny.thresholdBytes);
          } else if (size[1].key === AppConfig.SearchSizes.verySmall.key) {
            descr =
              formatFileSize(AppConfig.SearchSizes.tiny.thresholdBytes) +
              ' < ' +
              formatFileSize(AppConfig.SearchSizes.verySmall.thresholdBytes);
          } else if (size[1].key === AppConfig.SearchSizes.small.key) {
            descr =
              formatFileSize(AppConfig.SearchSizes.verySmall.thresholdBytes) +
              ' < ' +
              formatFileSize(AppConfig.SearchSizes.small.thresholdBytes);
          } else if (size[1].key === AppConfig.SearchSizes.medium.key) {
            descr =
              formatFileSize(AppConfig.SearchSizes.small.thresholdBytes) +
              ' < ' +
              formatFileSize(AppConfig.SearchSizes.medium.thresholdBytes);
          } else if (size[1].key === AppConfig.SearchSizes.large.key) {
            descr =
              formatFileSize(AppConfig.SearchSizes.medium.thresholdBytes) +
              ' < ' +
              formatFileSize(AppConfig.SearchSizes.large.thresholdBytes);
          } else if (size[1].key === AppConfig.SearchSizes.huge.key) {
            descr =
              ' > ' +
              formatFileSize(AppConfig.SearchSizes.large.thresholdBytes);
          }
          options.push({
            id: size[1].key,
            action: ExecActions.SIZE_SEARCH,
            label: t('core:' + size[1].key),
            descr: '(' + descr + ')',
            filter,
          });
        });
        searchOptions.current = options;
        optionsChanged = true;
      }
    } else if (isAction(action, SearchQueryComposition.LAST_MODIFIED)) {
      if (
        currentOptions.current !==
        SearchQueryComposition.LAST_MODIFIED.shortName
      ) {
        currentOptions.current = action;
        const options = [];

        Object.entries(AppConfig.SearchTimePeriods).forEach((period: any) => {
          options.push({
            id: period[1].key,
            action: ExecActions.LAST_MODIFIED_SEARCH,
            label: t('core:' + period[1].key),
            filter,
          });
        });
        searchOptions.current = options;
        optionsChanged = true;
      }
    } else if (isAction(action, SearchQueryComposition.DATE_CREATED)) {
      if (
        currentOptions.current !== SearchQueryComposition.DATE_CREATED.shortName
      ) {
        currentOptions.current = action;
        const options = [];

        Object.entries(AppConfig.SearchTimePeriods).forEach((period: any) => {
          options.push({
            id: period[1].key,
            action: ExecActions.DATE_CREATED_SEARCH,
            label: t('core:' + period[1].key),
            filter,
          });
        });
        searchOptions.current = options;
        optionsChanged = true;
      }
    } else if (isAction(action, SearchQueryComposition.SCOPE)) {
      if (currentOptions.current !== SearchQueryComposition.SCOPE.shortName) {
        currentOptions.current = action;
        const options = [];

        Object.entries(scope).forEach(([key, value]) => {
          options.push({
            id: key,
            action: ExecActions.SCOPE_SEARCH,
            label: t('core:' + key),
            filter,
          });
        });
        searchOptions.current = options;
        optionsChanged = true;
      }
    } else if (isAction(action, SearchQueryComposition.ACCURACY)) {
      if (
        currentOptions.current !== SearchQueryComposition.ACCURACY.shortName
      ) {
        currentOptions.current = action;
        const options = [];

        Object.entries(accuracy).forEach(([key, value]) => {
          options.push({
            id: key,
            action: ExecActions.ACCURACY_SEARCH,
            label: t(accuracyLabelKeys[key]),
            filter,
          });
        });
        searchOptions.current = options;
        optionsChanged = true;
      }
    } else {
      currentOptions.current = action;
      const execActionsArr = Object.values(ExecActions);
      if (execActionsArr.includes(action)) {
        searchOptions.current = getSearchOptions().filter(
          (option) => option.group === 'query',
        );
        optionsChanged = true;
      } else {
        searchOptions.current = getSearchOptions();
      }
    }

    if (optionsChanged) {
      isOpen.current = true;
      forceUpdate();
    }
  }

  function execActions(
    options: Array<any>,
    previousActions = [],
    hasOptionsChanged = false,
    unique = false,
  ) {
    const actions: Array<SearchOptionType> = [];

    function setActionLabel(key: ActionType, option: SearchOptionType): string {
      if (actions.length > 0) {
        const action = actions.find((a) => a.action === key.fullName); //[actions.length - 1];
        if (isAction(action.action, key)) {
          action.label = action.action + option.label;
          action.fullName = action.action + option.label;
          return option.id;
        }
      }
      return undefined;
    }

    for (let i = 0; i < options.length; i++) {
      let option: SearchOptionType;
      if (typeof options[i] === 'object') {
        option = { ...options[i] };
      } else {
        // Strings are either the display value of an existing chip (MUI hands
        // chips back as strings, e.g. "locations" for an "l:" chip) or typed
        // input. Reuse existing chips as-is instead of re-parsing their
        // display value, which may be a bare word that findAction ignores.
        const existing = previousActions.find(
          (a) => a.label === options[i] || a.fullName === options[i],
        );
        if (existing) {
          option = { ...existing };
        } else {
          const action = findAction(options[i]);
          option = {
            label: options[i],
            fullName: action,
            action: action,
          };
        }
      }
      const prevAction = previousActions.find(
        (obj) =>
          obj.action === option.action &&
          (unique ||
            obj.label === option.label ||
            (obj.fullName && obj.fullName === option.fullName)),
      );
      if (!prevAction) {
        if (isAction(option.action, SearchActions.LOCATION)) {
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
          actions.push(option);
        } else if (option.action === ExecActions.OPEN_LOCATION) {
          exitSearchMode();
          // isOpen.current = false;
          searchOptions.current = getSearchOptions();
          currentOptions.current = undefined;
          openLocationById(option.id);
          return [];
        } else if (isAction(option.action, SearchActions.FILTER)) {
          actions.push(option);
          isOpen.current = false;
        } else if (isAction(option.action, SearchActions.HISTORY)) {
          if (hasOptionsChanged) {
            changeOptions(option.action);
            isOpen.current = true;
          }
          actions.push(option);
        } else if (isAction(option.action, SearchActions.BOOK)) {
          if (hasOptionsChanged) {
            changeOptions(option.action);
            isOpen.current = true;
          }
          actions.push(option);
        } else if (isAction(option.action, SearchActions.SEARCH)) {
          if (hasOptionsChanged) {
            changeOptions(option.action);
            isOpen.current = true;
          }
          actions.push(option);
        } else if (isAction(option.action, SearchActions.SEARCH_HISTORY)) {
          if (hasOptionsChanged) {
            changeOptions(option.action);
            isOpen.current = true;
          }
          actions.push(option);
        } else if (option.action === ExecActions.OPEN_HISTORY) {
          if (option.searchQuery) {
            if (option.id) {
              changeLocationByID(option.id);
              setSearchQuery(option.searchQuery);
            } else {
            }
          } else {
            const item: TS.HistoryItem = {
              path: option.label,
              url: option.fullName,
              lid: option.id,
              creationTimeStamp: 0,
            };
            openHistoryItem(item);
          }
          searchOptions.current = getSearchOptions();
          currentOptions.current = undefined;
          isOpen.current = false;
          return [];
        } else if (option.action === ExecActions.OPEN_BOOKMARK) {
          if (Pro) {
            const item: TS.HistoryItem = {
              path: option.label,
              url: option.fullName,
              lid: undefined,
              creationTimeStamp: 0,
            };
            openHistoryItem(item);
          }
          searchOptions.current = getSearchOptions();
          currentOptions.current = undefined;
          isOpen.current = false;
          return [];
        } else if (option.action === ExecActions.OPEN_SAVED_SEARCHES) {
          setSearchQuery(JSON.parse(option.fullName));
          searchOptions.current = getSearchOptions();
          currentOptions.current = undefined;
          isOpen.current = false;
          return [];
        } else if (
          isAction(option.action, SearchQueryComposition.TAG_AND) ||
          isAction(option.action, SearchQueryComposition.TAG_OR) ||
          isAction(option.action, SearchQueryComposition.TAG_NOT)
        ) {
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
          actions.push(option);
        } else if (
          option.action === ExecActions.TAG_SEARCH_AND ||
          option.action === ExecActions.TAG_SEARCH_OR ||
          option.action === ExecActions.TAG_SEARCH_NOT
        ) {
          if (actions.length > 0) {
            const searchAction: string =
              option.action === ExecActions.TAG_SEARCH_AND
                ? SearchQueryComposition.TAG_AND.shortName
                : option.action === ExecActions.TAG_SEARCH_NOT
                  ? SearchQueryComposition.TAG_NOT.shortName
                  : SearchQueryComposition.TAG_OR.shortName;

            let prevAction;
            if (unique) {
              prevAction = actions.find((a) => a.action === searchAction);
            }
            if (!prevAction) {
              prevAction = actions[actions.length - 1];
            }
            prevAction.label = searchAction + option.label;
            prevAction.fullName = searchAction + option.label;
            prevAction.color = option.color;
            prevAction.textcolor = option.textcolor;
          }
          const tagsAND = getTags(
            actionValues.current,
            SearchQueryComposition.TAG_AND,
          );
          const tagsOR = getTags(
            actionValues.current,
            SearchQueryComposition.TAG_OR,
          );
          const tagsNOT = getTags(
            actionValues.current,
            SearchQueryComposition.TAG_NOT,
          );
          setSearchQuery({
            ...searchQuery,
            tagsAND,
            tagsOR,
            tagsNOT,
            textQuery: '',
            executeSearch: false,
          });
          setTempSearchQuery({ textQuery: '' });
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
        } else if (isAction(option.action, SearchQueryComposition.TYPE)) {
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
          actions.push(option);
        } else if (option.action === ExecActions.TYPE_SEARCH) {
          const id = setActionLabel(SearchQueryComposition.TYPE, option);
          if (id) {
            fileTypes.current = option.descr.split(', ');
            setSearchQuery({
              ...searchQuery,
              fileTypes: fileTypes.current,
              executeSearch: false,
            });
            filterChosen.current = true;
          }
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
          // executeSearch();
        } else if (isAction(option.action, SearchQueryComposition.SIZE)) {
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
          actions.push(option);
        } else if (option.action === ExecActions.SIZE_SEARCH) {
          const id = setActionLabel(SearchQueryComposition.SIZE, option);
          if (id) {
            fileSize.current = id;
            setSearchQuery({
              ...searchQuery,
              fileSize: id,
              executeSearch: false,
            });
            filterChosen.current = true;
          }
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
          // executeSearch();
        } else if (
          isAction(option.action, SearchQueryComposition.LAST_MODIFIED) ||
          isAction(option.action, SearchQueryComposition.DATE_CREATED)
        ) {
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
          actions.push(option);
        } else if (option.action === ExecActions.LAST_MODIFIED_SEARCH) {
          const id = setActionLabel(
            SearchQueryComposition.LAST_MODIFIED,
            option,
          );
          if (id) {
            lastModified.current = id;
            setSearchQuery({
              ...searchQuery,
              lastModified: id,
              executeSearch: false,
            });
            filterChosen.current = true;
          }
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
          // executeSearch();
        } else if (option.action === ExecActions.DATE_CREATED_SEARCH) {
          const id = setActionLabel(
            SearchQueryComposition.DATE_CREATED,
            option,
          );
          if (id) {
            dateCreated.current = id;
            setSearchQuery({
              ...searchQuery,
              dateCreated: id,
              executeSearch: false,
            });
            filterChosen.current = true;
          }
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
        } else if (isAction(option.action, SearchQueryComposition.SCOPE)) {
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
          actions.push(option);
        } else if (option.action === ExecActions.SCOPE_SEARCH) {
          const id = setActionLabel(SearchQueryComposition.SCOPE, option);
          if (id) {
            setSearchBoxing(scope[id]);
            setSearchQuery({
              ...searchQuery,
              searchBoxing: scope[id],
              executeSearch: false,
            });
          }
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
        } else if (isAction(option.action, SearchQueryComposition.ACCURACY)) {
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
          actions.push(option);
        } else if (option.action === ExecActions.ACCURACY_SEARCH) {
          const id = setActionLabel(SearchQueryComposition.ACCURACY, option);
          if (id) {
            searchType.current = accuracy[id];
            setSearchQuery({
              ...searchQuery,
              searchType: accuracy[id],
              executeSearch: false,
            });
          }
          if (hasOptionsChanged) {
            changeOptions(option.action);
          }
          // executeSearch();
        } else if (option.action === undefined) {
          // text query
          setTempSearchQuery({ textQuery: option.label });

          const pAction = actions[actions.length - 1];
          if (pAction && isAction(pAction.action, SearchActions.FILTER)) {
            const filterArr = options.filter(
              (o) => !(typeof o === 'object') && o.action === undefined,
            );
            if (filterArr.length > 0) {
              dispatch(AppActions.setSearchFilter(filterArr.join(' ')));
              isOpen.current = false;
              return actions;
            }
          }
        }
      } else if (!actions.includes(prevAction)) {
        // typing an existing command again (e.g. "l:" while the "locations"
        // chip is there) resolves to the same chip — don't add it twice
        actions.push(prevAction);
      }
    }
    // setTextQuery(actions);
    return actions;
  }

  /**
   * Look up a tag's color from the current tag library by title.
   * Returns undefined fields if the tag isn't in any group — the chip
   * will still render, just without the library's custom colors.
   */
  function lookupTagColor(title: string): {
    color?: string;
    textcolor?: string;
  } {
    for (const group of tagGroups) {
      const found = group.children?.find((t: any) => t.title === title);
      if (found) {
        return { color: found.color, textcolor: found.textcolor };
      }
    }
    return {};
  }

  /**
   * Parse a whitespace-separated query string into text + action chips.
   * Handles tokens like "+tag" (AND), "-tag" (NOT), "|tag" (OR).
   * Everything else falls into the free-text part.
   *
   * Example input:  "project notes +work +urgent -draft |client-a"
   *   textQuery:  "project notes"
   *   actions:    [
   *     {label:"+work",  action:"+"}, {label:"+urgent", action:"+"},
   *     {label:"-draft", action:"-"}, {label:"|client-a", action:"|"},
   *   ]
   */
  function parseComplexQuery(value: string): {
    textQuery: string;
    actions: SearchOptionType[];
  } {
    const tokens = value.trim().split(/\s+/).filter(Boolean);
    const textParts: string[] = [];
    const actions: SearchOptionType[] = [];
    for (const token of tokens) {
      const prefix = token[0];
      if (
        (prefix === '+' || prefix === '-' || prefix === '|') &&
        token.length > 1
      ) {
        const title = token.slice(1);
        const colors = lookupTagColor(title);
        actions.push({
          label: token,
          fullName: token,
          action: prefix,
          ...(colors.color && { color: colors.color }),
          ...(colors.textcolor && { textcolor: colors.textcolor }),
        });
      } else {
        textParts.push(token);
      }
    }
    return { textQuery: textParts.join(' '), actions };
  }

  function handleInputChange(event: any, value: string, reason: string) {
    if (reason === 'input') {
      // Fast path for pasted / fully-typed complex queries like
      //   "search-term +tag1 -tag2 |tag3"
      // Triggered only when the value has internal whitespace AND at least
      // one prefix token — single-prefix-while-typing ("+t") falls through
      // to the original character-by-character path so the dropdown can
      // still offer autocomplete suggestions.
      const trimmed = value.trim();
      const hasInternalWhitespace = /\s/.test(trimmed);
      const hasPrefixToken = /(?:^|\s)[+\-|]\S/.test(trimmed);
      if (hasInternalWhitespace && hasPrefixToken) {
        const { textQuery, actions: newActions } = parseComplexQuery(value);
        // Preserve any existing chips not present in the new parse
        const existing = actionValues.current;
        const combined = [...existing];
        for (const a of newActions) {
          if (
            !existing.some((e) => e.action === a.action && e.label === a.label)
          ) {
            combined.push(a);
          }
        }
        actionValues.current = combined;
        setTempSearchQuery({ textQuery });
        searchQuery.textQuery = textQuery;
        // Close the dropdown — a pasted/fully-typed complex query is a
        // complete intent. Leaving it open would make the next Enter press
        // just close the dropdown instead of executing the search.
        isOpen.current = false;
        forceUpdate();
        return;
      }

      const valueArr = value.split(' ');
      actionValues.current = execActions(
        [...actionValues.current, ...valueArr],
        actionValues.current,
        true,
      );
      const inputArr = valueArr.filter(
        (action) => !actionValues.current.some((v) => v.label === action),
      );
      const txtQuery = inputArr.join(' ');
      setTempSearchQuery({ textQuery: txtQuery });
      searchQuery.textQuery = txtQuery;
      forceUpdate();
    } else if (reason === 'clear') {
      clearSearch();
    } else if (reason === 'reset') {
    }
  }

  function toExecAction(action: string) {
    if (isAction(action, SearchQueryComposition.TAG_AND)) {
      return ExecActions.TAG_SEARCH_AND;
    }
    if (isAction(action, SearchQueryComposition.TAG_NOT)) {
      return ExecActions.TAG_SEARCH_NOT;
    }
    if (isAction(action, SearchQueryComposition.TAG_OR)) {
      return ExecActions.TAG_SEARCH_OR;
    }
    return action;
  }

  function handleChange(event: Object, selected: Array<any>, reason: string) {
    chipMenuOpened.current = false;
    if (reason === 'selectOption') {
      actionValues.current = execActions(selected, actionValues.current, true);
      forceUpdate();
    } else if (reason === 'createOption') {
      const actions = [];
      let prevOption;
      for (let i = 0; i < selected.length; i++) {
        const option = selected[i];
        if (option.action === undefined && prevOption) {
          let action = findAction(prevOption, true);
          if (action) {
            actions.push({
              label: option,
              action: toExecAction(action),
            });
          } else {
            actions.push(option);
          }
        } else {
          actions.push(option);
        }
        prevOption = option;
      }
      actionValues.current = execActions(actions, actionValues.current, true);
      forceUpdate();
    } else if (reason === 'remove-value') {
      actionValues.current = actionValues.current.filter(
        (v) => !(selected.includes(v.label) || selected.includes(v.fullName)),
      );
      resetActions(actionValues.current);
      forceUpdate();
      syncQueryFromChips();
    }
  }

  /**
   * After a chip was removed, write the remaining filters back to the
   * searchQuery. Otherwise the removed filter stays in searchQuery and
   * comes back with the next filter change. Also refreshes shown results.
   */
  function syncQueryFromChips() {
    const hasPendingCommand = actionValues.current.some((a) =>
      Object.values(SearchActions).some((sa) => isAction(a.action, sa)),
    );
    if (hasPendingCommand) {
      return;
    }
    const query = buildSearchQuery();
    const hasChip = (key: ActionType) =>
      actionValues.current.some((a) => isAction(a.action, key));
    setSearchQuery({
      ...query,
      // Scope and accuracy only stay explicit while their chip is there.
      // Otherwise the query re-creates a chip the user just removed with
      // Backspace (after a search they are written out explicitly), and the
      // last chips could never be cleared. Missing means the default.
      searchBoxing: hasChip(SearchQueryComposition.SCOPE)
        ? query.searchBoxing
        : undefined,
      searchType: hasChip(SearchQueryComposition.ACCURACY)
        ? query.searchType
        : undefined,
      executeSearch: false,
    });
  }

  function resetActions(actions: Array<SearchOptionType>) {
    resetValues(actions, true);
    if (actions.length === 0) {
      searchOptions.current = getSearchOptions();
      currentOptions.current = undefined;
    } else {
      actionValues.current = execActions(actions, [], false);
      searchOptions.current = getSearchOptions().filter(
        (option) => option.group === 'query',
      );
      currentOptions.current = undefined;
    }
  }

  if (!isSearchMode) {
    return null;
  }

  const endAdornment = (
    <TsIconButton
      key="advancedButton"
      tooltip={t('core:advancedSearch')}
      id="advancedButton"
      data-tid="advancedSearch"
      size={desktopMode ? 'small' : 'medium'}
      edge="end"
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        setAnchorSearch(event.currentTarget);
      }}
    >
      <AdvancedSearchIcon fontSize={desktopMode ? 'small' : 'medium'} />
    </TsIconButton>
  );

  /**
   * Scope and accuracy always have a value, so their chips have no remove
   * button: they are changed through the chip's dropdown (Backspace and
   * "clear search" still reset them to the default).
   */
  /** l:, h:, b:, q:, s: — they open a list of entries, not a filter */
  function isCommandChip(action: SearchOptionType): boolean {
    return (
      !!action &&
      Object.values(SearchActions).some((sa) => isAction(action.action, sa))
    );
  }

  function isRemovableChip(action: SearchOptionType): boolean {
    return (
      !isAction(action.action, SearchQueryComposition.SCOPE) &&
      !isAction(action.action, SearchQueryComposition.ACCURACY)
    );
  }

  /** Icon instead of the long accuracy label in the chip; the label is the tooltip */
  function getAccuracyIcon(type: string = searchType.current) {
    if (type === accuracy.strict) {
      return <CaseSensitiveMatchIcon fontSize="small" />;
    }
    if (type === accuracy.semistrict) {
      return <ExactMatchIcon fontSize="small" />;
    }
    return <SimilarMatchIcon fontSize="small" />;
  }

  /** Icon instead of the scope label in the chip; the label is the tooltip */
  function getScopeIcon(type: string = searchBoxing) {
    if (type === scope.global) {
      return <AllLocationsIcon fontSize="small" />;
    }
    if (type === scope.folder) {
      return <FolderIcon fontSize="small" />;
    }
    return <LocalLocationIcon fontSize="small" />;
  }

  function getPlaceholder(): string {
    if (searchBoxing === scope.global || !currentLocationId) {
      return t('core:searchPlaceholderGlobal');
    }
    if (searchBoxing === scope.folder) {
      return t('core:searchPlaceholderFolder');
    }
    return t('core:searchPlaceholder');
  }

  function haveEmptyAction(): boolean {
    if (actionValues.current.length > 0) {
      const action =
        actionValues.current[actionValues.current.length - 1].label;
      return !!findAction(action, true);
    }
    return false;
  }

  return (
    <>
      <div
        id="searchAutocompleteComp"
        style={
          {
            width: '100%',
            whiteSpace: 'nowrap',
            display: 'flex',
            alignItems: 'center',
            WebkitAppRegion: 'no-drag',
          } as React.CSSProperties & { WebkitAppRegion?: string }
        }
      >
        <style>
          {`
          #searchAutocompleteComp .MuiAutocomplete-root .MuiInputBase-root {
            padding: 2px 6px 2px 4px !important;
          }
          #searchAutocompleteComp .MuiTextField-root {
            overflow-x: hidden !important;
            margin-bottom: 0;
          }
          .MuiAutocomplete-popper {
            min-width: 350px;
          }
        `}
        </style>
        <Autocomplete
          id="textQuery"
          multiple
          freeSolo
          autoSelect
          autoComplete
          handleHomeEndKeys
          value={chipsInDisplayOrder().map((v) =>
            v.fullName ? v.fullName : v.label,
          )}
          onChange={handleChange}
          inputValue={
            tempSearchQuery.textQuery ? tempSearchQuery.textQuery : ''
          }
          onInputChange={handleInputChange}
          open={isOpen.current}
          filterOptions={(options: Array<SearchOptionType>, state: any) => {
            if ((state.inputValue ?? '').trim() === '') {
              return options;
            }
            const fuseOptions = {
              keys: [
                {
                  name: 'label',
                  getFn: (entry) => entry.label,
                  weight: 0.2,
                },
              ],
              threshold: 0.3,
              shouldSort: true,
              minMatchCharLength: 1,
            };
            const fuse = new Fuse(options, fuseOptions);
            const result = fuse.search(state.inputValue);
            const filteredOptions = result.map(({ item }) => item);
            /*const filteredOptions = options.filter((option) => {
              if (option.filter === false) {
                return true;
              }
              return (
                option.label
                  .toLowerCase()
                  .indexOf(state.inputValue.toLowerCase()) > -1
              );
            });*/
            if (filteredOptions.length === 0 && !haveEmptyAction()) {
              return options;
              //isOpen.current = false;
            }
            return filteredOptions;
          }}
          renderValue={(value) =>
            value.map((option, index: number) => {
              const action = actionValues.current.find(
                (a) => a.fullName === option || a.label === option,
              );

              let booleanTagIcon = option;
              if (option.startsWith('+')) {
                booleanTagIcon = (
                  <>
                    <AddIcon fontSize="small" sx={{ marginRight: '3px' }} />
                    {option.slice(1)}
                  </>
                );
              } else if (option.startsWith('-')) {
                booleanTagIcon = (
                  <>
                    <RemoveIcon fontSize="small" sx={{ marginRight: '3px' }} />
                    {option.slice(1)}
                  </>
                );
              } else if (option.startsWith('|')) {
                booleanTagIcon = (
                  <>
                    <OrIcon fontSize="small" sx={{ marginRight: '3px' }} />
                    {option.slice(1)}
                  </>
                );
              }

              return (
                <Box
                  key={'button_' + index}
                  sx={{
                    border: '1px solid gray',
                    display: 'flex',
                    // same height for text, icon and tag chips
                    alignItems: 'center',
                    height: 24,
                    boxSizing: 'border-box',
                    minHeight: '0',
                    minWidth: '0',
                    margin: '2px',
                    marginLeft: '1px',
                    marginTop: '3px',
                    paddingTop: '0px',
                    paddingBottom: '0px',
                    paddingRight: '0px',
                    paddingLeft: '4px',
                    borderRadius: '7px', // AppConfig.defaultCSSRadius,
                    ...(action &&
                      action.color && {
                        color: action.textcolor,
                        backgroundColor: action.color,
                        border: 'none',
                      }),
                  }}
                >
                  {isAction(action.action, SearchQueryComposition.TAG_AND) ||
                  isAction(action.action, SearchQueryComposition.TAG_OR) ||
                  isAction(action.action, SearchQueryComposition.TAG_NOT) ? (
                    <Box
                      sx={{
                        fontSize: '13px',
                        display: 'flex',
                        alignItems: 'center',
                        height: 20,
                      }}
                    >
                      {booleanTagIcon}
                    </Box>
                  ) : (
                    <TsButton
                      tooltip={option}
                      onClick={() => {
                        chipMenuOpened.current = true;
                        changeOptions(action.action, false);
                      }}
                      color="inherit"
                      data-tid={dataTidFormat('menu' + option)}
                      variant="text"
                      sx={{
                        backgroundColor: 'transparent',
                        textTransform: 'lowercase',
                        padding: 0,
                        margin: 0,
                        minHeight: 0,
                        // MUI's 64px default makes icon-only chips too wide
                        minWidth: 0,
                        lineHeight: '20px',
                      }}
                      // command chips (l:, h:, b:, q:, s:) only list their
                      // entries, they have no values to pick from
                      endIcon={
                        isCommandChip(action) ? undefined : (
                          <ArrowDropDownIcon sx={{ marginLeft: '-10px' }} />
                        )
                      }
                      aria-label={option}
                    >
                      {isAction(action.action, SearchQueryComposition.ACCURACY)
                        ? getAccuracyIcon()
                        : isAction(action.action, SearchQueryComposition.SCOPE)
                          ? getScopeIcon()
                          : removePrefix(option, action.action)}
                    </TsButton>
                  )}

                  {isRemovableChip(action) && (
                    <TsIconButton
                      onClick={() => {
                        handleChange(null, [option], 'remove-value');
                      }}
                      sx={{
                        padding: '0 3px 0 0',
                        textTransform: 'lowercase',
                      }}
                      data-tid={dataTidFormat('close' + option)}
                    >
                      <RemoveTagIcon fontSize="small" />
                    </TsIconButton>
                  )}
                </Box>
              );
            })
          }
          options={searchOptions.current}
          // What the input shows while an option is highlighted with the
          // arrow keys (autoComplete): the query of a search-history entry,
          // and for history / bookmarks the typed text instead of the path.
          getOptionLabel={(option) => {
            if (typeof option === 'string') {
              return option;
            }
            if (option.searchQuery) {
              return defaultTitle(option.searchQuery);
            }
            if (
              option.action === ExecActions.OPEN_HISTORY ||
              option.action === ExecActions.OPEN_BOOKMARK
            ) {
              return tempSearchQuery.textQuery ?? '';
            }
            return option.label ?? '';
          }}
          // MUI keys options by label by default. Labels are not unique
          // (e.g. two locations with the same name), and duplicate React
          // keys leave stale copies of an option in the list on every
          // filter change.
          getOptionKey={(option) =>
            typeof option === 'string'
              ? option
              : [option.group, option.action, option.id, option.label].join('|')
          }
          groupBy={(option) => option.group}
          renderGroup={(params) => (
            <li key={params.key}>
              <div
                style={{
                  position: 'sticky',
                  top: -8,
                  padding: '10px 10px',
                  backgroundColor: theme.palette.background.default,
                }}
              >
                {t(params.group)}
              </div>
              <ul style={{ padding: 0 }}>{params.children}</ul>
            </li>
          )}
          renderOption={(props, option) => (
            <Box component="li" {...props}>
              {option.color ? (
                <TsButton
                  variant="text"
                  sx={{
                    fontSize: '13px',
                    textTransform: 'none',
                    color: option.textcolor,
                    backgroundColor: option.color,
                    minHeight: 0,
                    minWidth: 0,
                    margin: '2px',
                    paddingTop: 0,
                    paddingBottom: 0,
                    paddingRight: '5px',
                    paddingLeft: '5px',
                    borderRadius: '5px',
                  }}
                >
                  {option.label}
                </TsButton>
              ) : (
                <>
                  {(option.action === ExecActions.ACCURACY_SEARCH ||
                    option.action === ExecActions.SCOPE_SEARCH) && (
                    <Box
                      component="span"
                      sx={{ display: 'flex', marginRight: '8px' }}
                    >
                      {option.action === ExecActions.ACCURACY_SEARCH
                        ? getAccuracyIcon(option.id)
                        : getScopeIcon(option.id)}
                    </Box>
                  )}
                  <b>{option.label}</b>
                  &nbsp;{option.descr}
                </>
              )}
            </Box>
          )}
          sx={{ width: '100%' }}
          size="small"
          onKeyDown={onKeyDownHandler}
          disableClearable={true}
          renderInput={(params) => {
            if (params.slotProps.input.endAdornment) {
              params.slotProps.input.endAdornment = [
                params.slotProps.input.endAdornment,
                endAdornment,
              ];
            } else {
              params.slotProps.input.endAdornment = [endAdornment];
            }
            return (
              <TsTextField
                {...params}
                sx={{ overflow: 'auto', maxHeight: '40px' }}
                onBlur={closeDropdown}
                onFocus={() => {
                  isOpen.current = true;
                  forceUpdate();
                }}
                autoFocus
                placeholder={getPlaceholder()}
                size="small"
              />
            );
          }}
        />
        {/* outside the scrolling input, so chips or a long query can never
            push it out of view (narrow / mobile screens) */}
        <TsIconButton
          tooltip={t('clearSearch') + ' (ESC)'}
          id="clearSearchID"
          onClick={() => {
            clearSearch();
          }}
          size={desktopMode ? 'small' : 'medium'}
          sx={{ flexShrink: 0, marginLeft: '2px' }}
        >
          <CloseIcon fontSize={desktopMode ? 'small' : 'medium'} />
        </TsIconButton>
        <TsButton
          tooltip={isIndexing ? t('searchDisabledWhileIndexing') : ''}
          id="searchButton"
          disabled={isIndexing !== undefined}
          sx={{
            marginRight: '10px',
            marginLeft: '10px',
          }}
          onClick={clickSearchButton}
        >
          {t('searchTitle')}
        </TsButton>
      </div>
    </>
  );
}

export default SearchAutocomplete;
