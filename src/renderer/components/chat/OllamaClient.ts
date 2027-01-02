/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2024-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 *
 */

/**
 * Client for Ollama's native REST API (`/api/*`), written against `fetch`.
 * It replaces the `ollama` npm SDK, which was a thin wrapper around the same
 * calls. Unlike the OpenAI-compatible `/v1` endpoint, the native API offers
 * model download with progress, model deletion, load/unload via `keep_alive`,
 * and model size/date in the model list — all used by the UI.
 *
 * Streamed responses (`/api/chat` with `stream: true`, `/api/pull`) are
 * newline-delimited JSON: one object per line.
 */
import { aiFetch } from '-/components/chat/aiFetch';
import {
  AIProvider,
  ChatMode,
  ChatRequest,
  ModelResponse,
} from '-/components/chat/ChatTypes';

const DEFAULT_PORT = '11434';

/**
 * Normalize a user-entered Ollama address exactly as the ollama-js SDK did,
 * so addresses saved while the app used the SDK keep working:
 *   localhost            → http://localhost:11434
 *   :11434               → http://127.0.0.1:11434
 *   http://host          → http://host:80
 *   https://host/prefix/ → https://host:443/prefix
 * Throws on an address `URL` cannot parse.
 */
export function formatOllamaHost(host: string): string {
  let h = host.trim();
  let isExplicitProtocol = h.includes('://');
  if (h.startsWith(':')) {
    h = `http://127.0.0.1${h}`;
    isExplicitProtocol = true;
  }
  if (!isExplicitProtocol) {
    h = `http://${h}`;
  }
  const url = new URL(h);
  let { port } = url;
  if (!port) {
    if (!isExplicitProtocol) {
      port = DEFAULT_PORT;
    } else {
      port = url.protocol === 'https:' ? '443' : '80';
    }
  }
  const formatted = `${url.protocol}//${url.hostname}:${port}${url.pathname}`;
  return formatted.endsWith('/') ? formatted.slice(0, -1) : formatted;
}

/**
 * Send a request and throw with the server's message on a non-2xx status.
 * Ollama reports failures as `{ "error": "..." }`.
 */
async function ollamaFetch(
  host: string,
  path: string,
  init: { method: string; body?: string; signal?: AbortSignal },
): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await aiFetch(formatOllamaHost(host) + path, {
    ...init,
    headers,
  });
  if (!response.ok) {
    let message = `Error ${response.status}: ${response.statusText}`;
    const text = await response.text().catch(() => '');
    if (text) {
      try {
        message = JSON.parse(text).error || text;
      } catch (e) {
        message = text;
      }
    }
    throw new Error(message);
  }
  return response;
}

function parseJsonLine(line: string): any {
  if (!line.trim()) {
    return undefined;
  }
  try {
    return JSON.parse(line);
  } catch (e) {
    console.warn('Ollama: invalid JSON line', line);
    return undefined;
  }
}

/**
 * Read a newline-delimited JSON response, passing each object to `onPart`.
 * Resolves after the final `done: true` / `status: "success"` object. Throws
 * on an `{ error }` line (e.g. a download failing halfway) and when the stream
 * ends without that final object, which means the connection was cut.
 */
