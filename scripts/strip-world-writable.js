/* Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved. */

/**
 * electron-builder afterPack hook — removes group/other write permission from
 * everything in a packaged Linux app.
 *
 *
 * Errors are not caught on purpose: a package that could not be checked must
 * fail the build.
 *
 * Used by resources/builder.json (through after-pack.js) and directly by the
 * Pro builder-pro.json. Do not replace it with a custom `deb.afterInstall`:
 * that drops electron-builder's default postinst script.
 */

/* eslint-disable @typescript-eslint/no-var-requires, no-bitwise, no-console */
const fs = require('fs');
const path = require('path');

const GROUP_OTHER_WRITE = 0o022;

// Returns the number of changed entries.
function stripWrite(entryPath) {
  const stat = fs.lstatSync(entryPath);
  // chmod would follow the link and change its target.
  if (stat.isSymbolicLink()) return 0;

  let changed = 0;
  if (stat.mode & GROUP_OTHER_WRITE) {
    fs.chmodSync(entryPath, stat.mode & 0o7777 & ~GROUP_OTHER_WRITE);
    changed += 1;
  }
  if (stat.isDirectory()) {
    fs.readdirSync(entryPath).forEach((name) => {
      changed += stripWrite(path.join(entryPath, name));
    });
  }
  return changed;
}

module.exports = async function stripWorldWritable(context) {
  const { appOutDir, electronPlatformName } = context;
  if (electronPlatformName !== 'linux') return;

  const changed = stripWrite(appOutDir);
  console.log(
    `[strip-world-writable] Removed group/other write from ${changed} entries in ${appOutDir}`,
  );
};
