import fs from 'fs';
import path from 'path';
import { Extensions } from './types';

/** Packages scanned for user-installed extensions, relative to tsplugins. */
export const EXTERNAL_EXTENSION_PACKAGES = [
  '@tagspaces/extensions',
  '@tagspacespro/extensions',
];

/**
 * Folder of a user-installed extension: `<pluginsRoot>/<package>/<name>`.
 *
 * The id comes from the extension's own package.json, so it is untrusted. It
 * has to name exactly one extension folder — being inside pluginsRoot is not
 * enough, as '@tagspaces/extensions' would match every installed extension.
 * Whatever follows the name (the build folder) is ignored. Throws otherwise.
 */
export function resolveExternalExtensionDir(
  pluginsRoot: string,
  extensionId: unknown,
): string {
  const segments =
    typeof extensionId === 'string' ? extensionId.split(/[\\/]/) : [];
  const packagePath = segments.slice(0, 2).join('/');
  const name = segments[2];
  if (
    !EXTERNAL_EXTENSION_PACKAGES.includes(packagePath) ||
    !name ||
    // getExtensions skips dot folders; this also covers '.' and '..'
    name.startsWith('.') ||
    // Windows drops trailing dots and spaces, leaving an empty segment
    /^[\s.]+$/.test(name) ||
    name.includes('\0') ||
    segments.includes('..')
  ) {
    throw new Error('Invalid extension id: ' + JSON.stringify(extensionId));
  }
  return path.join(pluginsRoot, packagePath, name);
}

/** Delete a user-installed extension. Rejects if it could not be deleted. */
export async function removeExternalExtension(
  pluginsRoot: string,
  extensionId: unknown,
): Promise<void> {
  await fs.promises.rm(resolveExternalExtensionDir(pluginsRoot, extensionId), {
    recursive: true,
  });
}

/**
 * todo move in common-node
 * @param nodeModulesPath
 * @param packages: [@tagspaces/extensions, @tagspacespro/extensions]
 * @param isExternal
 * @returns {Promise<{ extensions, supportedFileTypes }>}
 */
export function getExtensions(
  nodeModulesPath: string,
  packages: string[],
  isExternal = false,
): Promise<Extensions> {
  const promises = packages.map(
    (packagePath) =>
      new Promise((resolve, reject) => {
        const extPath = packagePath.startsWith('.')
          ? packagePath
          : path.join(nodeModulesPath, packagePath);
        fs.readdir(extPath, { withFileTypes: true }, (err, files) => {
          if (err) {
            console.log('Error reading directory:', err);
            reject(err);
            return;
          }
          // Filter subdirectories — skip dot-prefixed folders like `.ts`
          // (TagSpaces metadata) or `.bin`, which are never valid plugin
          // directories and would fail the package.json lookup below
          const subDirectories = files.filter(
            (file) => file.isDirectory() && !file.name.startsWith('.'),
          );

          resolve(
            processDirs(
              nodeModulesPath,
              packagePath,
              subDirectories,
              isExternal,
            ),
          );
        });
      }),
  );
  return Promise.allSettled(promises).then((results) => {
    const fulfilledResults = results
      .filter((result) => result.status === 'fulfilled')
      .map((result) => (result as PromiseFulfilledResult<Extensions>).value);
    return mergeExtensionsArray(fulfilledResults);
  });
}

// Function to merge an array of Extensions objects into a single Extensions object
function mergeExtensionsArray(extensionsArray: Extensions[]): Extensions {
  return extensionsArray.reduce(
    (acc, curr) => {
      return {
        extensions: [...acc.extensions, ...curr.extensions],
        supportedFileTypes: [
          ...acc.supportedFileTypes,
          ...curr.supportedFileTypes,
        ],
      };
    },
    { extensions: [], supportedFileTypes: [] },
  );
}

