/* eslint import/prefer-default-export: off */
import { URL } from 'url';
import path from 'path';
import { BrowserWindow } from 'electron';
import { callWorker, isWorkerAttached, pingWorker } from './wsClient';

export function resolveHtmlPath(htmlFileName: string) {
  if (process.env.NODE_ENV === 'development') {
    const port = process.env.PORT || 1212;
    const url = new URL(`http://localhost:${port}`);
    url.pathname = htmlFileName;
    return url.href;
  }
  return `file://${path.resolve(__dirname, '../renderer/', htmlFileName)}`;
}

/**
 * Translate the endpoint string the renderer uses into a worker operation.
 *
 * The renderer still speaks in paths ('/indexer', '/thumb-gen?pdfContent=true')
 * because that is what its call sites and the IPC allowlist in mainEvents.ts
 * are written against. There is no HTTP behind them any more: the request goes
 * over the worker's message port. Returns undefined for anything unrecognised.
 */
// The worker used to parse the renderer's JSON itself and carried both of
// these guards there. Now that the parse happens here, the guards come along:
// dropping one silently when the code moved would have been a quiet regression.

// Worker payloads are path lists and config objects. The old HTTP transport
// capped the request body at 1 MB; keep an equivalent ceiling so a runaway (or
// compromised) renderer cannot make the main process parse an unbounded string.
const MAX_WORKER_PAYLOAD_BYTES = 2 * 1024 * 1024;

/** JSON.parse that drops prototype-polluting keys. */
function safeJsonParse(jsonString: string): any {
  return JSON.parse(jsonString, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  });
}

function toWorkerCall(
  endpoint: string,
  payload: string,
): { op: string; params: any } | undefined {
  const url = new URL(endpoint, 'http://127.0.0.1');
  if (
    payload &&
    Buffer.byteLength(payload, 'utf8') > MAX_WORKER_PAYLOAD_BYTES
  ) {
    throw new Error('worker payload too large');
  }
  const body = payload ? safeJsonParse(payload) : undefined;

  if (url.pathname === '/indexer') {
    return { op: 'indexer', params: body };
  }
  if (url.pathname === '/thumb-gen') {
    return {
      op: 'thumbGen',
      params: {
        paths: body,
        pdf: url.searchParams.has('pdf') ? url.searchParams.get('pdf') : false,
        pdfContent: url.searchParams.has('pdfContent')
          ? url.searchParams.get('pdfContent')
          : false,
      },
    };
  }
  return undefined;
}

/**
 * Run a worker operation, addressed by the endpoint string the renderer uses.
 *
 * @param payload JSON string — the operation's arguments
 * @param endpoint '/indexer' or '/thumb-gen' (with optional query parameters)
 * @param signal cancels the operation inside the worker too
 */
export function postRequest(payload, endpoint, signal = undefined) {
  if (!isWorkerAttached()) {
    return Promise.reject(new Error('no Worker Available!'));
  }
  let call;
  try {
    call = toWorkerCall(endpoint, payload);
  } catch (e) {
    return Promise.reject(new Error(`malformed worker payload: ${e.message}`));
  }
  if (!call) {
    return Promise.reject(new Error(`unknown worker endpoint: ${endpoint}`));
  }
  return callWorker(call.op, call.params, signal);
}

/**
 * Probe whether the worker process is up and answering.
 *
 * Checks the message loop rather than just process liveness, since a forked
 * process that never got as far as registering its handler is of no use.
 */
export function isWorkerAvailable(): Promise<boolean> {
  return pingWorker();
}

export function newProgress(key, total) {
  return {
    loaded: 0,
    total: total,
    key,
  };
}
export function getOnProgress(key, progress) {
  const controller = new AbortController();
  const signal = controller.signal;

  progress[key].abort = () => {
    controller.abort();
    //reject(new Error('Promise aborted'));
  };
  signal.addEventListener('abort', progress[key].abort);
  const onProgress = (newProgress, abortFunc, fileName) => {
    signal.removeEventListener('abort', progress[key].abort);
    progress[key].abort = () => {
      if (abortFunc) {
        abortFunc();
      }
      controller.abort();
      //reject(new Error('Promise aborted'));
    };
    signal.addEventListener('abort', progress[key].abort);
    try {
      const mainWindow = BrowserWindow.getFocusedWindow();
      mainWindow.webContents.send('progress', fileName, newProgress);
    } catch (ex) {
      console.error(ex);
    }
  };
  return onProgress;
}

export function stringifyMaxDepth(obj, depth = 1) {
  // recursion limited by depth arg
  if (!obj || typeof obj !== 'object') return JSON.stringify(obj);

  let curDepthResult = '"<?>"'; // too deep
  if (depth > 0) {
    curDepthResult = Object.keys(obj)
      .map((key) => {
        let val = stringifyMaxDepth(obj[key], depth - 1);
        if (val === undefined) val = 'null';
        return `"${key}": ${val}`;
      })
      .join(', ');
    curDepthResult = `{${curDepthResult}}`;
  }

  return JSON.stringify(JSON.parse(curDepthResult));
}
