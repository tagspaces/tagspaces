/* Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved. */

/**
 * afterPack hook of the Lite build. electron-builder accepts only one, so this
 * runs the individual steps in order.
 */

/* eslint-disable @typescript-eslint/no-var-requires */
const swapFfmpeg = require('./swap-ffmpeg');
const stripWorldWritable = require('./strip-world-writable');

module.exports = async function afterPack(context) {
  await swapFfmpeg(context);
  // Last, so it also covers files written by the steps above.
  await stripWorldWritable(context);
};
