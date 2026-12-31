/* Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved. */
import fs from 'fs';
import fse from 'fs-extra';
import os from 'os';
import pathLib from 'path';
import {
  createDir,
  deleteFile,
  refreshS3testData,
  uploadFile,
} from '../s3rver/S3DataRefresh';

const windowWidth = 1400;
const windowHeight = 800;

// Spectron API https://github.com/electron/spectron
// Webdriver.io http://webdriver.io/api.html

export const delay = (time) =>
  new Promise((resolve) => setTimeout(resolve, time));

/**
 * Returns a random integer between min (inclusive) and max (inclusive)
 * Using Math.round() will give you a non-uniform distribution!
 */
export const getRandomInt = (min, max) =>
  Math.floor(Math.random() * (max - min + 1)) + min;

export function writeFile(filePath, fileContent) {
  fse.writeFileSync(filePath, fileContent);
}
export function checkFileExist(filePath) {
  return fse.existsSync(filePath);
}
// use this pause only for visual debuging on places where you want to see the result after a given operation
// global.msDebugPause = 0;

// the default timeout before starting every test
// global.msPause = 3000;

/**
 * https://github.com/microsoft/playwright/issues/18041
 * lsof -i :49352
 * pid: number
 * Returns: boolean true if the process was started by playwright.
 */
/*export const wasProcessStartedByPlaywright = (pid) => {
  // get parent tree
  const tree = execSync(`pstree -s -h -p -t -c -p ${pid}`)
    .toString()
    .trim();

  // check if any of the parents has a command that contains the string "playwright"
  const hasPlaywright = tree.includes('playwright');

  console.log(`Process ${pid} was started by Playwright: ${hasPlaywright}`);

  return hasPlaywright;
};*/

export async function clearLocalStorage(isWeb) {
  /*if (!(await clearStorage())) {
    // TODO session is not implemented https://github.com/electron-userland/spectron/issues/117
    // await global.app.webContents.session.clearStorageData();
    global.app.webContents.reload();
  }*/
  if (isWeb) {
    const windowHandle = await global.client.evaluateHandle(() => window);
    const title = await global.client.evaluateHandle(() => document.title);
    windowHandle.history.pushState('', title, windowHandle.location.pathname);
  } else {
    await global.app.webContents.executeJavaScript(
      "window.history.pushState('', document.title, window.location.pathname);localStorage.clear()",
    );
    global.app.webContents.reload();
  }
  // browser.clearLocalStorage();
  // global.app.client.localStorage('DELETE');
  // global.app.client.reload(false);
}

export async function copyExtConfig(
  { isWeb, isS3, testDataDir },
  extconfig = 'extconfig-with-welcome.js',
) {
  let srcDir;
  if (isWeb) {
    srcDir = pathLib.join(
      __dirname,
      '..',
      '..',
      'scripts',
      'web' + (isS3 ? 's3' : '') + extconfig,
    );

    if (!fse.existsSync(srcDir)) {
      srcDir = pathLib.join(
        __dirname,
        '..',
        '..',
        'scripts',
        (isS3 ? 's3' : '') + extconfig,
      );
    }
    if (!fse.existsSync(srcDir)) {
      srcDir = pathLib.join(__dirname, '..', '..', 'scripts', extconfig);
    }
  } else {
    srcDir = pathLib.join(
      __dirname,
      '..',
      '..',
      'scripts',
      (isS3 ? 's3' : '') + extconfig,
    );
    if (!fse.existsSync(srcDir)) {
      srcDir = pathLib.join(__dirname, '..', '..', 'scripts', extconfig);
    }
  }
  const destDir = pathLib.join(
    __dirname,
    '..',
    '..',
    isWeb ? 'web' : 'release/app/dist/renderer',
    'extconfig.js',
  );
  await fse.copy(srcDir, destDir);
  if (testDataDir) {
    await searchAndReplaceInFile(destDir, 'testdata-tmp', testDataDir);
  }
}

async function searchAndReplaceInFile(filePath, searchValue, replaceValue) {
  try {
    // 1. Read file as UTF‑8 text
    let content = await fse.readFile(filePath, 'utf8');

    // 2. Replace: if searchValue is a string, only first occurrence;
    //    use RegExp with global flag to replace all occurrences
    const updated = content.replace(
      typeof searchValue === 'string'
        ? new RegExp(searchValue, 'g')
        : searchValue, // assume user passed a RegExp
      replaceValue,
    );

    // 3. Write it back
    await fse.writeFile(filePath, updated, 'utf8');

    // console.log(`✓ Updated ${filePath}`);
  } catch (err) {
    console.error(`✗ Error processing file:`, err);
  }
}

export async function removeExtConfig(isWeb) {
  //if (!isWeb) {
  await fse.remove(
    pathLib.join(
      __dirname,
      '..',
      '..',
      isWeb ? 'web' : 'release/app/dist/renderer',
      'extconfig.js',
    ),
  );
  //  }
}

