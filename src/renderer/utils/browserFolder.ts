/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

/**
 * Folders the user dropped or selected in a browser, see `UploadFolder` and
 * `DownloadFolder`
 */
import type { DownloadFolder } from '-/utils/cloudDownload';
import { FolderEntry, FolderReader, listFolder } from '-/utils/folderListing';
import { UploadFolder } from '-/utils/folderUpload';

type BrowserFolderReader = Pick<FolderReader, 'list'> & {
  getFile: (relPath: string) => Promise<File>;
};

function createUploadFolder(
  name: string,
  { list, getFile }: BrowserFolderReader,
): UploadFolder {
  return {
    path: name,
    list: (options) =>
      listFolder(
        name,
        {
          list,
          getSize: async (relPath) => (await getFile(relPath)).size,
          readText: async (relPath) => (await getFile(relPath)).text(),
          // a browser does not tell where the folder is
          toPath: (relPath) => (relPath ? name + '/' + relPath : name),
        },
        options,
      ),
    readFile: async (path) => {
      const file = await getFile(path.slice(name.length + 1));
      return new Uint8Array(await file.arrayBuffer());
    },
  };
}

/**
 * The dropped files and folders, in the order of `dataTransfer.files`. Call it
 * directly in the drop event, the browser clears the data after it.
 */
export function getDroppedEntries(
  items?: DataTransferItemList,
): (FileSystemEntry | null)[] {
  return Array.from(items ?? [])
    .filter((item) => item.kind === 'file')
    .map((item) => item.webkitGetAsEntry?.() ?? null);
}

/** For a folder dropped in a browser */
export function getDroppedFolder(root: FileSystemDirectoryEntry): UploadFolder {
  const entries = new Map<string, FileSystemEntry>([['', root]]);

  async function list(relPath: string): Promise<FolderEntry[]> {
    const reader = (
      entries.get(relPath) as FileSystemDirectoryEntry
    ).createReader();
    const result: FileSystemEntry[] = [];
    let batch: FileSystemEntry[];
    do {
      // returns only a part of the entries, an empty list means it is the end
      batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
        reader.readEntries(resolve, reject);
      });
      result.push(...batch);
    } while (batch.length > 0);
    return result.map((entry) => {
      entries.set(relPath ? relPath + '/' + entry.name : entry.name, entry);
      return { name: entry.name, isDirectory: entry.isDirectory };
    });
  }

  return createUploadFolder(root.name, {
    list,
    getFile: (relPath) =>
      new Promise((resolve, reject) => {
        (entries.get(relPath) as FileSystemFileEntry).file(resolve, reject);
      }),
  });
}

/**
 * For a folder selected with `<input webkitdirectory>`. The browser gives only
 * the files in it, so nothing is known about its empty folders.
 */
export function getSelectedFolder(files: File[]): UploadFolder | undefined {
  if (files.length === 0) {
    return undefined;
  }
  const name = files[0].webkitRelativePath.split('/')[0];
  const filesByPath = new Map<string, File>();
  const dirs = new Map<string, Map<string, FolderEntry>>([['', new Map()]]);
  files.forEach((file) => {
    const parts = file.webkitRelativePath.split('/').slice(1);
    filesByPath.set(parts.join('/'), file);
    parts.forEach((part, index) => {
      const dir = parts.slice(0, index).join('/');
      if (!dirs.has(dir)) {
        dirs.set(dir, new Map());
      }
      const isDirectory = index < parts.length - 1;
      dirs.get(dir).set(part, { name: part, isDirectory });
    });
  });
  return createUploadFolder(name, {
    list: async (relPath) => [...dirs.get(relPath).values()],
    getFile: async (relPath) => filesByPath.get(relPath),
  });
}

/** For a folder selected with `showDirectoryPicker` */
export function getDownloadFolder(
  root: FileSystemDirectoryHandle,
): DownloadFolder {
  async function getParent(relPath: string, create: boolean) {
    const parts = relPath.split('/');
    const name = parts.pop();
    let dir = root;
    for (const part of parts) {
      dir = await dir.getDirectoryHandle(part, { create });
    }
    return { dir, name };
  }

  async function fileExists(relPath: string): Promise<boolean> {
    try {
      const { dir, name } = await getParent(relPath, false);
      await dir.getFileHandle(name);
      return true;
    } catch (e) {
      if (e.name === 'NotFoundError') {
        return false;
      }
      throw e;
    }
  }

  // a browser can not create a file only if it does not exist: without waiting
  // two files with the same name (in another case) would overwrite each other
  let lastCreation: Promise<unknown> = Promise.resolve();
  function createFile(relPath: string) {
    const creation = lastCreation.then(async () => {
      if (await fileExists(relPath)) {
        return undefined;
      }
      const { dir, name } = await getParent(relPath, true);
      return {
        dir,
        name,
        handle: await dir.getFileHandle(name, { create: true }),
      };
    });
    lastCreation = creation.catch(() => undefined);
    return creation;
  }

  return {
    path: root.name,
    fileExists,
    saveFile: async (relPath, content) => {
      const file = await createFile(relPath);
      if (!file) {
        return false;
      }
      try {
        const stream = await file.handle.createWritable();
        try {
          await stream.write(content as Uint8Array<ArrayBuffer>);
          await stream.close();
        } catch (e) {
          await stream.abort().catch(() => undefined);
          throw e;
        }
      } catch (e) {
        await file.dir.removeEntry(file.name).catch(() => undefined);
        throw e;
      }
      return true;
    },
    createFolder: async (relPath) => {
      const { dir, name } = await getParent(relPath, true);
      return dir.getDirectoryHandle(name, { create: true });
    },
  };
}
