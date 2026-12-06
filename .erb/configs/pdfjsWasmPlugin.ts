import fs from 'fs';
import path from 'path';
import webpack from 'webpack';
import webpackPaths from './webpack.paths';

/**
 * Output folder (relative to the bundle's publicPath) holding pdf.js' wasm
 * decoders. Must match PDFJS_WASM_DIR in src/renderer/services/thumbsgenerator.ts.
 */
export const PDFJS_WASM_DIR = 'pdfjs-wasm';

/**
 * pdf.js decodes JPEG2000 (openjpeg), JBIG2 and, since v6, CCITT fax images
 * through wasm modules (plus *_nowasm_fallback.js for environments where wasm
 * is blocked) that it fetches at runtime from the `wasmUrl` getDocument
 * option. They are not part of the JS bundle, so without this copy those
 * images silently render as nothing — scanned PDFs get blank thumbnails.
 *
 * Emitted as compilation assets (not copied after emit) so the dev server
 * serves them from memory as well.
 */
export default class PdfjsWasmPlugin {
  apply(compiler: webpack.Compiler) {
    compiler.hooks.thisCompilation.tap('PdfjsWasmPlugin', (compilation) => {
      compilation.hooks.processAssets.tap(
        {
          name: 'PdfjsWasmPlugin',
          stage: webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL,
        },
        () => {
          let wasmDir: string;
          try {
            // Resolve the copy the renderer source actually imports.
            wasmDir = path.join(
              path.dirname(
                require.resolve('pdfjs-dist/package.json', {
                  paths: [webpackPaths.srcRendererPath],
                }),
              ),
              'wasm',
            );
          } catch (e) {
            compilation.warnings.push(
              new webpack.WebpackError(
                'PdfjsWasmPlugin: pdfjs-dist not resolvable, wasm decoders not copied',
              ),
            );
            return;
          }
          if (!fs.existsSync(wasmDir)) {
            compilation.warnings.push(
              new webpack.WebpackError(
                `PdfjsWasmPlugin: ${wasmDir} missing, wasm decoders not copied`,
              ),
            );
            return;
          }
          fs.readdirSync(wasmDir)
            // quickjs-eval.* runs PDF-embedded JavaScript, which is never enabled
            .filter(
              (name) =>
                /\.(wasm|js)$/.test(name) && !name.startsWith('quickjs'),
            )
            .forEach((name) => {
              const file = path.join(wasmDir, name);
              compilation.fileDependencies.add(file);
              compilation.emitAsset(
                `${PDFJS_WASM_DIR}/${name}`,
                new webpack.sources.RawSource(fs.readFileSync(file)),
              );
            });
        },
      );
    });
  }
}
