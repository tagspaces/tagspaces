import { describe, expect, test } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';

const repoRoot = path.join(__dirname, '..', '..');

// Resolve the hook the way electron-builder does: from the config's
// `afterPack`, so these tests also fail if the guard gets unwired.
function loadLiteAfterPackHook() {
  const config = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'resources', 'builder.json'), 'utf8'),
  );
  return require(path.join(repoRoot, config.afterPack));
}

function modeOf(filePath) {
  return (fs.statSync(filePath).mode & 0o7777).toString(8);
}

describe('afterPack guard against world-writable files', () => {
  // Windows has no POSIX permission bits to assert on.
  test.skip(process.platform === 'win32', 'POSIX modes only');

  let tmpDir;
  let appOutDir;
  let savedStripCodecs;

  // chmod explicitly: the mode passed to writeFile/mkdir is cut by the umask.
  function addFile(relPath, mode) {
    const filePath = path.join(appOutDir, relPath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, 'x');
    fs.chmodSync(filePath, mode);
    return filePath;
  }

  test.beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-afterpack-'));
    appOutDir = path.join(tmpDir, 'linux-unpacked');
    fs.mkdirSync(appOutDir);
    // Keep the codec swap off: it downloads from GitHub.
    savedStripCodecs = process.env.STRIP_PROPRIETARY_CODECS;
    delete process.env.STRIP_PROPRIETARY_CODECS;
  });

  test.afterEach(() => {
    if (savedStripCodecs !== undefined) {
      process.env.STRIP_PROPRIETARY_CODECS = savedStripCodecs;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('removes group and other write from files and folders', async () => {
    const binary = addFile('tagspaces', 0o777);
    const locale = addFile('locales/de.pak', 0o666);
    fs.chmodSync(path.dirname(locale), 0o777);

    await loadLiteAfterPackHook()({ appOutDir, electronPlatformName: 'linux' });

    expect(modeOf(binary)).toBe('755');
    expect(modeOf(locale)).toBe('644');
    expect(modeOf(path.dirname(locale))).toBe('755');
  });

  test('keeps all other permission bits', async () => {
    const sandbox = addFile('chrome-sandbox', 0o4755);
    const ownerOnly = addFile('private', 0o600);

    await loadLiteAfterPackHook()({ appOutDir, electronPlatformName: 'linux' });

    expect(modeOf(sandbox)).toBe('4755');
    expect(modeOf(ownerOnly)).toBe('600');
  });

  test('does not follow symlinks out of the app folder', async () => {
    const outside = path.join(tmpDir, 'outside');
    fs.writeFileSync(outside, 'x');
    fs.chmodSync(outside, 0o666);
    fs.symlinkSync(outside, path.join(appOutDir, 'link'));
    const binary = addFile('tagspaces', 0o777);

    await loadLiteAfterPackHook()({ appOutDir, electronPlatformName: 'linux' });

    expect(modeOf(outside)).toBe('666');
    expect(modeOf(binary)).toBe('755');
  });

  test('leaves macOS and Windows builds untouched', async () => {
    const binary = addFile('tagspaces', 0o777);

    await loadLiteAfterPackHook()({
      appOutDir,
      electronPlatformName: 'darwin',
    });
    await loadLiteAfterPackHook()({ appOutDir, electronPlatformName: 'win32' });

    expect(modeOf(binary)).toBe('777');
  });

  test('fails the build when the app folder cannot be read', async () => {
    await expect(
      loadLiteAfterPackHook()({
        appOutDir: path.join(tmpDir, 'missing'),
        electronPlatformName: 'linux',
      }),
    ).rejects.toThrow(/ENOENT/);
  });
});