async function readJsonStream(
  response: Response,
  onPart: (part: any) => void,
): Promise<void> {
  if (!response.body) {
    throw new Error('Missing body');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  // true when the line was the stream's final object
  const handleLine = (line: string): boolean => {
    const part = parseJsonLine(line);
    if (part === undefined) {
      return false;
    }
    if (part.error) {
      throw new Error(part.error);
    }
    onPart(part);
    return !!(part.done || part.status === 'success');
  };
  try {
    // eslint-disable-next-line no-constant-condition
    while (true) {
      // chunks must be read one after another
      // eslint-disable-next-line no-await-in-loop
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      // keep the last (possibly partial) line in the buffer
      buffer = lines.pop() || '';
      if (lines.some(handleLine)) {
        return;
      }
    }
    buffer += decoder.decode();
    if (handleLine(buffer)) {
      return;
    }
    throw new Error('Did not receive done or success response in stream.');
  } finally {
    // stop the download if we leave early (error line, final object)
    reader.cancel().catch(() => {});
  }
}

/** List installed models via `GET /api/tags`. Undefined if unreachable. */
export async function getOllamaModels(host: string): Promise<ModelResponse[]> {
  if (host) {
    try {
      const response = await ollamaFetch(host, '/api/tags', { method: 'GET' });
      const json = await response.json();
      if (json) {
        return json.models;
      }
    } catch (e) {
      console.log('getOllamaModels', e);
    }
  }
  return undefined;
}

/** Delete an installed model via `DELETE /api/delete`. Throws on failure. */
export async function deleteOllamaModel(
  host: string,
  model: string,
): Promise<string> {
  if (host) {
    // `name` is the older field, `model` the current one; send both so any
    // Ollama version accepts the request.
    await ollamaFetch(host, '/api/delete', {
      method: 'DELETE',
      body: JSON.stringify({ model, name: model }),
    });
    return 'success';
  }
  return '';
}

/**
 * Download a model via `POST /api/pull`, reporting progress for each layer
 * whenever its whole-percent value changes. Throws on failure.
 */
export async function pullOllamaModel(
  host: string,
  model: string,
  progress: (part: any) => void,
  signal?: AbortSignal,
): Promise<boolean> {
  if (host) {
    const response = await ollamaFetch(host, '/api/pull', {
      method: 'POST',
      body: JSON.stringify({ model, name: model, stream: true }),
      signal,
    });
    let lastPercents = 0;
    await readJsonStream(response, (part) => {
      if (part.digest) {
        let percent = 0;
        if (part.completed && part.total) {
          percent = Math.round((part.completed / part.total) * 100);
        }
        if (lastPercents !== percent) {
          progress({ ...part, model });
          lastPercents = percent;
        }
      } else {
        console.log(part.status);
      }
    });
    return true;
  }
  return false;
}

/**
 * The `think` part of a chat request. Ollama lets thinking models (qwen3, …)
 * reason when `think` is omitted, which can take minutes on a slow computer
 * while the app shows only the final answer. So it is turned off for generated
 * descriptions, summaries and tags, unless enabled for the provider. The chat
 * keeps the default of the model.
 *
 * Never returns `think: true`: Ollama answers it with HTTP 400 for models that
 * cannot think, while `false` is accepted by all of them.
 */
export function getThinkOption(
  provider: AIProvider,
  mode: ChatMode,
): Pick<ChatRequest, 'think'> {
  const isGeneration =
    mode === 'tags' ||
    mode === 'description' ||
    mode === 'summary' ||
    mode === 'organize';
  return isGeneration && !provider?.thinking ? { think: false } : {};
}

/**
 * Send a chat request via `POST /api/chat`. With `msg.stream` each content
 * chunk goes to `chatMessageHandler` and undefined is returned; otherwise the
 * full answer is returned. Errors are logged and yield undefined.
 *
 * `signal` applies to streamed requests only, matching the old SDK's
 * `abort()`: a cancel stops a running stream but lets a non-streamed request
 * (tag/description generation) finish.
 */
export async function newOllamaMessage(
  host: string,
  msg: ChatRequest,
  chatMessageHandler?: (msgContent: string) => void,
  signal?: AbortSignal,
): Promise<string | undefined> {
  if (!host) {
    return undefined;
  }
  // Ollama streams when `stream` is omitted, so always send it explicitly.
  const stream = !!msg.stream;
  try {
    const response = await ollamaFetch(host, '/api/chat', {
      method: 'POST',
      body: JSON.stringify({ ...msg, stream }),
      ...(stream && { signal }),
    });
    if (stream) {
      await readJsonStream(response, (part) => {
        // Pass empty chunks on too (as the SDK did): the handler also flags
        // "typing", and thinking models stream empty content for a while.
        const content = part.message?.content;
        if (typeof content === 'string' && chatMessageHandler) {
          chatMessageHandler(content);
        }
      });
      return undefined;
    }
    const json = await response.json();
    return json?.message?.content;
  } catch (e) {
    if ((e as any)?.name !== 'AbortError') {
      console.error('newOllamaMessage error', e);
    }
  }
  return undefined;
}
