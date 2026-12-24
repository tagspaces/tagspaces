// Command line handling for the main process. Keep this file electron-free so
// it can be unit-tested without pulling in electron.
import path from 'path';
import { fileURLToPath } from 'url';

/** Arguments used to start the app itself, e.g. `electron .` */
function isAppArgument(arg: string): boolean {
  return (
    arg === '.' ||
    arg.endsWith('main.prod.js') ||
    arg.endsWith('electronmon/src/hook.js')
  );
}

/**
 * The file or folder the app was asked to open, as an absolute path.
 * @param argv full command line, the first entry is the executable
 * @param cwd working directory of the process the arguments were passed to
 * @param entryScript script of the app, an argument if the app is not packaged
 * @returns undefined if there is no path in the arguments
 */
export function getPathFromArgs(
  argv: string[],
  cwd: string,
  entryScript?: string,
  pathApi: path.PlatformPath = path,
): string | undefined {
  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith('-') || isAppArgument(arg)) {
      continue;
    }
    // Linux file managers pass file:// urls
    if (/^file:\/\//i.test(arg)) {
      try {
        return fileURLToPath(arg);
      } catch (e) {
        continue;
      }
    }
    if (arg.includes('://') || arg.startsWith('data:')) {
      continue;
    }
    const absolutePath = pathApi.resolve(cwd, arg);
    if (absolutePath !== entryScript) {
      return absolutePath;
    }
  }
  return undefined;
}
