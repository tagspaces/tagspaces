const { test, expect } = require('@playwright/test');
require('./helpers/rendererEnv');
const AppConfig = require('-/AppConfig').default;
const { CommonLocation } = require('-/utils/CommonLocation');
const { generateThumbnailPromise } = require('-/services/thumbsgenerator');

test.describe('CommonLocation.loadTextFilePromise', () => {
  for (const type of ['1', '0']) {
    test(`passes the path on unchanged (location type ${type})`, async () => {
      const location = new CommonLocation({ uuid: '1', type, name: 'l' });
      const paths = [];
      location.ioAPI = {
        loadTextFilePromise: async (param) => {
          paths.push(param.path ?? param);
          return 'content';
        },
      };

      await location.loadTextFilePromise('dir/.ts/a%20b.txt.json');

      expect(paths).toEqual(['dir/.ts/a%20b.txt.json']);
    });
  }
});

test.describe('generateThumbnailPromise', () => {
  for (const isElectron of [true, false]) {
    for (const ext of ['pdf', 'html', 'url', 'txt', 'mp3', 'epub', 'png']) {
      for (const name of ['my file', 'my%20file', 'ä #1']) {
        test(`loads "${name}.${ext}" by its real path (electron: ${isElectron})`, async () => {
          const original = AppConfig.isElectron;
          AppConfig.isElectron = isElectron;
          const paths = [];
          const load = async (param) => {
            paths.push(param.path ?? param);
            // only the path matters here, not the thumbnail
            throw new Error('stop');
          };
          try {
            await generateThumbnailPromise(
              `dir/${name}.${ext}`,
              100,
              load,
              load,
              undefined,
              '/',
            ).catch(() => {});
          } finally {
            AppConfig.isElectron = original;
          }
          expect(paths).toEqual([`dir/${name}.${ext}`]);
        });
      }
    }
  }
});
