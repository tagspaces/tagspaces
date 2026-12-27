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

import type { PanelType } from '-/services/defaultPanel';

export type TourStopId =
  | 'locations'
  | 'new'
  | 'tagLibrary'
  | 'quickAccess'
  | 'perspectives'
  | 'search'
  | 'settings';

export type TourStop = {
  id: TourStopId;
  /** data-tids of the explained element, the first visible one is used */
  targets: string[];
  /** data-tid of the element to pulse, if it is not the explained one */
  highlight?: string;
  placement: 'top' | 'top-end' | 'right' | 'right-start' | 'bottom';
  /** opened in the sidebar for this stop */
  panel?: PanelType;
  inSidebar?: boolean;
  needsFolder?: boolean;
  /** already known from the first steps */
  isBasic?: boolean;
};

export const TOUR_STOPS: TourStop[] = [
  {
    id: 'locations',
    targets: ['locationList'],
    highlight: 'locationManager',
    placement: 'right-start',
    panel: 'locationManagerPanel',
    inSidebar: true,
    isBasic: true,
  },
  {
    id: 'new',
    targets: ['createNewDropdownButtonTID'],
    placement: 'right',
    inSidebar: true,
  },
  {
    id: 'tagLibrary',
    targets: ['tagLibraryTagGroupList'],
    highlight: 'tagLibrary',
    placement: 'right-start',
    panel: 'tagLibraryPanel',
    inSidebar: true,
    isBasic: true,
  },
  {
    id: 'quickAccess',
    targets: ['quickAccessArea'],
    highlight: 'quickAccessButton',
    placement: 'right-start',
    panel: 'searchPanel',
    inSidebar: true,
  },
  {
    id: 'perspectives',
    // the second one is shown in the mobile layout
    targets: ['floatingPerspectiveSwitcher', 'perspectiveMenuButtonTID'],
    placement: 'top-end',
    needsFolder: true,
  },
  { id: 'search', targets: ['toggleSearch'], placement: 'bottom' },
  {
    id: 'settings',
    targets: ['settings'],
    placement: 'top',
    inSidebar: true,
  },
];

/**
 * @param sidebarDocked false if the sidebar is an overlay over the folder
 * @param folderOpen the perspectives cannot be switched without a folder
 * @param skipBasics for users who have just completed the first steps
 */
export function getTourStops(
  sidebarDocked: boolean,
  folderOpen: boolean,
  skipBasics = false,
): TourStop[] {
  return TOUR_STOPS.filter(
    (stop) =>
      (sidebarDocked || !stop.inSidebar) &&
      (folderOpen || !stop.needsFolder) &&
      !(skipBasics && stop.isBasic),
  );
}

export const START_TOUR_EVENT = 'tagspaces-start-tour';

/** Starts the tour, which is rendered by the main page */
export function startGuidedTour(skipBasics: boolean): void {
  window.dispatchEvent(
    new CustomEvent<boolean>(START_TOUR_EVENT, { detail: skipBasics }),
  );
}
