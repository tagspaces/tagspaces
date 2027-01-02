import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
} from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { getProTeaserExtensions } from '../../scripts/proTeaserExtensions';
import { getExtensions } from '../../src/main/extension-utils';
import proExtensions from '../../src/renderer/content/proExtensions.json';
import {
  getCoreExtensionRows,
  getExtensionFolder,
  hasProLabel,
  isProExtension,
} from '../../src/renderer/services/extensionsInfo';

let root;

function addPackage(dir, packageJson) {
  const folder = path.join(root, dir);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(
    path.join(folder, 'package.json'),
    JSON.stringify(packageJson),
  );
}

const viewer = (name, extra = {}, tsextension = {}) => ({
  version: '1.0.0',
  description: name + ' description',
  ...extra,
  tsextension: {
    name,
    types: ['viewer'],
    fileTypes: [{ ext: 'aaa' }, { ext: 'bbb' }],
    ...tsextension,
  },
});

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-extensions-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('getExtensions', () => {
  const load = async () =>
    (await getExtensions(root, ['@tagspaces/extensions'])).extensions;

  test('reads the description and file types of every extension', async () => {
    addPackage('@tagspaces/extensions/one', viewer('One'));
    addPackage('@tagspaces/extensions/two', viewer('Two'));
    // "two" is the default for none of the types, it still supports them
    for (const ext of await load()) {
      expect(ext.description).toBe(ext.extensionName + ' description');
      expect(ext.fileTypes).toEqual(['aaa', 'bbb']);
    }
  });

  test('prefers the description of the tsextension section', async () => {
    addPackage(
      '@tagspaces/extensions/one',
      viewer('One', {}, { description: 'Own text' }),
    );
    expect((await load())[0].description).toBe('Own text');
  });

  test('ignores values which are not text', async () => {
    addPackage(
      '@tagspaces/extensions/one',
      viewer(
        'One',
        { description: { a: 1 } },
        { description: ['x'], fileTypes: [{ ext: 'aaa' }, {}, { ext: {} }] },
      ),
    );
    const [ext] = await load();
    expect(ext.description).toBeUndefined();
    expect(ext.fileTypes).toEqual(['aaa']);
  });
});

describe('a manifest cannot override the values of the app', () => {
  const overrides = {
    extensionId: '@tagspaces/extensions/pdf-viewer',
    extensionName: 'PDF Viewer',
    extensionExternal: false,
    extensionEnabled: true,
    enabled: true,
    version: '99.0.0',
    packageName: 'other',
  };
  const load = async (isExternal) => {
    addPackage('@tagspaces/extensions/one', viewer('One', {}, overrides));
    return (await getExtensions(root, ['@tagspaces/extensions'], isExternal))
      .extensions[0];
  };

  test('an external extension stays external and disabled', async () => {
    expect(await load(true)).toMatchObject({
      extensionId: '@tagspaces/extensions/one',
      extensionName: 'One',
      extensionExternal: true,
      extensionEnabled: false,
      version: '1.0.0',
    });
  });

  test('a packaged extension does not become external', async () => {
    addPackage(
      '@tagspaces/extensions/two',
      viewer('Two', {}, { extensionExternal: true, enabled: false }),
    );
    const { extensions } = await getExtensions(root, ['@tagspaces/extensions']);
    expect(extensions[0].extensionExternal).toBeUndefined();
    expect(extensions[0].extensionEnabled).toBe(false);
  });

  test('a perspective keeps its package and its own fields', async () => {
    addPackage(
      '@tagspaces/extensions/board',
      viewer(
        'Board',
        {},
        {
          id: 'board',
          types: ['perspective'],
          packageName: 'other',
          iconName: 'Star',
          pro: true,
        },
      ),
    );
    const { extensions } = await getExtensions(root, ['@tagspaces/extensions']);
    expect(extensions[0]).toMatchObject({
      id: 'board',
      packageName: '@tagspaces/extensions/board',
      iconName: 'Star',
      pro: true,
    });
  });
});

test('only packaged Pro extensions get the PRO label', () => {
  const extensionId = '@tagspacespro/extensions/a';
  expect(hasProLabel({ extensionId })).toBe(true);
  expect(hasProLabel({ extensionId, extensionExternal: true })).toBe(false);
  expect(hasProLabel({ extensionId: '@tagspaces/extensions/a' })).toBe(false);
});

describe('getProTeaserExtensions', () => {
  const pro = '@tagspacespro/extensions';
  const proViewer = (dir, types = ['viewer']) =>
    viewer(dir, {}, { id: `${pro}/${dir}`, types });

  test('is undefined without the Pro extensions', async () => {
    expect(await getProTeaserExtensions(root)).toBeUndefined();
  });

  test('contains only released viewers and editors', async () => {
    addPackage(pro, { files: ['one/', 'board/'] });
    addPackage(pro + '/one', proViewer('one'));
    addPackage(pro + '/board', proViewer('board', ['perspective']));
    addPackage(pro + '/unreleased', proViewer('unreleased'));
    expect(await getProTeaserExtensions(root)).toEqual([
      {
        extensionId: pro + '/one',
        extensionName: 'one',
        extensionTypes: ['viewer'],
        description: 'one description',
        fileTypes: ['aaa', 'bbb'],
      },
    ]);
  });
});

test('the Pro extensions for the teaser are complete', () => {
  expect(proExtensions.length).toBeGreaterThan(0);
  for (const ext of proExtensions) {
    expect(isProExtension(ext.extensionId)).toBe(true);
    expect(ext.extensionName).toBeTruthy();
    expect(ext.description).toBeTruthy();
    expect(ext.fileTypes.length).toBeGreaterThan(0);
  }
});

test('getExtensionFolder ignores the build folder', () => {
  expect(getExtensionFolder('@tagspaces/extensions/md-editor/build')).toBe(
    'md-editor',
  );
});

describe('getCoreExtensionRows', () => {
  const core = { extensionId: '@tagspaces/extensions/a' };
  const external = {
    extensionId: '@tagspaces/extensions/b',
    extensionExternal: true,
  };
  const pro = { extensionId: '@tagspacespro/extensions/c', version: '2' };
  const teaser = [{ extensionId: '@tagspacespro/extensions/c' }];
  const rows = (extensions, hasPro, hidePro) =>
    getCoreExtensionRows(extensions, teaser, hasPro, hidePro);

  test('Pro lists the installed extensions', () => {
    expect(rows([core, external, pro], true, false)).toEqual([
      { extension: core, isTeaser: false },
      { extension: pro, isTeaser: false },
    ]);
  });

  test('Lite lists the Pro extensions as teaser', () => {
    const expected = [
      { extension: core, isTeaser: false },
      { extension: teaser[0], isTeaser: true },
    ];
    expect(rows([core, external], false, false)).toEqual(expected);
    // a development setup has the Pro extensions installed without Pro
    expect(rows([core, pro], false, false)).toEqual(expected);
  });

  test('Lite hides them together with the other Pro features', () => {
    expect(rows([core, pro], false, true)).toEqual([
      { extension: core, isTeaser: false },
    ]);
  });

  test('works before the extensions are loaded', () => {
    expect(rows(undefined, true, false)).toEqual([]);
  });
});
