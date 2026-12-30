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

import { useRef } from 'react';

/**
 * The perspectives which were active since the current folder was opened, or
 * since the user last changed what the switch shows. Without the latter,
 * hiding a perspective tried out in this folder would seem to do nothing.
 */
export function usePerspectivesUsedInFolder(
  folderKey: string,
  currentPerspective: string,
  hiddenIds: string[],
): string[] {
  const used = useRef({ folderKey, hiddenIds, ids: [currentPerspective] });
  if (
    used.current.folderKey !== folderKey ||
    used.current.hiddenIds !== hiddenIds
  ) {
    used.current = { folderKey, hiddenIds, ids: [currentPerspective] };
  } else if (!used.current.ids.includes(currentPerspective)) {
    used.current = {
      folderKey,
      hiddenIds,
      ids: [...used.current.ids, currentPerspective],
    };
  }
  return used.current.ids;
}
