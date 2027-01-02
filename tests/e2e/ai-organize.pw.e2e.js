/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */

// "Organize files with AI" against a mocked Ollama server. The dialog moves
// real files, so the tests check the files on disk.
import fse from 'fs-extra';
import pathLib from 'path';
import { armOllamaMock, disarmOllamaMock } from './ai.helpers';
import { expect, test } from './fixtures';
import {
  clickOn,
  createLocation,
  defaultLocationName,
  expectElementExist,
  expectElementSelected,
  expectFileContain,
  getGridFileSelector,
  reloadDirectory,
} from './general.helpers';
import {
  createLocalFile,
  startTestingApp,
  stopApp,
  testDataRefresh,
} from './hook';
import { openLocationMenu } from './location.helpers';
import { searchEngine } from './search.helpers';
import { clearDataStorage, closeWelcomePlaywright } from './welcome.helpers';

const FILE = 'sample.txt';
const OTHER = 'sample.md';
const TARGET = 'empty_folder';
const SUMMARY = 'e2e summary';
const TAG = 'e2etag';

const row = (name) => `[data-tid="organizeRow_${name}"]`;
const inRow = (name, tid) => `${row(name)} [data-tid=${tid}]`;
const preview =
  '[data-tid="filePreviewTID"] iframe[referrerpolicy="no-referrer"]';

const getPrompt = (body) =>
  body.messages?.[body.messages.length - 1]?.content ?? '';
const isFolderQuestion = (prompt) => prompt.includes('Folders of the location');

/** Suggests the target folder for some files and nothing for the others */
const suggestFor =
  (fileNames, seen = []) =>
  (body) => {
    const prompt = getPrompt(body);
    seen.push(prompt);
    if (isFolderQuestion(prompt)) {
      const folder = new RegExp(`^(\\d+): ${TARGET}`, 'm').exec(prompt)?.[1];
      return JSON.stringify({ folder: folder ?? '0', confidence: 'high' });
    }
    return JSON.stringify({
      summary: SUMMARY,
      tags: [TAG],
      location: []
        .concat(fileNames)
        .some((n) => prompt.includes(`Name: ${n}\n`))
        ? '1'
        : '0',
    });
  };

