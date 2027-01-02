/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2017-present TagSpaces GmbH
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

import { findExtensionPathForId } from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import { extractFileExtension } from '@tagspaces/tagspaces-common/paths';

/**
 * The entry with the viewer and editor extensions for its file type, the passed
 * one stays unchanged
 */
export function addViewer(
  entry: TS.FileSystemEntry,
  fileTypes: TS.FileTypes[],
  dirSeparator: string,
  overrideExtensionId?: string,
  openInEditMode?: boolean,
): TS.OpenedEntry {
  const fileExtension = extractFileExtension(
    entry.path,
    dirSeparator,
  ).toLowerCase();

  const fileForOpening: TS.OpenedEntry = {
    ...entry,
    viewingExtensionPath: 'about:blank',
    viewingExtensionId: '',
  };
  if (openInEditMode) {
    fileForOpening.openInEditMode = true;
  }
  const fileType: TS.FileTypes = fileTypes.find(
    (fileType) =>
      fileType.viewer && fileType.type.toLowerCase() === fileExtension,
  );
  if (overrideExtensionId) {
    fileForOpening.viewingExtensionId = overrideExtensionId;
    fileForOpening.viewingExtensionPath = findExtensionPathForId(
      overrideExtensionId,
      fileType?.extensionExternalPath,
    );
    fileForOpening.editingExtensionId = overrideExtensionId;
    fileForOpening.editingExtensionPath = findExtensionPathForId(
      overrideExtensionId,
      fileType?.extensionExternalPath,
    );
    if (fileType?.color) {
      fileForOpening.meta = fileForOpening.meta
        ? { ...fileForOpening.meta, color: fileType.color }
        : { id: entry.uuid, color: fileType.color };
    }
  } else if (fileType) {
    fileForOpening.viewingExtensionId = fileType.viewer;
    if (fileType.color) {
      fileForOpening.meta = fileForOpening.meta
        ? { ...fileForOpening.meta, color: fileType.color }
        : { id: entry.uuid, color: fileType.color };
    }
    fileForOpening.viewingExtensionPath = findExtensionPathForId(
      fileType.viewer,
      fileType.extensionExternalPath,
    );
    if (fileType.editor && fileType.editor.length > 0) {
      fileForOpening.editingExtensionId = fileType.editor;
      fileForOpening.editingExtensionPath = findExtensionPathForId(
        fileType.editor,
        fileType.extensionExternalPath,
      );
    }
  } else {
    fileForOpening.viewingExtensionPath = findExtensionPathForId(
      '@tagspaces/extensions/text-viewer',
    );
  }
  return fileForOpening;
}

/**
 * Loading the content of a file from S3 gives an empty result instead of an
 * error, so an empty one fails for a file which is not empty.
 */
export function isFailedRead(content: any, size: number): boolean {
  if (content === undefined || content === null) {
    return true;
  }
  return size > 0 && !(content.byteLength ?? content.length);
}
