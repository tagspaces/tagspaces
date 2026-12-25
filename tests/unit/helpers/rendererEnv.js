// Require this before modules which load most of the renderer: these expect a
// window and import assets through webpack.
for (const ext of ['.txt', '.png', '.svg', '.css', '.html']) {
  require.extensions[ext] = (module) => {
    module.exports = '';
  };
}
global.window = global.window || {};
// without it every S3 location counts as offline
Object.defineProperty(global.navigator, 'onLine', {
  value: true,
  configurable: true,
});

// Runs the tests without the Pro version. As an installed package it is
// TypeScript in node_modules, which Playwright does not compile. Only the
// symlink used for the development of Pro would work.
const Module = require('module');
const loadModule = Module._load;
Module._load = function load(request, ...args) {
  if (request.endsWith('@tagspacespro/tagspacespro')) {
    const error = new Error(`Cannot find module '${request}'`);
    error.code = 'MODULE_NOT_FOUND';
    throw error;
  }
  return loadModule.call(this, request, ...args);
};
