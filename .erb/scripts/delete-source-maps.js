import fs from 'fs';
import path from 'path';
import webpackPaths from '../configs/webpack.paths';

export default function deleteSourceMaps() {
  [webpackPaths.distMainPath, webpackPaths.distRendererPath]
    .filter((dir) => fs.existsSync(dir))
    .forEach((dir) => {
      fs.readdirSync(dir)
        .filter((file) => file.endsWith('.js.map'))
        // force: main and renderer builds run in parallel and race here
        .forEach((file) => fs.rmSync(path.join(dir, file), { force: true }));
    });
}