const waitForMainMessage = (electronApp, messageId) => {
  return electronApp.evaluate(({ ipcMain }, messageId) => {
    return new Promise((resolve) => {
      ipcMain.once(messageId, () => resolve());
    });
  }, messageId);
};

const waitForAppLoaded = async (electronApp) => {
  await waitForMainMessage(electronApp, 'startup-finished');
};

export async function startTestingApp(
  { isWeb, isS3, webServerPort, testInfo },
  extconfig,
) {
  if (extconfig) {
    await copyExtConfig(
      { isWeb, isS3, testDataDir: `testdata-${testInfo.workerIndex}` },
      extconfig,
    );
  } else {
    await removeExtConfig(isWeb);
  }
  // With the cache a file is requested again with If-None-Match, and S3Proxy 3
  // does not close a file it answers with 304. Windows does not replace open
  // files, so the next save of that file would fail.
  const disableHttpCache = isS3;
  const chromeDriverArgs = [
    // '--disable-gpu',
    '--disable-infobars',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-extensions',
    '--window-size=' + windowWidth + ',' + windowHeight,
  ];
  if (process.env.HEADLESS_MODE === 'true') {
    chromeDriverArgs.push('--headless');
  }

  if (isWeb) {
    const { webkit, chromium } = require('playwright-core');
    global.app = await chromium.launch({
      headless: process.env.HEADLESS_MODE === 'true',
      slowMo: 50,
    }); //browser

    global.context = await global.app.newContext({
      viewport: { width: windowWidth, height: windowHeight },
    });

    global.client = await global.context.newPage(); //page
    if (disableHttpCache) {
      const session = await global.context.newCDPSession(global.client);
      await session.send('Network.enable');
      await session.send('Network.setCacheDisabled', { cacheDisabled: true });
    }
    await global.client.goto('http://localhost:' + webServerPort);
    // await global.client.screenshot({ path: `example.png` });
    // await global.client.close();
  } else {
    //if (global.isPlaywright) {
    const { _electron: electron } = require('@playwright/test');
    // 1. Create a unique temporary directory for user data
    const userDataDir = fse.mkdtempSync(
      pathLib.join(os.tmpdir(), `electron-user-data-${testInfo.workerIndex}`),
    ); // :contentReference[oaicite:1]{index=1}

    // Launch Electron app.
    global.app = await electron.launch({
      args: [
        pathLib.join(
          __dirname,
          '..',
          '..',
          'release',
          'app',
          'dist',
          'main',
          'main.js',
        ),
        `--user-data-dir=${userDataDir}`,
        '--integration-testing',
        '--no-sandbox',
        '--whitelisted-ips',
        // '--enable-logging', // after enabling cmd windows appears in Windows
        '--ignore-certificate-errors',
        '--ignore-ssl-errors',
        '--disable-dev-shm-usage',
        ...(disableHttpCache ? ['--disable-http-cache'] : []),
      ],
      bypassCSP: true,
      env: {
        // ...process.env,     // Preserve existing environment variables
        ELECTRON_ENABLE_LOGGING: true,
        ELECTRON_ENABLE_STACK_DUMPING: true,
        // Set it to keep using the computer while the tests are running
        ...(process.env.E2E_NO_FOCUS && {
          E2E_NO_FOCUS: process.env.E2E_NO_FOCUS,
        }),
        // NODE_ENV: 'test'
      },
    });
    const startupPromise = waitForAppLoaded(global.app);
    const appPath = await global.app.evaluate(async ({ app }) => {
      // This runs in the main Electron process, parameter here is always
      // the result of the require('electron') in the main app script.
      return app.getAppPath();
    });
    console.log('appPath:' + appPath);
    global.app.on('console', (msg) => {
      console.log(`[Electron Main] ${msg.type()}: ${msg.text()}`);
    });
    /* const mainProcess =  global.app.process();

    // 3. Pipe its stdout / stderr to your Playwright test’s console
    mainProcess.stdout.on("data", (chunk) => {
      // chunk is a Buffer; convert to string
      const text = chunk.toString("utf-8").trim();
      if (text)
        console.log(`[main stdout] ${text}`);
    });*/
    /* mainProcess.stderr.on("data", (chunk) => {
      const text = chunk.toString("utf-8").trim();
      if (text)
        console.error(`[main stderr] ${text}`);
    });*/

    // Get the Electron context.
    global.context = await global.app.context();
    await global.app.waitForEvent('window');
    // Get the first window that the app opens, wait if necessary.
    global.client = await global.app.firstWindow();
    // global.session = await global.client.context().newCDPSession(global.client);
    // Move to second display if available, then resize
    await global.app.evaluate(
      async ({ BrowserWindow, screen }, { w, h }) => {
        const win = BrowserWindow.getAllWindows()[0];
        if (!win) return;
        const displays = screen.getAllDisplays();
        const primaryId = screen.getPrimaryDisplay().id;
        const secondary = displays.find((d) => d.id !== primaryId);
        if (secondary) {
          const { x, y, width, height } = secondary.workArea;
          // Center the window on the secondary display
          const posX = x + Math.round((width - w) / 2);
          const posY = y + Math.round((height - h) / 2);
          win.setBounds({ x: posX, y: posY, width: w, height: h });
        } else {
          win.setSize(w, h);
          win.center();
        }
      },
      { w: windowWidth, h: windowHeight },
    );
    // Setting the viewport size helps keep test environments consistent.
    await global.client.setViewportSize({ width: windowWidth, height: windowHeight });
    await global.client.waitForLoadState('load'); //'domcontentloaded'); //'networkidle');

    if (process.env.SHOW_CONSOLE) {
      // Direct Electron console to Node terminal.
      global.client.on('console', console.debug);
    }
    await startupPromise;
  }
}

