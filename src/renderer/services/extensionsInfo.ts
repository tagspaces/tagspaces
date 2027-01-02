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

import { TS } from '-/tagspaces.namespace';

/** What is known about an extension which may not be installed */
export type ExtensionInfo = Pick<
  TS.Extension,
  'extensionId' | 'extensionName' | 'extensionTypes'
> &
  Partial<TS.Extension>;

export interface ExtensionRowData {
  extension: ExtensionInfo;
  /** A Pro extension, listed in Lite where it is not available */
  isTeaser: boolean;
}

export function isProExtension(extensionId: string): boolean {
  return extensionId.startsWith('@tagspacespro/');
}

/**
 * An external extension chooses its id itself, so the id does not prove that it
 * comes from TagSpaces.
 */
export function hasProLabel(
  extension: Pick<TS.Extension, 'extensionId' | 'extensionExternal'>,
): boolean {
  return !extension.extensionExternal && isProExtension(extension.extensionId);
}

/** `@tagspaces/extensions/md-editor/build` -> `md-editor` */
export function getExtensionFolder(extensionId: string): string {
  return extensionId.split('/')[2] || extensionId;
}

/**
 * The extensions packaged with the app. Without Pro the Pro ones come from
 * `proExtensions`, even if they are installed as in a development setup.
 */
export function getCoreExtensionRows(
  extensions: TS.Extension[] | undefined,
  proExtensions: ExtensionInfo[],
  hasPro: boolean,
  hideProFeatures: boolean,
): ExtensionRowData[] {
  const installed = (extensions || [])
    .filter(
      (ext) =>
        !ext.extensionExternal && (hasPro || !isProExtension(ext.extensionId)),
    )
    .map((extension) => ({ extension, isTeaser: false }));
  if (hasPro || hideProFeatures) {
    return installed;
  }
  return [
    ...installed,
    ...proExtensions.map((extension) => ({ extension, isTeaser: true })),
  ];
}
