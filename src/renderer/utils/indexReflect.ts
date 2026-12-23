/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2024-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

import AppConfig from '-/AppConfig';
import { TS } from '-/tagspaces.namespace';
import { cleanFrontDirSeparator } from '@tagspaces/tagspaces-common/paths';

/**
 * Pure transforms that the `reflect*Entry` hook helpers in
 * LocationIndexContextProvider apply to the in-memory index when a
 * file system action fires ("add" / "delete" / "update" / "move").
 *
 * Returning `null` signals "no change — caller should NOT update state".
 * Returning an array is the new index the caller should persist. Keeping
 * these pure (no refs, no setIndex) makes them unit-testable without
 * mounting the whole provider tree.
 *
 * Invariants preserved from the original hook helpers:
 * - Never mutate the input array (always returns a fresh copy on change).
 * - Skip when the current index is undefined or empty. This prevents a
 *   reflect action from "bootstrapping" an index the provider never
 *   actually loaded — that's the job of loadIndexFromDisk / createIndex.
 */

type Index = TS.FileSystemEntry[] | undefined;

/**
 * Thumbnails and sidecar files are reported as new files too, but they are not
 * part of the index: createIndex skips the metadata folder.
 */
function isInMetaFolder(path: string): boolean {
  return path.split(/[\\/]/).includes(AppConfig.metaFolder);
}

/**
 * On S3 the paths in the index start with a slash (see enhanceDirectoryIndex),
 * those of the changed entries do not. Compare paths only by this key.
 */
const pathKey = (path: string): string => cleanFrontDirSeparator(path);

/** The entry with its path in the form used by the index */
function toIndexEntry(
  entry: TS.FileSystemEntry,
  indexPath: string,
): TS.FileSystemEntry {
  return indexPath.startsWith('/') && !entry.path.startsWith('/')
    ? { ...entry, path: `/${entry.path}` }
    : entry;
}

/**
 * Remove the entry at `path` (exact match). Returns the filtered array,
 * or `null` if the entry isn't in the current index / index is empty.
 *
 * NOTE: historically this was implemented with `Array.prototype.splice`
 * which returns the REMOVED slice — the buggy version replaced the index
 * with just the deleted entry instead of the survivors.
 */
export function applyDeleteToIndex(
  current: Index,
  path: string,
): TS.FileSystemEntry[] | null {
  if (!current || current.length < 1) return null;
  const key = pathKey(path);
  const next = current.filter((entry) => pathKey(entry.path) !== key);
  return next.length === current.length ? null : next;
}

/**
 * Append `newEntry` if no entry with the same `path` already exists.
 * Returns the new array, or `null` if the entry is already present or the
 * current index is empty/undefined.
 */
export function applyCreateToIndex(
  current: Index,
  newEntry: TS.FileSystemEntry,
): TS.FileSystemEntry[] | null {
  if (!current || current.length < 1) return null;
  if (isInMetaFolder(newEntry.path)) return null;
  const key = pathKey(newEntry.path);
  if (current.some((entry) => pathKey(entry.path) === key)) return null;
  return [...current, toIndexEntry(newEntry, current[0].path)];
}

/**
 * Bulk variant of applyCreateToIndex. Calling the single-entry helper N times
 * in a loop is O(N*M) (each iteration re-scans + re-copies the growing
 * index). For huge batches (e.g. a 3500-file copy reflected into a 50k-entry
 * index) that's ~1.5 GB of intermediate allocations in a synchronous tick,
 * which OOMs the renderer before GC gets a chance. This variant is O(N+M):
 * one dedup Set, one combined copy.
 */
export function applyBulkCreateToIndex(
  current: Index,
  newEntries: TS.FileSystemEntry[],
): TS.FileSystemEntry[] | null {
  if (!current || current.length < 1) return null;
  if (!newEntries || newEntries.length === 0) return null;
  const existingPaths = new Set<string>();
  for (let i = 0; i < current.length; i += 1) {
    existingPaths.add(pathKey(current[i].path));
  }
  const toAdd: TS.FileSystemEntry[] = [];
  for (let i = 0; i < newEntries.length; i += 1) {
    const e = newEntries[i];
    if (e && !isInMetaFolder(e.path) && !existingPaths.has(pathKey(e.path))) {
      existingPaths.add(pathKey(e.path));
      toAdd.push(toIndexEntry(e, current[0].path));
    }
  }
  if (toAdd.length === 0) return null;
  return [...current, ...toAdd];
}

/**
 * Replace the entry matching `oldPath` with `newEntry`. Used for both
 * `update` (same path, new meta) and `move` (new path) actions. Returns
 * the new array, or `null` if no entry matches `oldPath`.
 */
export function applyUpdateToIndex(
  current: Index,
  oldPath: string,
  newEntry: TS.FileSystemEntry,
): TS.FileSystemEntry[] | null {
  if (!current || current.length < 1) return null;
  const key = pathKey(oldPath);
  if (!current.some((entry) => pathKey(entry.path) === key)) return null;
  return current.map((entry) =>
    pathKey(entry.path) === key ? toIndexEntry(newEntry, entry.path) : entry,
  );
}

/**
 * Merge `meta` into the meta of the entry at `path`. Returns the new array, or
 * `null` if no entry matches `path`.
 */
export function applyMetaToIndex(
  current: Index,
  path: string,
  meta: Object,
): TS.FileSystemEntry[] | null {
  const key = pathKey(path);
  const entry = current?.find((e) => pathKey(e.path) === key);
  if (!entry) return null;
  return applyUpdateToIndex(current, path, {
    ...entry,
    meta: { ...entry.meta, ...meta },
  });
}

/**
 * Bulk variant of applyUpdateToIndex. Same motivation as
 * applyBulkCreateToIndex — a 3500-file move would otherwise re-scan +
 * re-map the index 3500 times. This builds one path→entry replacement map
 * and walks the index once: O(N + M).
 */
export function applyBulkUpdateToIndex(
  current: Index,
  updates: Array<{ oldPath: string; entry: TS.FileSystemEntry }>,
): TS.FileSystemEntry[] | null {
  if (!current || current.length < 1) return null;
  if (!updates || updates.length === 0) return null;
  const byOldPath = new Map<string, TS.FileSystemEntry>();
  for (let i = 0; i < updates.length; i += 1) {
    const u = updates[i];
    if (u && u.oldPath && u.entry) {
      byOldPath.set(pathKey(u.oldPath), u.entry);
    }
  }
  if (byOldPath.size === 0) return null;
  let changed = false;
  const next: TS.FileSystemEntry[] = new Array(current.length);
  for (let i = 0; i < current.length; i += 1) {
    const e = current[i];
    const repl = byOldPath.get(pathKey(e.path));
    if (repl) {
      next[i] = toIndexEntry(repl, e.path);
      changed = true;
    } else {
      next[i] = e;
    }
  }
  return changed ? next : null;
}
