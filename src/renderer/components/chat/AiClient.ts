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
 * Engine-agnostic AI client used by ChatProvider. It hides the difference
 * between Ollama's native API (`engine: 'ollama'`) and any OpenAI-compatible
 * server (`engine: 'openai-compatible'` — LM Studio, llama.cpp, vLLM, …).
 *
 * `pull`/`delete` are Ollama-only and therefore optional; OpenAI-compatible
 * servers manage their models externally, so those members are undefined and
 * the UI hides the corresponding controls.
 */
import {
  AIProvider,
  ChatRequest,
  ModelResponse,
} from '-/components/chat/ChatTypes';
import {
  deleteOllamaModel,
  formatOllamaHost,
  getOllamaModels,
  newOllamaMessage,
  pullOllamaModel,
} from '-/components/chat/OllamaClient';
import {
  getOpenAIModels,
  newOpenAIMessage,
} from '-/components/chat/OpenAIClient';

export interface AiClient {
  engine: AIProvider['engine'];
  list: () => Promise<ModelResponse[]>;
  chat: (
    msg: ChatRequest,
    chatMessageHandler?: (msgContent: string) => void,
  ) => Promise<string | undefined>;
  abort: () => void;
  /** Ollama-only: download a model with progress. Undefined elsewhere. */
  pull?: (model: string, progress: (part: any) => void) => Promise<boolean>;
  /** Ollama-only: delete an installed model. Undefined elsewhere. */
  delete?: (model: string) => Promise<string>;
}

/**
 * Build the right AiClient for a provider. Returns undefined only when an
 * Ollama provider's address cannot be parsed; OpenAI-compatible clients are
 * always constructable.
 */
export async function getAiClient(provider: AIProvider): Promise<AiClient> {
  if (!provider || !provider.url) {
    return undefined;
  }
  if (provider.engine === 'openai-compatible') {
    let controller: AbortController | undefined;
    return {
      engine: provider.engine,
      list: () => getOpenAIModels(provider.url, provider.authKey),
      chat: (msg, handler) => {
        controller = new AbortController();
        return newOpenAIMessage(
          provider.url,
          msg,
          handler,
          provider.authKey,
          controller.signal,
        );
      },
      abort: () => {
        if (controller) {
          controller.abort();
        }
      },
    };
  }
  // default: Ollama native API
  const host = provider.url;
  try {
    formatOllamaHost(host);
  } catch (error) {
    console.error('Invalid Ollama address:', host, error);
    return undefined;
  }
  // One controller per client, replaced after each abort so later requests
  // are unaffected. Like the SDK's abort(), it cancels streamed requests
  // (streamed chat, model download); newOllamaMessage ignores it otherwise.
  let controller = new AbortController();
  return {
    engine: 'ollama',
    list: () => getOllamaModels(host),
    chat: (msg, handler) =>
      newOllamaMessage(host, msg, handler, controller.signal),
    abort: () => {
      controller.abort();
      controller = new AbortController();
    },
    pull: (model, progress) =>
      pullOllamaModel(host, model, progress, controller.signal),
    delete: (model) => deleteOllamaModel(host, model),
  };
}

/** Probe whether a provider's endpoint is reachable (models list succeeds). */
export function checkProviderAlive(provider: AIProvider): Promise<boolean> {
  return getAiClient(provider)
    .then((client) => (client ? client.list() : undefined))
    .then((m) => !!m)
    .catch(() => false);
}
