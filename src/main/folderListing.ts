/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

/**
 * Lists a local folder for uploading. Kept out of `mainEvents.ts` (which
 * imports electron) so it can be unit-tested in plain Node.
 */
import fs from 'fs';
import path from 'path';
import {
  FolderListing,
  FolderUploadOptions,
  listFolder,
} from '../renderer/utils/folderListing';

/**
 * `listDirectoryPromise` is not usable for this: it resolves with an empty list
 * for a folder that can not be read, and the user would believe that everything
 * was uploaded.
 *
 * Links to files are followed, those to folders are reported as unreadable:
 * they can lead out of the folder or build a loop.
 */
export function listFolderForUpload(
  folderPath: string,
  options: FolderUploadOptions,
): Promise<FolderListing> {
  const root = path.resolve(folderPath);
  const toPath = (relPath: string) => path.join(root, relPath);
  return listFolder(
    path.basename(root),
    {
      toPath,
      list: async (relPath) =>
        (
          await fs.promises.readdir(toPath(relPath), { withFileTypes: true })
        ).map((entry) => ({
          name: entry.name,
          isDirectory: entry.isDirectory(),
        })),
      getSize: async (relPath) => {
        const stats = await fs.promises.stat(toPath(relPath));
        if (!stats.isFile()) {
          throw new Error('not a regular file');
        }
        return stats.size;
      },
      readText: (relPath) => fs.promises.readFile(toPath(relPath), 'utf8'),
    },
    options,
  );
}
