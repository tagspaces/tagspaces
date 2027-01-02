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

/** @returns the text of the error without the prefix added by Electron's IPC */
export function getErrorReason(err: any): string {
  // S3 can answer without a message, the name is then e.g. AccessDenied
  const text = err?.message || err?.name || String(err ?? '');
  return text.replace(
    /^Error invoking remote method '[^']*': (?:\w*Error(?: \[\w+\])?: )?/,
    '',
  );
}

/** Every platform refuses with this text to save over the changes of others */
export function isModifiedExternally(err: any): boolean {
  return getErrorReason(err).includes('File was modified externally');
}

/**
 * Rejects if S3 has not saved the file, otherwise the changes would be taken
 * for saved and get lost. Older versions of the S3 module resolve with `false`
 * and only log the reason.
 */
export async function requireSaved<T>(
  saving: Promise<T | false>,
  path: string,
): Promise<T> {
  let entry: T | false;
  try {
    entry = await saving;
  } catch (err) {
    if (isModifiedExternally(err)) {
      throw err;
    }
    const reason = getErrorReason(err);
    throw new Error('Cannot save ' + path + (reason ? ': ' + reason : ''));
  }
  if (!entry) {
    throw new Error('Cannot save ' + path);
  }
  return entry;
}
