/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

/**
 * Saves downloaded files. Kept out of `mainEvents.ts` (which imports electron)
 * so it can be unit-tested in plain Node.
 */
import fs from 'fs';
import path from 'path';

/** Only compares the paths, links in them have to be resolved before */
export function isInFolder(folderPath: string, filePath: string): boolean {
  const relPath = path.relative(folderPath, filePath);
  return (
    !!relPath &&
    relPath !== '..' &&
    !relPath.startsWith('..' + path.sep) &&
    !path.isAbsolute(relPath)
  );
}

/** The names come from a server: they must not lead out of the folder */
function resolveInFolder(folderPath: string, relPath: string): string {
  const root = path.resolve(folderPath);
  const filePath = path.resolve(root, relPath);
  if (!isInFolder(root, filePath)) {
    throw new Error('Not a path in the folder: ' + relPath);
  }
  return filePath;
}

/**
 * Rejects if something else is in the way: a folder, or on macOS and Windows a
 * file with the same name in another case. The user must not be told that such
 * a file already exists.
 */
async function checkExisting(filePath: string): Promise<void> {
  if ((await fs.promises.lstat(filePath)).isDirectory()) {
    throw new Error('There is a folder with this name: ' + filePath);
  }
  const names = await fs.promises.readdir(path.dirname(filePath));
  const name = path.basename(filePath).normalize('NFC');
  if (!names.some((n) => n.normalize('NFC') === name)) {
    throw new Error('There is a file with a similar name: ' + filePath);
  }
}

export async function isExistingFile(
  folderPath: string,
  relPath: string,
): Promise<boolean> {
  const filePath = resolveInFolder(folderPath, relPath);
  try {
    await fs.promises.lstat(filePath);
  } catch (e) {
    if (e.code === 'ENOENT') {
      return false;
    }
    throw e;
  }
  await checkExisting(filePath);
  return true;
}

/**
 * Creates a file and the folders it is in. Never overwrites: resolves with
 * false if the file already exists.
 */
export async function saveNewFile(
  folderPath: string,
  relPath: string,
  content: Uint8Array,
  onMetaFolderCreated?: (dirPath: string) => Promise<unknown>,
): Promise<boolean> {
  const filePath = resolveInFolder(folderPath, relPath);
  const dirPath = path.dirname(filePath);
  const created = await fs.promises.mkdir(dirPath, { recursive: true });
  if (created && path.basename(dirPath) === '.ts') {
    await onMetaFolderCreated?.(dirPath);
  }
  let file: fs.promises.FileHandle;
  try {
    file = await fs.promises.open(filePath, 'wx');
  } catch (e) {
    if (e.code !== 'EEXIST' && e.code !== 'EISDIR') {
      throw e;
    }
    await checkExisting(filePath);
    return false;
  }
  try {
    await file.writeFile(content);
    await file.close();
  } catch (e) {
    // the next download would take a part of the file for the whole one
    await file.close().catch(() => undefined);
    await fs.promises.rm(filePath, { force: true });
    throw e;
  }
  return true;
}
