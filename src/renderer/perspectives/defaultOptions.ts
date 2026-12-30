/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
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

import { TS } from '-/tagspaces.namespace';

type OptionValue = string | number | boolean;

type OptionChoice = {
  value: OptionValue;
  /** Have either a label or the key of a translated one */
  label?: string;
  labelKey?: string;
  /** Not offered, but can be saved somewhere else */
  onlyIfSaved?: boolean;
};

export type PerspectiveOption = {
  key: keyof TS.FolderSettings;
  labelKey: string;
  type: 'select' | 'switch';
  choices?: OptionChoice[];
};

type OptionStorage = Pick<Storage, 'getItem' | 'setItem'>;

type DefaultOptionsListener = (
  settingsKey: string,
  changes: Partial<TS.FolderSettings>,
) => void;

const ENTRIES_OPTIONS: PerspectiveOption[] = [
  {
    key: 'sortBy',
    labelKey: 'core:sortBy',
    type: 'select',
    choices: [
      // the order of search results, folders have none
      { value: 'byRelevance', labelKey: 'core:relevance', onlyIfSaved: true },
      { value: 'byName', labelKey: 'core:byName' },
      { value: 'byFileSize', labelKey: 'core:byFileSize' },
      { value: 'byDateModified', labelKey: 'core:byDateModified' },
      { value: 'byFirstTag', labelKey: 'core:byFirstTag' },
      { value: 'byExtension', labelKey: 'core:byExtension' },
      { value: 'random', labelKey: 'core:random' },
    ],
  },
  {
    key: 'orderBy',
    labelKey: 'core:sortDirection',
    type: 'select',
    choices: [
      { value: true, labelKey: 'core:ascending' },
      { value: false, labelKey: 'core:descending' },
    ],
  },
  {
    key: 'entrySize',
    labelKey: 'core:zoomLevel',
    type: 'select',
    // the percentages shown by the ZoomComponent
    choices: [
      { value: 'tiny', label: '80%' },
      { value: 'small', label: '90%' },
      { value: 'normal', label: '100%' },
      { value: 'big', label: '110%' },
      { value: 'huge', label: '120%' },
    ],
  },
  {
    key: 'showDirectories',
    labelKey: 'core:showHideDirectories',
    type: 'switch',
  },
];

const OPTIONS: Record<string, PerspectiveOption[]> = {
  grid: ENTRIES_OPTIONS,
  list: ENTRIES_OPTIONS,
  kanban: [
    {
      key: 'filesLimit',
      labelKey: 'core:filesLimit',
      type: 'select',
      choices: [5, 15, 30, 50, 100].map((value) => ({
        value,
        label: String(value),
      })),
    },
  ],
  calendar: [
    {
      key: 'calendarType',
      labelKey: 'core:calendarStartView',
      type: 'select',
      choices: [
        { value: 'years', labelKey: 'core:years' },
        { value: 'year', labelKey: 'core:year' },
        { value: 'month', labelKey: 'core:month' },
      ],
    },
  ],
  folderviz: [
    {
      key: 'folderVizType',
      labelKey: 'core:folderVizStartChart',
      type: 'select',
      // without the links graph, which may need a new index of the location
      choices: [
        { value: 'tree', labelKey: 'core:folderVizTree' },
        { value: 'radial', labelKey: 'core:folderVizCircularTree' },
        { value: 'tagsgraph', labelKey: 'core:folderVizTagsGraph' },
        { value: 'treemap', labelKey: 'core:folderVizTreemap' },
      ],
    },
  ],
};

const listeners = new Set<DefaultOptionsListener>();

/** The options of a perspective which can be set for all folders */
export function getPerspectiveOptions(
  perspectiveId: string,
): PerspectiveOption[] {
  return OPTIONS[perspectiveId] ?? [];
}

export function getChoices(
  { choices = [] }: PerspectiveOption,
  current: unknown,
): OptionChoice[] {
  return choices.filter(
    ({ value, onlyIfSaved }) => !onlyIfSaved || value === current,
  );
}

/** The options saved by the user, without the built-in ones */
export function loadDefaultOptions(
  settingsKey: string,
  storage: OptionStorage = localStorage,
): Partial<TS.FolderSettings> {
  try {
    const saved = JSON.parse(storage.getItem(settingsKey));
    return saved && typeof saved === 'object' && !Array.isArray(saved)
      ? saved
      : {};
  } catch (e) {
    console.warn('Unreadable default options in ' + settingsKey, e);
    return {};
  }
}

export function saveDefaultOptions(
  settingsKey: string,
  changes: Partial<TS.FolderSettings>,
  storage: OptionStorage = localStorage,
) {
  storage.setItem(
    settingsKey,
    JSON.stringify({ ...loadDefaultOptions(settingsKey, storage), ...changes }),
  );
  listeners.forEach((listener) => listener(settingsKey, changes));
}

/** Returns the function to unsubscribe */
export function subscribeDefaultOptions(
  listener: DefaultOptionsListener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
