/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

/**
 * Tells which folders have subfolders, for the arrows in the folder tree. Kept
 * out of `mainEvents.ts` (which imports electron) so it can be unit-tested in
 * plain Node.
 */
import fs from 'fs';
import type { SubFolderInfo } from '../renderer/utils/folderTree';

/** Low, to not block other file operations if a network drive is slow */
const MAX_CONCURRENT_FOLDERS = 3;

/** Do not read on in huge folders, it is only about an arrow */
const MAX_ENTRIES = 20000;

/**
 * Links are not followed, as nobody has opened the folder they are in: on
 * Windows a link to a network share would sign the user in on its server. They
 * count as folders, so a folder with only links to files has an arrow until it
 * is expanded.
 */
function isPossibleFolder(entry: fs.Dirent): boolean {
  if (entry.name.startsWith('._')) {
    return false; // ignored, see AppConfig.defaultIgnorePatterns
  }
  return !entry.isFile();
}

async function getSubFolderInfo(folderPath: string): Promise<SubFolderInfo> {
  let info: SubFolderInfo = 'none';
  let count = 0;
  try {
    const dir = await fs.promises.opendir(folderPath, { bufferSize: 256 });
    // leaving the loop closes the folder
    for await (const entry of dir) {
      count += 1;
      if (count > MAX_ENTRIES) {
        return 'unknown';
      }
      const isHidden = entry.name.startsWith('.');
      if (isPossibleFolder(entry)) {
        if (!isHidden) {
          return 'visible';
        }
        info = 'hidden';
      }
    }
    return info;
  } catch {
    return 'unknown'; // e.g. no permission
  }
}

/** In the order of the given paths */
export async function getSubFolderInfos(
  folderPaths: string[],
): Promise<SubFolderInfo[]> {
  const infos: SubFolderInfo[] = new Array(folderPaths.length);
  let next = 0;
  const checkNext = async () => {
    while (next < folderPaths.length) {
      const index = next;
      next += 1;
      infos[index] = await getSubFolderInfo(folderPaths[index]);
    }
  };
  await Promise.all(Array.from({ length: MAX_CONCURRENT_FOLDERS }, checkNext));
  return infos;
}