function processDirs(
  directoryPath: string,
  packagePath: string,
  dirs,
  isExternal = false,
): Extensions {
  const supportedFileTypes = [];

  const extensions = dirs.map((dir) => {
    const pluginJsonPath = packagePath.startsWith('.')
      ? path.join(packagePath, dir.name, 'package.json')
      : path.join(directoryPath, packagePath, dir.name, 'package.json');
    try {
      const packageJsonContent = fs.readFileSync(pluginJsonPath, 'utf8');
      const packageJsonObj = JSON.parse(packageJsonContent);
      const version = packageJsonObj['version'];
      if (packageJsonObj['tsextension']) {
        const {
          id,
          name,
          types,
          color,
          fileTypes,
          buildFolder,
          enabled,
          isDefault,
          description,
          ...props
        } = packageJsonObj['tsextension'];

        const isPerspective =
          Array.isArray(types) && types.includes('perspective');

        // For perspective extensions, manifest `id` is the perspective
        // registry key (e.g. "timeline") — never the package import path —
        // so derive extensionId from the directory only. For viewer/editor
        // extensions, keep the historical behavior where `id` (if set)
        // overrides the auto-generated package path.
        const extensionId =
          (isPerspective || !id ? '@tagspaces/extensions/' + dir.name : id) +
          (buildFolder ? '/' + buildFolder : '');
        // Package name to import() at runtime (perspectives only). Webpack
        // resolves the `main` field of the package's package.json, so we
        // don't append buildFolder here.
        const packageName = packagePath + '/' + dir.name;

        // Third-party manifests are untrusted: the texts end up in the UI
        const extDescription = [description, packageJsonObj.description].find(
          (text) => text && typeof text === 'string',
        );
        const extFileTypes = Array.isArray(fileTypes)
          ? fileTypes
              .map((fileType) => fileType?.ext)
              .filter((ext) => ext && typeof ext === 'string')
          : [];

        if (fileTypes) {
          fileTypes.forEach((fileType) => {
            if (!fileType.ext) return;
            // each fileType may target multiple "types" (viewer/editor etc.)
            const supportTypes = fileType.types || types;
            const supportedTypes = supportTypes.map((type) => ({
              [type]: extensionId,
              ...(isExternal && { extensionExternalPath: directoryPath }),
            }));

            // find existing slot by extension
            const idx = supportedFileTypes.findIndex(
              (item) => item.type === fileType.ext,
            );
            if (idx !== -1 && isDefault) {
              // If an item with the same id already exists, update its properties
              supportedFileTypes[idx] = {
                ...supportedFileTypes[idx],
                ...supportedTypes.reduce((a, b) => ({ ...a, ...b }), {}),
              };
            } else if (idx !== -1) {
              // merge only missing props
              const existing = supportedFileTypes[idx];
              // merge in any new role/extension mappings
              supportedTypes.forEach((st) => {
                Object.keys(st).forEach((role) => {
                  if (!existing[role]) {
                    existing[role] = st[role];
                  }
                });
              });
              // color stays as-is, extensions slot keyed by type
            } else {
              supportedFileTypes.push({
                type: fileType.ext,
                color: fileType.color || color || '',
                ...supportedTypes.reduce((a, b) => ({ ...a, ...b }), {}),
              });
            }
          });
        }
        return {
          // First, so that a manifest cannot override the values below
          ...props,
          extensionId: extensionId,
          extensionName: name,
          extensionTypes: types,
          extensionExternal: isExternal || undefined,
          // only the user enables an external extension
          extensionEnabled: !isExternal && (enabled ?? true),
          version: version,
          ...(extDescription && { description: extDescription }),
          fileTypes: extFileTypes,
          ...(isPerspective && id ? { id, packageName } : {}),
        };
      }
    } catch (ex) {
      console.debug(
        'generateExtensionsConfig: ' + dir.name + ' error:' + ex.message,
      );
    }
    return undefined;
  });
  return {
    extensions: extensions.filter((ex) => ex),
    supportedFileTypes: supportedFileTypes,
  };
}
