/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2024-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

import { TS } from '-/tagspaces.namespace';

/**
 * Opening a folder without metadata picks its default KanBan columns in memory
 * only. The first real edit stores them together with the edited metadata, so
 * the columns stay the same afterwards.
 */
export function withDefaultColumns(
  meta: TS.FileSystemEntryMeta,
  columns: TS.OrderVisibilitySettings[] | undefined,
): TS.FileSystemEntryMeta {
  if (meta?.customOrder?.folders || !columns?.length) {
    return meta;
  }
  return { ...meta, customOrder: { ...meta?.customOrder, folders: columns } };
}

export function renameColumn(
  columns: TS.OrderVisibilitySettings[],
  oldName: string,
  newName: string,
): TS.OrderVisibilitySettings[] {
  return columns.map((column) =>
    column.name === oldName ? { ...column, name: newName } : column,
  );
}

/**
 * Hides the column if it is shown, otherwise shows it as the last one
 * @param visible sets the visibility instead of switching it. A new folder can
 * already be one of the default columns, switching would hide it.
 */
export function toggleColumn(
  columns: TS.OrderVisibilitySettings[],
  column: TS.OrderVisibilitySettings,
  visible?: boolean,
): TS.OrderVisibilitySettings[] {
  const others = columns.filter((col) => col.name !== column.name);
  const isShown = others.length < columns.length;
  if (visible ?? !isShown) {
    return isShown ? columns : [...columns, column];
  }
  return others;
}