export async function stopApp(isWeb) {
  if (isWeb) {
    await global.context.close();
    // await global.client.closeWindow();
  } else if (global.app) {
    // global.isPlaywright &&
    await global.app.close();
  }
}

export async function testDataRefresh(isS3, testDataDir) {
  if (isS3) {
    //console.log('testDataDir:'+testDataDir);
    await refreshS3testData(testDataDir);
  } else {
    const src = pathLib.join(
      __dirname,
      '..',
      'testdata',
      'file-structure',
      'supported-filestypes',
    );
    // The running Electron app's indexer/watcher keeps recreating directories
    // (testDataDir or its .ts metafolder) between our rm and copy. Node's
    // fs.cp is NOT actually race-safe here: its internal recursive mkdir
    // throws EEXIST/ENOTEMPTY when a destination dir reappears mid-copy
    // (despite { force: true }, which only governs file overwrite). When the
    // app is actively indexing, this fails every Playwright retry too — so we
    // retry the whole rm+cp sequence (a fresh rm re-closes the race window)
    // and only rethrow once attempts are exhausted.
    const transientCodes = ['EEXIST', 'ENOTEMPTY', 'EBUSY', 'EPERM'];
    const maxAttempts = 6;
    for (let attempt = 1; ; attempt++) {
      try {
        await fse.rm(testDataDir, {
          recursive: true,
          force: true,
          maxRetries: 5, // retry on EBUSY/EMFILE/ENFILE
          retryDelay: 100, // optional back‑off in ms
        });
        await fs.promises.cp(src, testDataDir, {
          recursive: true,
          force: true,
        });
        break;
      } catch (err) {
        if (
          attempt >= maxAttempts ||
          !transientCodes.includes(err && err.code)
        ) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
      }
    }
  }
}

/*export async function deleteTestData() {
  const testDataDir = pathLib.join(
    __dirname,
    '..',
    'testdata-tmp',
    'file-structure',
    'supported-filestypes',
  );
  await fse.rm(testDataDir, {
    recursive: true,
    force: true,
    maxRetries: 5, // retry on EBUSY/EMFILE/ENFILE
    retryDelay: 100, // optional back‑off in ms
  });
  // await fse.emptyDir(testDataDir);
}*/

export async function createFileS3(
  fileName = 'empty_file.html',
  fileContent = '',
  rootFolder = 'empty_folder',
) {
  const filePath = pathLib.join(
    __dirname,
    '..',
    'testdata',
    'file-structure',
    'supported-filestypes',
    rootFolder,
    fileName,
  );
  await uploadFile(filePath, fileContent); //test content');
}

/** Deletes a file without the app, as another device or program would do */
export async function removeFile({ isS3, testDataDir }, fileName, rootFolder) {
  if (isS3) {
    await deleteFile(
      pathLib.join(
        __dirname,
        '..',
        'testdata',
        'file-structure',
        'supported-filestypes',
        rootFolder,
        fileName,
      ),
    );
  } else {
    await fse.remove(pathLib.join(testDataDir, rootFolder, fileName));
  }
}

export async function createLocalFile(
  testDataDir,
  fileName = 'empty_file.html',
  fileContent = undefined,
  rootFolder = 'empty_folder',
) {
  const filePath = pathLib.join(testDataDir, rootFolder, fileName);
  try {
    if (fileContent) {
      await fse.outputFile(filePath, fileContent);
      console.log('file override:' + filePath);
    } else {
      await fse.createFile(filePath);
      console.log('Empty file created!');
    }
  } catch (err) {
    console.error(err);
  }
}

export async function createLocalFolder(
  testDataDir,
  folderName = 'empty_local_folder',
  rootFolder = 'empty_folder',
) {
  const folderPath = pathLib.join(testDataDir, rootFolder, folderName);
  try {
    await fse.mkdir(folderPath);
    console.log('Folder created! ' + folderPath);
  } catch (err) {
    console.error(err);
  }
}

export async function createFolderS3(
  folderName = 'empty_local_folder',
  rootFolder = 'empty_folder',
) {
  const folderPath = (rootFolder ? rootFolder + '/' : '') + folderName; //pathLib.join(rootFolder, folderName);

  try {
    await createDir(folderPath);
    console.log('Folder created! ' + folderPath);
  } catch (err) {
    console.error(err);
  }
}
