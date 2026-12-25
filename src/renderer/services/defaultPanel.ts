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

export type PanelType =
  | 'locationManagerPanel'
  | 'tagLibraryPanel'
  | 'searchPanel'
  | 'helpFeedbackPanel';

export type StartPanel = {
  panel: PanelType;
  sidebarOpened: boolean;
};

const PANELS = new Map<unknown, PanelType>([
  ['locations', 'locationManagerPanel'],
  ['taglibrary', 'tagLibraryPanel'],
  ['search', 'searchPanel'],
]);

/**
 * What the sidebar shows on startup.
 * @param extPanel - ExtDefaultVerticalPanel from the external configuration:
 * `locations` (default), `taglibrary`, `search` or `none` for a closed sidebar
 */
export function getStartPanel(extPanel: unknown): StartPanel {
  return {
    panel: PANELS.get(extPanel) ?? 'locationManagerPanel',
    sidebarOpened: extPanel !== 'none',
  };
}
