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

/** The rows of "Organize files with AI" and what happens to them */

import AppConfig from '-/AppConfig';
import type { AIProvider } from '-/components/chat/ChatTypes';
import { formatOllamaHost } from '-/components/chat/OllamaClient';
import type { Confidence } from '-/services/aiOrganize';
import { toComparablePath } from '-/services/locationFolders';
import type { MoveOutcome } from '-/services/safeMove';
import type { TS } from '-/tagspaces.namespace';
import { isLocalNetworkHost } from '-/utils/localNetwork';
import {
  extractFileExtension,
  extractFileName,
  normalizePath,
} from '@tagspaces/tagspaces-common/paths';

export type RowStatus =
  | 'waiting'
  | 'analysing'
  | 'suggested'
  | 'noMatch'
  | 'failed'
  | 'moving'
  | 'moved'
  | 'exists'
  | 'missingFolder'
  | 'metaUnreadable'
  | 'taggedNameExists';

/** The result of a move, also if it stops before because of the metadata */
export type OrganizeOutcome =
  | MoveOutcome
  | 'metaUnreadable'
  | 'taggedNameExists';

export type OrganizeTarget = {
  locationId: string;
  path: string;
  label: string;
};

export type OrganizeRow = {
  /** Path of the file when the list was created, `entry.path` can change */
  id: string;
  entry: TS.FileSystemEntry;
  status: RowStatus;
  checked: boolean;
  summary?: string;
  tags?: string[];
  confidence?: Confidence;
  target?: OrganizeTarget;
  /** The file is in the target folder, also if moving it back failed */
  moved?: boolean;
};

export type AnalysisResult = Pick<
  OrganizeRow,
  'status' | 'summary' | 'tags' | 'confidence' | 'target'
>;

/** Larger files are judged by their name */
export const MAX_READ_SIZE = 10 * 1024 * 1024;

const MAX_TAG_WORDS = 3;

const getExtension = (entry: TS.FileSystemEntry): string =>
  extractFileExtension(entry.name).toLowerCase();

export const isAiImage = (entry: TS.FileSystemEntry): boolean =>
  AppConfig.aiSupportedFiletypes.image.includes(getExtension(entry));

export const isAiText = (entry: TS.FileSystemEntry): boolean =>
  AppConfig.aiSupportedFiletypes.text.includes(getExtension(entry));

export type ReadMode = 'image' | 'pdf' | 'html' | 'text' | 'name';

/** What the AI gets to see of a file, `name` is only its name */
export function getReadMode(
  entry: TS.FileSystemEntry,
  hasImageModel: boolean,
): ReadMode {
  if (entry.size > MAX_READ_SIZE) {
    return 'name';
  }
  if (isAiImage(entry)) {
    return hasImageModel ? 'image' : 'name';
  }
  if (!isAiText(entry)) {
    return 'name';
  }
  const extension = getExtension(entry);
  return extension === 'pdf' || extension === 'html' ? extension : 'text';
}

/** The selected files of the folder, all of its files if none is selected */
export function getFilesToOrganize(
  entries: TS.FileSystemEntry[],
  selected: TS.FileSystemEntry[] = [],
): { files: TS.FileSystemEntry[]; onlySelected: boolean } {
  const files = entries.filter((entry) => entry.isFile);
  // the selection can also have folders and search results of other folders
  const paths = new Set(selected.map((entry) => entry.path));
  const selectedFiles = files.filter((entry) => paths.has(entry.path));
  return selectedFiles.length > 0
    ? { files: selectedFiles, onlySelected: true }
    : { files, onlySelected: false };
}

/** Images last, so that the server does not swap the models for every file */
export function createRows(entries: TS.FileSystemEntry[]): OrganizeRow[] {
  const { compare } = new Intl.Collator(undefined, { numeric: true });
  return entries
    .filter((entry) => entry.isFile)
    .sort(
      (a, b) =>
        Number(isAiImage(a)) - Number(isAiImage(b)) || compare(a.name, b.name),
    )
    .map((entry) => ({
      id: entry.path,
      entry,
      status: 'waiting',
      checked: false,
    }));
}

export const isAnalysed = (row: OrganizeRow): boolean =>
  row.status !== 'waiting' && row.status !== 'analysing';

export const canMove = (row: OrganizeRow): boolean =>
  !!row.target && !row.moved && row.status !== 'moving';

/** A failed row with a target was analysed, only its move failed */
export const retryFailed = (rows: OrganizeRow[]): OrganizeRow[] =>
  rows.map((row) =>
    row.status === 'failed' && !row.target
      ? { ...row, status: 'waiting' }
      : row,
  );

