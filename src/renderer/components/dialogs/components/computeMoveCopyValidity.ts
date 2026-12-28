/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2024-present TagSpaces GmbH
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

import { TS } from '-/tagspaces.namespace';
import { CommonLocation } from '-/utils/CommonLocation';
import { extractContainingDirectoryPath } from '@tagspaces/tagspaces-common/paths';

export type MoveCopyInvalidReason =
  | 'no-target'
  | 'cyclic'
  | 'noop'
  | 'readonly'
  | 'cloud-to-cloud'
  | 'cloud-move'
  | 'cloud-cross-location';

export interface MoveCopyValidity {
  disabled: boolean;
  reason?: MoveCopyInvalidReason;
}

function isCloud(loc?: CommonLocation): boolean {
  // WebDAV is deprecated and not considered; only S3 counts as cloud here.
  return !!loc && loc.haveObjectStoreSupport();
}

function normalize(p: string): string {
  if (!p) return '';
  // Strip a trailing separator (either kind) so descendant checks compare cleanly.
  return p.replace(/[\\/]+$/, '').replace(/\\/g, '/');
}

interface Params {
  entries: TS.FileSystemEntry[];
  targetPath: string;
  targetLocation?: CommonLocation;
  sourceLocation?: CommonLocation;
  mode: 'move' | 'copy';
}

export function computeMoveCopyValidity({
  entries,
  targetPath,
  targetLocation,
  sourceLocation,
  mode,
}: Params): MoveCopyValidity {
  // S3 bucket roots have an empty `path`, so treat any non-null `targetPath`
  // as a valid destination as long as the location itself is selected.
  if (!targetLocation || targetPath === undefined || targetPath === null) {
    return { disabled: true, reason: 'no-target' };
  }

  // Read-only destination, or a move which deletes from a read-only source
  // (the target location carries it out, so nothing else would stop it).
  if (
    targetLocation.isReadOnly ||
    (mode === 'move' && sourceLocation?.isReadOnly)
  ) {
    return { disabled: true, reason: 'readonly' };
  }

  if (sourceLocation && targetLocation.uuid !== sourceLocation.uuid) {
    // From S3 to a local location it is a download, which only copies.
    if (isCloud(sourceLocation)) {
      if (isCloud(targetLocation)) {
        return { disabled: true, reason: 'cloud-to-cloud' };
      }
      return mode === 'move'
        ? { disabled: true, reason: 'cloud-move' }
        : { disabled: false };
    }
    // TODO: use the upload of files and folders here, as the drag to S3 does
    if (isCloud(targetLocation)) {
      return { disabled: true, reason: 'cloud-cross-location' };
    }
  }

  const target = normalize(targetPath);
  const selectedDirs = entries.filter((e) => !e.isFile);
  const sep = targetLocation.getDirSeparator?.() || '/';

  // Cyclic: target is one of the selected folders or descendant of one.
  for (const d of selectedDirs) {
    const dp = normalize(d.path);
    if (!dp) continue;
    if (target === dp || target.startsWith(dp + '/')) {
      return { disabled: true, reason: 'cyclic' };
    }
  }

  // No-op move: target equals the parent dir of every selected entry.
  if (mode === 'move' && entries.length > 0) {
    const allInTarget = entries.every((entry) => {
      const parent = normalize(extractContainingDirectoryPath(entry.path, sep));
      return parent === target;
    });
    if (allInTarget) {
      return { disabled: true, reason: 'noop' };
    }
  }

  return { disabled: false };
}

export function getValidityMessageKey(
  reason?: MoveCopyInvalidReason,
): string | undefined {
  switch (reason) {
    case 'cyclic':
      return 'core:cantMoveIntoSelectedFolder';
    case 'noop':
      return 'core:filesAlreadyInThisFolder';
    case 'readonly':
      return 'core:locationIsReadOnly';
    case 'cloud-to-cloud':
      return 'core:cloudToCloudNotSupported';
    case 'cloud-move':
      return 'core:cloudMoveNotSupported';
    case 'cloud-cross-location':
      return 'core:cloudCrossLocationNotSupported';
    case 'no-target':
    default:
      return undefined;
  }
}
