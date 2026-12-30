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

import { defaultSettings as defaultGridSettings } from '-/perspectives/grid';
import { defaultSettings as defaultListSettings } from '-/perspectives/list';
import { PerspectiveIDs } from '-/perspectives';
import { Pro } from '-/pro';
import { TS } from '-/tagspaces.namespace';

/** The settings of a perspective before the user changes any of them */
export function getBuiltInPerspectiveSettings(
  perspective: string,
): TS.FolderSettings {
  if (perspective === PerspectiveIDs.LIST) {
    return defaultListSettings as TS.FolderSettings;
  }
  if (Pro) {
    if (perspective === PerspectiveIDs.GALLERY) {
      return Pro.Perspectives.GalleryDefaultSettings;
    } else if (perspective === PerspectiveIDs.STREAM) {
      return Pro.Perspectives.StreamDefaultSettings;
    } else if (perspective === PerspectiveIDs.MAPIQUE) {
      return Pro.Perspectives.MapiqueDefaultSettings;
    } else if (perspective === PerspectiveIDs.CALENDAR) {
      return Pro.Perspectives.CalendarDefaultSettings;
    } else if (perspective === PerspectiveIDs.FOLDERVIZ) {
      return Pro.Perspectives.FolderVizDefaultSettings;
    } else if (perspective === PerspectiveIDs.KANBAN) {
      return Pro.Perspectives.KanBanPerspectiveSettings;
    }
  }
  return defaultGridSettings as TS.FolderSettings;
}
