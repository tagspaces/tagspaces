import fs from 'fs';
import path from 'path';
import { getExtensions } from '../src/main/extension-utils';

const PRO_EXTENSIONS_PACKAGE = '@tagspacespro/extensions';

/**
 * The Pro extensions announced in the Lite version, which does not contain
 * them. Undefined if they are not installed.
 *
 * Only what the package publishes (`files`) counts: a linked working copy has
 * unreleased extensions too. Perspectives have their own settings tab.
 */
export async function getProTeaserExtensions(nodeModulesPath: string) {
  let files: unknown;
  try {
    files = JSON.parse(
      fs.readFileSync(
        path.join(nodeModulesPath, PRO_EXTENSIONS_PACKAGE, 'package.json'),
        'utf8',
      ),
    ).files;
  } catch {
    return undefined;
  }
  if (!Array.isArray(files)) {
    return undefined;
  }
  const released = files.map((file) => String(file).split('/')[0]);
  const { extensions } = await getExtensions(nodeModulesPath, [
    PRO_EXTENSIONS_PACKAGE,
  ]);
  const teaser = extensions
    .filter(
      (ext) =>
        !ext.extensionTypes.includes('perspective') &&
        released.includes(ext.extensionId.split('/')[2]),
    )
    .map((ext) => ({
      extensionId: ext.extensionId,
      extensionName: ext.extensionName,
      extensionTypes: ext.extensionTypes,
      description: ext.description,
      fileTypes: ext.fileTypes,
    }));
  return teaser.length > 0 ? teaser : undefined;
}
