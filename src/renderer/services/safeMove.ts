import type { CommonLocation } from '-/utils/CommonLocation';
import {
  extractFileName,
  normalizePath,
} from '@tagspaces/tagspaces-common/paths';

export type MoveCheck = 'free' | 'exists' | 'missingFolder' | 'failed';
export type MoveOutcome = 'moved' | 'exists' | 'missingFolder' | 'failed';

/** S3 lists 1000 entries per page and by default only 6 pages */
const S3_LIST_PAGES = 100;

interface MoveParams {
  filePath: string;
  targetDir: string;
  targetLocation: CommonLocation;
  /**
   * To move a file back: an S3 folder without a marker object is gone after its
   * last file was moved. Local folders always have to exist.
   */
  allowMissingFolder?: boolean;
}

/** Tells if the file can be moved without replacing or creating anything */
export async function checkMove({
  filePath,
  targetDir,
  targetLocation,
  allowMissingFolder = false,
}: MoveParams): Promise<MoveCheck> {
  try {
    const sep = targetLocation.getDirSeparator();
    const fileName = extractFileName(filePath, sep);
    // the same path as the one moveFiles writes to
    const targetPath = normalizePath(targetDir) + sep + fileName;
    const isS3 = targetLocation.haveObjectStoreSupport();
    // S3 folders are virtual, they are checked after the listing
    if (!isS3 && !(await targetLocation.checkDirExist(targetDir))) {
      return 'missingFolder';
    }
    if (await targetLocation.checkFileExist(targetPath)) {
      return 'exists';
    }
    if (isS3) {
      // on S3 checkFileExist is false also on errors, and the move would then
      // replace the file
      const limit = { maxLoops: S3_LIST_PAGES - 1, IsTruncated: false };
      const entries = await targetLocation.listDirectoryPromise(
        targetDir,
        [],
        [],
        limit,
      );
      if (entries.some((e) => e.isFile && e.name === fileName)) {
        return 'exists';
      }
      if (limit.IsTruncated) {
        return 'failed';
      }
      // an empty listing: a deleted folder, or one with only its marker object
      const isRoot = !targetDir.replace(/[\\/]/g, '');
      if (
        !allowMissingFolder &&
        entries.length === 0 &&
        !isRoot &&
        // with the slash a file with the folder name does not count
        !(await targetLocation.checkDirExist(normalizePath(targetDir) + '/'))
      ) {
        return 'missingFolder';
      }
    }
    return 'free';
  } catch (err) {
    console.log('Checking the move of ' + filePath + ' failed', err);
    return 'failed';
  }
}

/** Moves a file, never over an existing one. Never rejects. */
export async function safeMove({
  moveFiles,
  ...params
}: MoveParams & {
  moveFiles: (
    paths: string[],
    targetDir: string,
    locationId: string,
  ) => Promise<boolean>;
}): Promise<MoveOutcome> {
  const check = await checkMove(params);
  if (check !== 'free') {
    return check;
  }
  const { filePath, targetDir, targetLocation } = params;
  try {
    const moved = await moveFiles([filePath], targetDir, targetLocation.uuid);
    return moved ? 'moved' : 'failed';
  } catch (err) {
    console.log('Moving ' + filePath + ' failed', err);
    return 'failed';
  }
}