test.describe('TST76 - Organize files with AI [electron,_pro]', () => {
  let dataDir;
  let capture;

  const inSource = (...names) => pathLib.join(dataDir, ...names);
  const inTarget = (...names) => pathLib.join(dataDir, TARGET, ...names);
  const read = (path) => fse.readFile(path, 'utf8');
  const exists = (path) => fse.existsSync(path);

  async function openApp({ isWeb, isS3, webServerPort }, testInfo, getContent) {
    await startTestingApp(
      { isWeb, isS3, webServerPort, testInfo },
      'extconfig-ai-mock.js',
    );
    await closeWelcomePlaywright();
    await createLocation(
      { isS3, testDataDir: dataDir },
      '',
      defaultLocationName,
      true,
    );
    await expectElementExist(getGridFileSelector(FILE), true, 30000);
    capture = { tags: 0, chat: 0, requests: [], lastChatBody: null };
    await armOllamaMock(capture, undefined, getContent);
  }

  async function openDialog() {
    await clickOn('[data-tid=gridPerspectiveOrganizeFilesTID]');
    await expectElementExist('[data-tid=startOrganizingTID]', true, 10000);
  }

  /** Waits until the last file is analysed */
  async function runAnalysis() {
    await clickOn('[data-tid=startOrganizingTID]');
    await expectElementExist('[data-tid=stopOrganizingTID]', true, 5000);
    await expectElementExist('[data-tid=stopOrganizingTID]', false, 60000);
  }

  test.beforeEach(({ testDataDir }) => {
    dataDir = testDataDir;
  });

  test.afterEach(async ({ isS3, testDataDir }) => {
    await disarmOllamaMock();
    await testDataRefresh(isS3, testDataDir);
    await clearDataStorage();
    await stopApp();
  });

  test('TST7601 - Suggested folder, move with the sidecar file [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    const content = await read(inSource(FILE));
    await fse.outputJson(inSource('.ts', FILE + '.json'), {
      id: 'e2e-organize-id',
      description: 'e2e description',
    });
    const seen = [];
    await openApp(
      { isWeb, isS3, webServerPort },
      testInfo,
      suggestFor(FILE, seen),
    );
    await openDialog();
    await runAnalysis();

    await expect(global.client.locator(row(FILE))).toContainText(
      `${defaultLocationName} / ${TARGET}`,
    );
    // the description replaces the content of the file
    const question = seen.find((prompt) => prompt.includes(`Name: ${FILE}\n`));
    expect(question).toContain('e2e description');
    expect(question).not.toContain('Content:');
    // the text of a PDF is extracted
    expect(
      seen.find((prompt) => prompt.includes('Name: sample.pdf\n')),
    ).toMatch(/Content:\s*\S/);

    await clickOn(inRow(FILE, 'organizeMoveTID'));
    await expect.poll(() => exists(inTarget(FILE))).toBe(true);
    expect(exists(inSource(FILE))).toBe(false);
    expect(await read(inTarget(FILE))).toBe(content);
    await expect.poll(() => exists(inTarget('.ts', FILE + '.json'))).toBe(true);
    expect(exists(inSource('.ts', FILE + '.json'))).toBe(false);
    expect(
      (await fse.readJson(inTarget('.ts', FILE + '.json'))).description,
    ).toBe('e2e description');

    await expectElementExist(inRow(FILE, 'organizeMoveTID'), false, 5000);
    await clickOn('[data-tid=closeOrganizeFilesTID]');
    await expectElementExist(getGridFileSelector(FILE), false, 5000);
    await reloadDirectory();
    await expectElementExist(getGridFileSelector('sample.md'), true, 10000);
    await expectElementExist(getGridFileSelector(FILE), false, 3000);
  });

  test('TST7602 - Undo the last move [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    const content = await read(inSource(FILE));
    const answer = suggestFor([FILE, OTHER]);
    await openApp({ isWeb, isS3, webServerPort }, testInfo, (body) =>
      getPrompt(body).includes(`Name: ${OTHER}\n`)
        ? answer(body).replace('"high"', '"medium"')
        : answer(body),
    );
    await openDialog();
    await runAnalysis();
    await expect(
      global.client.locator('[data-tid=undoOrganizeTID]'),
    ).toBeDisabled();

    // a confident suggestion is preselected
    await expect(
      global.client.locator('[data-tid=moveSelectedTID]'),
    ).toContainText('(1)');
    await clickOn('[data-tid=moveSelectedTID]');
    await expect.poll(() => exists(inTarget(FILE))).toBe(true);
    await clickOn('[data-tid=undoOrganizeTID]');
    await expect.poll(() => exists(inSource(FILE))).toBe(true);
    expect(await read(inSource(FILE))).toBe(content);
    expect(exists(inTarget(FILE))).toBe(false);
    await expect(
      global.client.locator('[data-tid=undoOrganizeTID]'),
    ).toBeDisabled();

    // the file is back in the row and can be moved again
    await clickOn(inRow(FILE, 'organizeMoveTID'));
    await expect.poll(() => exists(inTarget(FILE))).toBe(true);
    expect(exists(inSource(FILE))).toBe(false);

    // undo never replaces a file which took the place in the meantime
    await fse.outputFile(inSource(FILE), 'new file');
    await clickOn('[data-tid=undoOrganizeTID]');
    await expect(global.client.locator(row(FILE))).toContainText(
      'A file with this name already exists there',
    );
    await expect(global.client.locator(row(FILE))).toContainText(
      'Not moved back to "' + pathLib.basename(dataDir) + '"',
    );
    expect(await read(inSource(FILE))).toBe('new file');
    expect(await read(inTarget(FILE))).toBe(content);
    // it stays in the undo list, also after another move
    await clickOn(inRow(OTHER, 'organizeMoveTID'));
    await expect.poll(() => exists(inTarget(OTHER))).toBe(true);
    await fse.remove(inSource(FILE));
    await clickOn('[data-tid=undoOrganizeTID]');
    await expect.poll(() => exists(inSource(FILE))).toBe(true);
    await expect.poll(() => exists(inSource(OTHER))).toBe(true);
    expect(await read(inSource(FILE))).toBe(content);
    expect(exists(inTarget(FILE))).toBe(false);
  });

  test('TST7603 - A file with the same name in the target is kept, the moved one unchanged [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    const content = await read(inSource(FILE));
    await createLocalFile(dataDir, FILE, 'other content', TARGET);
    await openApp({ isWeb, isS3, webServerPort }, testInfo, suggestFor(FILE));
    await openDialog();
    await runAnalysis();
    await clickOn('[data-tid=saveSummaryTID]');
    await clickOn('[data-tid=addSuggestedTagsTID]');
    await clickOn(inRow(FILE, 'organizeMoveTID'));

    await expect(global.client.locator(row(FILE))).toContainText(
      'A file with this name already exists there',
    );
    expect(await read(inSource(FILE))).toBe(content);
    expect(await read(inTarget(FILE))).toBe('other content');
    // a file which is not moved is not changed
    const names = [
      ...(await fse.readdir(dataDir)),
      ...(await fse.readdir(inSource('.ts'))),
      ...(await fse.readdir(inTarget())),
    ];
    expect(names.filter((name) => name.includes(TAG))).toEqual([]);
    expect(exists(inSource('.ts', FILE + '.json'))).toBe(false);
  });

  test('TST7604 - No match, choose the folder by hand [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    await openApp({ isWeb, isS3, webServerPort }, testInfo, suggestFor('none'));
    await openDialog();
    await runAnalysis();
    await expect(global.client.locator(row(FILE))).toContainText(
      'No good match',
    );
    await expectElementExist(inRow(FILE, 'organizeMoveTID'), false, 2000);

    await clickOn(inRow(FILE, 'organizeChangeTID'));
    // the current folder is no destination
    const confirm = global.client.locator('[data-tid=confirmDestinationTID]');
    await expect(confirm).toBeDisabled();
    await clickOn(`[data-tid=MoveTarget${TARGET}]`);
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(global.client.locator(row(FILE))).toContainText(
      `${defaultLocationName} / ${TARGET}`,
    );
    await clickOn(inRow(FILE, 'organizeMoveTID'));
    await expect.poll(() => exists(inTarget(FILE))).toBe(true);
    expect(exists(inSource(FILE))).toBe(false);
  });

  test('TST7605 - Closing the dialog ends the requests [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    const answer = suggestFor(FILE);
    await openApp({ isWeb, isS3, webServerPort }, testInfo, async (body) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      // every file gets a suggestion, so that some are preselected
      return answer(body).replace('"location":"0"', '"location":"1"');
    });
    await openDialog();
    await clickOn('[data-tid=startOrganizingTID]');
    await expect
      .poll(() => capture.chat, { timeout: 15000 })
      .toBeGreaterThan(2);
    // nothing is moved while the analysis runs
    const moveSelected = global.client.locator('[data-tid=moveSelectedTID]');
    await expect(moveSelected).toContainText(/\([1-9]/);
    await expect(moveSelected).toBeDisabled();
    await expectElementExist('[data-tid=stopOrganizingTID]', true, 1000);
    await clickOn('[data-tid=closeOrganizeFilesTID]');
    const requests = capture.chat;
    await global.client.waitForTimeout(3000);
    expect(capture.chat).toBeLessThanOrEqual(requests + 1);
  });

  test('TST7606 - The description of the location reaches the AI [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    const description = 'first line\nsecond line';
    const input =
      '[data-tid=locationDescriptionTID] textarea:not([aria-hidden])';
    const seen = [];
    await openApp(
      { isWeb, isS3, webServerPort },
      testInfo,
      suggestFor(FILE, seen),
    );
    await openLocationMenu(defaultLocationName);
    await clickOn('[data-tid=editLocation]');
    await clickOn(input);
    await global.client.keyboard.type('first line');
    await global.client.keyboard.press('Enter');
    await global.client.keyboard.type('second line');
    await clickOn('[data-tid=confirmLocationCreation]');
    await expectElementExist(input, false, 5000);
    await openLocationMenu(defaultLocationName);
    await clickOn('[data-tid=editLocation]');
    await expect(global.client.locator(input)).toHaveValue(description);
    await clickOn('[data-tid=closeCreateEditLocationTID]');

    await clickOn('[data-tid=location_' + defaultLocationName + ']');
    await expectElementExist(getGridFileSelector(FILE), true, 15000);
    await openDialog();
    await runAnalysis();
    expect(seen[0]).toContain('<description>first line second line');
  });

  test('TST7607 - Preview of the files in the list [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    await openApp({ isWeb, isS3, webServerPort }, testInfo, suggestFor(FILE));
    const before = (await fse.readdir(inSource('.ts'))).sort();
    await openDialog();
    await clickOn(inRow(FILE, 'organizePreviewTID'));
    await expectFileContain('etete&5435', 15000, preview);
    await expectElementExist(
      'iframe[referrerpolicy="no-referrer"]:not([data-preview])',
      false,
      1000,
    );

    const src = await global.client.getAttribute(preview, 'src');
    expect(src).toContain(encodeURIComponent('/' + FILE));
    await clickOn('[data-tid=previewNextTID]');
    await expect
      .poll(() => global.client.getAttribute(preview, 'src'))
      .not.toBe(src);
    await clickOn('[data-tid=previewPreviousTID]');
    await expect
      .poll(() => global.client.getAttribute(preview, 'src'))
      .toContain(encodeURIComponent('/' + FILE));

    // the preview has the suggestion too, a move shows the next file
    await global.client.keyboard.press('Escape');
    await expectElementExist(preview, false, 5000);
    await runAnalysis();
    await clickOn(inRow(FILE, 'organizePreviewTID'));
    await expectElementExist(preview, true, 15000);
    expect((await fse.readdir(inSource('.ts'))).sort()).toEqual(before);
    await clickOn('[data-tid=previewMoveTID]');
    await expect.poll(() => exists(inTarget(FILE))).toBe(true);
    await expect
      .poll(() => global.client.getAttribute(preview, 'src'))
      .not.toContain(encodeURIComponent('/' + FILE));
  });

  test('TST7608 - Save the summary and the tags of a moved file [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    const tagged = `sample[${TAG}].txt`;
    const content = await read(inSource(FILE));
    // a sidecar file without a description
    await fse.outputJson(inSource('.ts', FILE + '.json'), {
      id: 'e2e-organize-id',
      color: '#ff0000',
    });
    await openApp({ isWeb, isS3, webServerPort }, testInfo, suggestFor(FILE));
    await openDialog();
    await runAnalysis();
    await clickOn('[data-tid=saveSummaryTID]');
    await clickOn('[data-tid=addSuggestedTagsTID]');
    await clickOn(inRow(FILE, 'organizeMoveTID'));

    await expect.poll(() => exists(inTarget(tagged))).toBe(true);
    expect(await read(inTarget(tagged))).toBe(content);
    expect(exists(inSource(FILE))).toBe(false);
    expect(exists(inSource(tagged))).toBe(false);
    const sidecar = inTarget('.ts', tagged + '.json');
    await expect.poll(() => exists(sidecar)).toBe(true);
    expect(await fse.readJson(sidecar)).toMatchObject({
      id: 'e2e-organize-id',
      color: '#ff0000',
      description: SUMMARY,
    });
    // nothing of the file is left behind
    await global.client.waitForTimeout(1000);
    expect(
      (await fse.readdir(inSource('.ts'))).filter(
        (name) =>
          name === 'e2e-organize-id' || /^sample(\[.*])?\.txt\./.test(name),
      ),
    ).toEqual([]);

    // undo keeps the name with the tag and the description
    await expectElementExist(row(tagged), true, 5000);
    await clickOn('[data-tid=undoOrganizeTID]');
    await expect.poll(() => exists(inSource(tagged))).toBe(true);
    await expect
      .poll(() => exists(inSource('.ts', tagged + '.json')))
      .toBe(true);
    expect(
      (await fse.readJson(inSource('.ts', tagged + '.json'))).description,
    ).toBe(SUMMARY);
  });

  test('TST7609 - Keys pressed in the dialog do not reach the main window [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    await openApp({ isWeb, isS3, webServerPort }, testInfo, suggestFor(FILE));
    await clickOn(getGridFileSelector(FILE));
    await expectElementSelected(FILE, true, 10000);
    const deleteKey = process.platform === 'darwin' ? 'F8' : 'Delete';
    // it is always in the page, but hidden
    const deleteDialog = global.client.locator(
      '[data-tid=confirmDeleteFileDialog]',
    );
    await openDialog();
    await runAnalysis();
    // the clicked button is disabled now, the dialog takes the focus instead
    await expect
      .poll(() =>
        global.client.evaluate(() =>
          document.activeElement.classList.contains('MuiDialog-container'),
        ),
      )
      .toBe(true);
    await global.client.keyboard.press(deleteKey);
    await global.client.keyboard.press('ArrowDown');
    await global.client.waitForTimeout(1500);
    await expect(deleteDialog).toBeHidden();
    await expectElementSelected(FILE, true, 1000);

    // the same in the dialog for the destination, Escape closes only that one
    await clickOn(inRow(FILE, 'organizeChangeTID'));
    await expectElementExist('[data-tid=confirmDestinationTID]', true, 5000);
    await global.client.keyboard.press(deleteKey);
    await global.client.waitForTimeout(1000);
    await expect(deleteDialog).toBeHidden();
    await global.client.keyboard.press('Escape');
    await expectElementExist('[data-tid=confirmDestinationTID]', false, 5000);
    await expectElementExist('[data-tid=closeOrganizeFilesTID]', true, 1000);
    // Escape would lose the suggestions
    await global.client.keyboard.press('Escape');
    await global.client.waitForTimeout(1000);
    await expectElementExist('[data-tid=closeOrganizeFilesTID]', true, 1000);
    await clickOn('[data-tid=closeOrganizeFilesTID]');
    await expectElementExist('[data-tid=closeOrganizeFilesTID]', false, 5000);
    expect(exists(inSource(FILE))).toBe(true);
  });

  test('TST7610 - Stop after three failed answers in a row [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    let available = false;
    const answer = suggestFor(FILE);
    await openApp({ isWeb, isS3, webServerPort }, testInfo, (body) =>
      available ? answer(body) : undefined,
    );
    await openDialog();
    await clickOn('[data-tid=startOrganizingTID]');
    await expect
      .poll(() => global.client.locator('text="Failed"').count())
      .toBe(3);
    await expectElementExist('[data-tid=stopOrganizingTID]', false, 5000);
    expect(capture.chat).toBe(3);

    // a new start also repeats the failed files
    available = true;
    await runAnalysis();
    await expect(global.client.locator('text="Failed"')).toHaveCount(0);
    await expect(global.client.locator(row(FILE))).toContainText(TARGET);
  });

  test('TST7611 - Closing the dialog ends a move of several files [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    // sorted last, so that the first page of the grid still has the sample file
    const names = Array.from({ length: 100 }, (_, i) => `zmove${i}.txt`);
    await Promise.all(
      names.map((name) => fse.outputFile(inSource(name), 'content ' + name)),
    );
    const count = (dir) =>
      fse.readdirSync(dir).filter((name) => names.includes(name)).length;
    await openApp({ isWeb, isS3, webServerPort }, testInfo, suggestFor(names));
    await openDialog();
    await runAnalysis();
    await expect(
      global.client.locator('[data-tid=moveSelectedTID]'),
    ).toContainText('(100)');
    await clickOn('[data-tid=moveSelectedTID]');
    await expect
      .poll(() => count(inTarget()), { intervals: [20] })
      .toBeGreaterThan(1);
    await clickOn('[data-tid=closeOrganizeFilesTID]');
    await expectElementExist('[data-tid=closeOrganizeFilesTID]', false, 5000);
    // the current file is still moved
    await global.client.waitForTimeout(1000);
    const moved = count(inTarget());
    expect(moved).toBeLessThan(names.length);
    await global.client.waitForTimeout(2000);
    expect(count(inTarget())).toBe(moved);
    expect(count(inSource())).toBe(names.length - moved);
    for (const name of names) {
      const path = exists(inTarget(name)) ? inTarget(name) : inSource(name);
      expect(await read(path)).toBe('content ' + name);
    }
  });

  test('TST7612 - The reason why a file cannot be tagged and moved [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    const tagged = `sample[${TAG}].txt`;
    const sidecar = inSource('.ts', OTHER + '.json');
    const content = await read(inSource(FILE));
    await fse.outputFile(inSource(tagged), 'other content');
    await fse.outputFile(sidecar, '{ broken');
    await openApp(
      { isWeb, isS3, webServerPort },
      testInfo,
      suggestFor([FILE, OTHER]),
    );
    await openDialog();
    await runAnalysis();
    await clickOn('[data-tid=saveSummaryTID]');
    await clickOn('[data-tid=addSuggestedTagsTID]');

    await clickOn(inRow(FILE, 'organizeMoveTID'));
    await expect(global.client.locator(row(FILE))).toContainText(
      'A file with this name and the suggested tags already exists in this folder',
    );
    await clickOn(inRow(OTHER, 'organizeMoveTID'));
    await expect(global.client.locator(row(OTHER))).toContainText(
      'The metadata of this file cannot be read',
    );
    // nothing is changed
    expect(await read(inSource(FILE))).toBe(content);
    expect(await read(inSource(tagged))).toBe('other content');
    expect(exists(inSource('.ts', FILE + '.json'))).toBe(false);
    expect(exists(inSource(OTHER))).toBe(true);
    expect(await read(sidecar)).toBe('{ broken');
    expect(await fse.readdir(inTarget())).not.toContain(OTHER);
  });

  test('TST7613 - Move several files, one with a name conflict [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    const moved = [OTHER, 'sample.pdf'];
    const names = [FILE, ...moved];
    const sidecar = (name) => ({
      id: 'e2e-' + name,
      tags: [{ title: TAG, type: 'sidecar' }],
    });
    const contents = {};
    for (const name of names) {
      contents[name] = await fse.readFile(inSource(name));
      await fse.outputJson(inSource('.ts', name + '.json'), sidecar(name));
    }
    await createLocalFile(dataDir, FILE, 'other content', TARGET);

    async function expectOnDisk() {
      // the file with the conflict stays, the one in the target is kept
      expect(await fse.readFile(inSource(FILE))).toEqual(contents[FILE]);
      expect(await read(inTarget(FILE))).toBe('other content');
      expect(await fse.readJson(inSource('.ts', FILE + '.json'))).toEqual(
        sidecar(FILE),
      );
      expect(exists(inTarget('.ts', FILE + '.json'))).toBe(false);
      for (const name of moved) {
        expect(exists(inSource(name))).toBe(false);
        expect(await fse.readFile(inTarget(name))).toEqual(contents[name]);
        expect(exists(inSource('.ts', name + '.json'))).toBe(false);
        expect(
          await fse.readJson(inTarget('.ts', name + '.json')),
        ).toMatchObject(sidecar(name));
      }
    }

    await openApp({ isWeb, isS3, webServerPort }, testInfo, suggestFor(names));
    await openDialog();
    await runAnalysis();
    await expect(
      global.client.locator('[data-tid=moveSelectedTID]'),
    ).toContainText(`(${names.length})`);
    await clickOn('[data-tid=moveSelectedTID]');

    for (const name of moved) {
      await expect
        .poll(() => exists(inTarget('.ts', name + '.json')))
        .toBe(true);
      await expectElementExist(inRow(name, 'organizeMoveTID'), false, 5000);
    }
    // the conflict is shown for its row only
    const conflict = 'A file with this name already exists there';
    await expect(global.client.locator(row(FILE))).toContainText(conflict);
    await expect(global.client.getByText(conflict)).toHaveCount(1);
    await expectOnDisk();

    await global.client.reload();
    await clickOn('[data-tid=location_' + defaultLocationName + ']');
    await expectElementExist(getGridFileSelector(FILE), true, 30000);
    for (const name of moved) {
      await expectElementExist(getGridFileSelector(name), false, 3000);
    }
    await expectOnDisk();
  });

  test('TST7614 - Undo at once moves the revisions back too [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    const id = 'e2e-revision-id';
    const content = await read(inSource(FILE));
    const sidecar = ['.ts', FILE + '.json'];
    const revision = ['.ts', id, '1000000000001.txt'];
    await fse.outputJson(inSource(...sidecar), { id });
    await fse.outputFile(inSource(...revision), 'old content');
    await openApp({ isWeb, isS3, webServerPort }, testInfo, suggestFor(FILE));
    await openDialog();
    await runAnalysis();

    const undo = global.client.locator('[data-tid=undoOrganizeTID]');
    await clickOn(inRow(FILE, 'organizeMoveTID'));
    // enabled as soon as the move is done
    await undo.click();
    await expectElementExist(inRow(FILE, 'organizeMoveTID'), true, 15000);
    await expect(undo).toBeDisabled();

    expect(await read(inSource(FILE))).toBe(content);
    expect((await fse.readJson(inSource(...sidecar))).id).toBe(id);
    expect(await read(inSource(...revision))).toBe('old content');
    expect(exists(inTarget(FILE))).toBe(false);
    expect(exists(inTarget(...sidecar))).toBe(false);
    expect(exists(inTarget('.ts', id))).toBe(false);
  });

  test('TST7615 - The search follows a move to another location [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    const moved = 'e2efind_a.txt';
    // it stays, so that the results show when the search is done
    const kept = 'e2efind_b.txt';
    const otherName = 'e2eother';
    const otherDir = pathLib.join(dataDir, '..', otherName);
    await fse.outputFile(inSource(moved), 'moved');
    await fse.outputFile(inSource(kept), 'kept');
    await fse.emptyDir(otherDir);
    const isIndexed = async () =>
      (await read(inSource('.ts', 'tsi.json'))).includes(moved);

    // the title of the results, it has their number
    const title = (count = '\\d+') =>
      global.client
        .getByText(new RegExp(`^${count} results? for .e2efind`))
        .first();

    async function search(results) {
      await clickOn('[data-tid=toggleSearch]');
      await global.client.fill('#textQuery', '');
      await searchEngine('e2efind');
      await expect(title(results)).toBeVisible({ timeout: 15000 });
    }

    async function closeSearch() {
      // the panel closes with the search, the location shows the folder again
      await expectElementExist('[data-tid=closeSearchTID]', false, 5000);
      await clickOn('[data-tid=location_' + defaultLocationName + ']');
      await expect(title()).toBeHidden();
      await expectElementExist(getGridFileSelector(FILE), true, 15000);
    }

    async function moveToOtherLocation() {
      await openDialog();
      await runAnalysis();
      await clickOn(inRow(moved, 'organizeChangeTID'));
      await clickOn('[data-tid=folderBrowserLocationPicker]');
      await clickOn(`[data-tid=folderBrowserLocationItem_${otherName}]`);
      await clickOn('[data-tid=confirmDestinationTID]');
      await clickOn(inRow(moved, 'organizeMoveTID'));
      await expect.poll(() => exists(pathLib.join(otherDir, moved))).toBe(true);
    }

    try {
      await openApp(
        { isWeb, isS3, webServerPort },
        testInfo,
        suggestFor('none'),
      );
      await createLocation(
        { isS3, testDataDir: otherDir },
        '',
        otherName,
        false,
        false,
        null,
      );
      await clickOn('[data-tid=location_' + defaultLocationName + ']');
      await expectElementExist(getGridFileSelector(FILE), true, 30000);

      // the index exists before the move
      await search(2);
      await expectElementExist(getGridFileSelector(moved), true, 5000);
      await closeSearch();

      await moveToOtherLocation();
      await expect.poll(isIndexed).toBe(false);
      await clickOn('[data-tid=undoOrganizeTID]');
      await expect.poll(() => exists(inSource(moved))).toBe(true);
      await expect.poll(isIndexed).toBe(true);
      await clickOn('[data-tid=closeOrganizeFilesTID]');
      await search(2);
      await expectElementExist(getGridFileSelector(moved), true, 5000);
      await closeSearch();

      await moveToOtherLocation();
      await expect.poll(isIndexed).toBe(false);
      await clickOn('[data-tid=closeOrganizeFilesTID]');
      await search(1);
      await expectElementExist(getGridFileSelector(kept), true, 5000);
      await expectElementExist(getGridFileSelector(moved), false, 3000);
    } finally {
      await fse.remove(otherDir);
    }
  });

  test('TST7616 - Only the selected files are organized [electron,_pro]', async ({
    isWeb,
    isS3,
    webServerPort,
  }, testInfo) => {
    const seen = [];
    await openApp(
      { isWeb, isS3, webServerPort },
      testInfo,
      suggestFor([FILE, OTHER], seen),
    );
    const rows = global.client.locator('[data-tid^="organizeRow_"]');
    const progress = global.client.locator('[data-tid=organizeProgressTID]');
    await openDialog();
    await expect(progress).not.toContainText('Selected files');
    await expect(rows.nth(2)).toBeVisible();
    await clickOn('[data-tid=closeOrganizeFilesTID]');
    await expectElementExist('[data-tid=closeOrganizeFilesTID]', false, 5000);

    // shortly after the start a click is rarely lost
    await expect(async () => {
      await clickOn(getGridFileSelector(FILE));
      await expectElementSelected(FILE, true, 3000);
    }).toPass({ timeout: 15000 });
    await global.client
      .locator(getGridFileSelector(OTHER))
      .click({ modifiers: ['ControlOrMeta'] });
    await expectElementSelected(OTHER, true, 10000);
    await expectElementSelected(FILE, true, 1000);

    await openDialog();
    await expect(progress).toHaveText('Selected files: 0/2');
    await expect(rows).toHaveCount(2);
    await runAnalysis();
    await expect(progress).toHaveText('Selected files: 2/2');
    // the other files are not sent to the AI
    const names = seen.map((prompt) => /Name: (.*)\n/.exec(prompt)?.[1]);
    expect([...new Set(names)].sort()).toEqual([OTHER, FILE]);
    await clickOn('[data-tid=moveSelectedTID]');
    await expect.poll(() => exists(inTarget(FILE))).toBe(true);
    await expect.poll(() => exists(inTarget(OTHER))).toBe(true);
    expect(exists(inSource(FILE))).toBe(false);
    expect(exists(inSource(OTHER))).toBe(false);
    expect(exists(inSource('sample.pdf'))).toBe(true);
    await clickOn('[data-tid=closeOrganizeFilesTID]');
    await expectElementExist('[data-tid=closeOrganizeFilesTID]', false, 5000);

    // the moved files are gone, so all files of the folder are taken again
    await openDialog();
    await expect(progress).not.toContainText('Selected files');
    await expect(rows.nth(2)).toBeVisible();
  });
});