export function applyAnalysis(
  row: OrganizeRow,
  result: AnalysisResult,
): OrganizeRow {
  if (row.status !== 'analysing') {
    // the user chose a folder in the meantime
    return {
      ...row,
      ...(result.summary && { summary: result.summary }),
      ...(result.tags && { tags: result.tags }),
    };
  }
  return {
    ...row,
    ...result,
    checked: result.status === 'suggested' && result.confidence === 'high',
  };
}

export const applyMove = (
  row: OrganizeRow,
  outcome: OrganizeOutcome,
): OrganizeRow => ({
  ...row,
  status: outcome,
  moved: outcome === 'moved',
  checked: false,
});

export const applyUndo = (
  row: OrganizeRow,
  outcome: OrganizeOutcome,
): OrganizeRow =>
  outcome === 'moved'
    ? { ...row, status: 'suggested', moved: false }
    : { ...row, status: outcome };

/** The file is still in the target folder, its status tells why */
export const isUndoFailed = (row: OrganizeRow): boolean =>
  !!row.moved && row.status !== 'moved' && row.status !== 'moving';

/**
 * The files of the last move. Those which could not be moved back stay in the
 * list, they have no other way back.
 */
export const getUndoIds = (
  rows: OrganizeRow[],
  previous: string[],
  moved: string[],
): string[] =>
  moved.length === 0
    ? previous
    : [
        ...rows
          .filter((row) => previous.includes(row.id) && isUndoFailed(row))
          .map((row) => row.id),
        ...moved,
      ];

/** The file which the preview shows after the one with `id` is moved */
export function getNextFile(
  rows: OrganizeRow[],
  id: string,
): OrganizeRow | undefined {
  const index = rows.findIndex((row) => row.id === id);
  return index < 0
    ? undefined
    : rows.slice(index + 1).find((row) => !row.moved);
}

/** Tells if a folder is in the location and not the one with the files */
export function isValidTarget(
  dir: string,
  rootPath: string,
  sourceDir: string,
): boolean {
  const path = toComparablePath(dir);
  const root = toComparablePath(rootPath);
  return (
    path !== toComparablePath(sourceDir) &&
    (!root || path === root || path.startsWith(root + '/'))
  );
}

/** "Documents / Finance / 2026", for a folder in the location */
export function getTargetLabel(
  locationName: string,
  rootPath: string,
  dir: string,
): string {
  const relPath = toComparablePath(dir).slice(
    toComparablePath(rootPath).length,
  );
  return [locationName, ...relPath.split('/').filter(Boolean)].join(' / ');
}

/** The same path as the one moveFiles writes to */
export const getMovedPath = (
  filePath: string,
  targetDir: string,
  dirSeparator: string,
): string =>
  normalizePath(targetDir) +
  dirSeparator +
  extractFileName(filePath, dirSeparator);

/**
 * Tags can become part of the file name, so only letters and digits are kept.
 * Any other character can be a separator of folders or tags.
 */
export function toTagTitles(tags: string[]): string[] {
  const titles = tags.map((tag) =>
    tag
      .normalize('NFC')
      .toLowerCase()
      .split(/[^\p{L}\p{M}\p{N}]+/u)
      .filter(Boolean)
      .slice(0, MAX_TAG_WORDS)
      .join('-'),
  );
  return [...new Set(titles)].filter(Boolean);
}

export function getTagsToSave(
  suggested: string[] | undefined,
  existing: string[],
): string[] {
  const titles = existing.map((title) => title.toLowerCase());
  return (suggested ?? []).filter((tag) => !titles.includes(tag.toLowerCase()));
}

/** Ollama runs these models on its own servers, also if it is on this device */
const isOllamaCloudModel = (model: string | undefined): boolean =>
  /[-:]cloud$/i.test(model ?? '');

/** The host of the AI, if it is not on this device or in the local network */
export function getRemoteAiHost(
  provider: AIProvider | undefined,
): string | undefined {
  try {
    const { hostname } = new URL(formatOllamaHost(provider?.url));
    if (!isLocalNetworkHost(hostname)) {
      return hostname;
    }
    return provider?.engine === 'ollama' &&
      [provider.defaultTextModel, provider.defaultImageModel].some(
        isOllamaCloudModel,
      )
      ? 'ollama.com'
      : undefined;
  } catch (e) {
    return undefined; // no valid address, so nothing is sent
  }
}
