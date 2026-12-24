/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */
import { TS } from '-/tagspaces.namespace';

/** The thumbnail is not part of the stored metadata */
function getThumbMeta(
  meta?: TS.FileSystemEntryMeta,
): Partial<TS.FileSystemEntryMeta> {
  return {
    ...(meta?.thumbPath && { thumbPath: meta.thumbPath }),
    ...(meta?.lastUpdated && { lastUpdated: meta.lastUpdated }),
  };
}

/**
 * Applies the metadata read on a reload of the folder that is on screen. It
 * replaces the metadata shown until then: tags that are no longer stored,
 * because they were removed on another device, have to disappear.
 * @param current the entries on screen
 * @param loaded the entries with the metadata read
 * @param carriedMeta by path, the metadata shown when the reading started. An
 * entry that has another one by now was changed meanwhile and is only merged.
 * @param unread paths whose metadata could not be read, they keep the old one
 */
export function applyReloadedMeta(
  current: TS.FileSystemEntry[],
  loaded: TS.FileSystemEntry[],
  carriedMeta: Map<string, TS.FileSystemEntryMeta | undefined>,
  unread: Set<string>,
): TS.FileSystemEntry[] {
  const loadedMeta = new Map(loaded.map((entry) => [entry.path, entry.meta]));

  return current.map((entry) => {
    const read = loadedMeta.get(entry.path);
    if (!read) {
      return entry;
    }
    let meta: TS.FileSystemEntryMeta;
    if (unread.has(entry.path)) {
      meta = { ...read, ...entry.meta, ...getThumbMeta(read) };
    } else if (entry.meta === carriedMeta.get(entry.path)) {
      meta = { ...getThumbMeta(entry.meta), ...read };
    } else {
      meta = { ...entry.meta, ...read };
    }
    return { ...entry, meta, ...(meta.id && { uuid: meta.id }) };
  });
}
