/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */
import { TS } from '-/tagspaces.namespace';

/**
 * Identifies a selected entry. The uuid is not suited for this: it changes when
 * a folder is reloaded and when the stored id of a file is read.
 */
export function getSelectionKey(entry: TS.FileSystemEntry): string {
  return JSON.stringify([entry.locationID, entry.path]);
}

/**
 * @param entries the entries of a newly loaded folder
 * @param selected the entries selected before
 * @returns the new entries of the selected ones that are still listed, in the
 * order of the selection
 */
export function findSelected(
  entries: TS.FileSystemEntry[],
  selected: TS.FileSystemEntry[] | undefined,
): TS.FileSystemEntry[] {
  if (!selected?.length) {
    return [];
  }
  const listed = new Map(
    entries.map((entry) => [getSelectionKey(entry), entry]),
  );
  return selected.flatMap((entry) => listed.get(getSelectionKey(entry)) ?? []);
}
