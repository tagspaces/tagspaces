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
