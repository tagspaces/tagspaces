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

/**
 * The query of the app address for the opened location, folder and file.
 * @param folder relative to the location, empty for the location itself and
 * undefined if it is not known yet
 * @returns undefined if the address is up to date
 */
export function getHistoryQuery(
  currentQuery: string,
  locationId: string,
  folder?: string,
  file?: string,
): string | undefined {
  const current = new URLSearchParams(currentQuery);
  const query = new URLSearchParams({ tslid: locationId });
  let hasChanges = locationId !== current.get('tslid');

  if (folder) {
    query.set('tsdpath', folder);
  }
  if (folder !== undefined) {
    // a folder left in the address would be opened by the next start
    hasChanges ||= folder !== (current.get('tsdpath') ?? '');
  }
  if (file) {
    query.set('tsepath', file);
    hasChanges ||= file !== current.get('tsepath');
  }

  const locale = current.get('locale');
  if (locale) {
    query.set('locale', locale);
  }
  return hasChanges ? `?${query.toString()}` : undefined;
}
