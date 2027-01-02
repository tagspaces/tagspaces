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

export type AIProviders =
  | 'ollama'
  | 'openai-compatible'
  | 'node-lama'
  | 'chatgpt';
export type ChatRole = 'user' | 'system' | 'assistant' | 'tool';
export type ChatMode =
  | 'summary'
  | 'helpful'
  | 'rephrase'
  | 'description'
  | 'tags'
  | 'organize';

export type AIProvider = {
  id: string;
  engine: AIProviders;
  name: string;
  enable: boolean;
  url: string;
  //alive?: boolean;
  authKey?: string; // optional bearer token for OpenAI-compatible/cloud endpoints
  defaultImageModel?: string;
  defaultTextModel?: string;
  /**
   * Ollama only: let thinking models reason before they generate descriptions
   * and tags. Off when undefined, see `getThinkOption`.
   */
  thinking?: boolean;
};

/**
 * A chat message as sent to the AI server. `images` holds base64 strings
 * (Ollama-native shape; OpenAIClient translates it to `image_url` parts).
 */
export type ChatMessage = {
  role: string;
  content: string;
  images?: string[];
};

/**
 * Engine-neutral chat request, in Ollama's native `/api/chat` shape. Only the
 * fields the app sets are declared.
 *  - empty `messages` loads the model into memory (Ollama only)
 *  - `keep_alive: 0` with empty `messages` unloads it (Ollama only)
 *  - `format` is a JSON schema for structured output
 *  - `think: false` turns off the reasoning of thinking models (Ollama only)
 */
export type ChatRequest = {
  model: string;
  messages?: ChatMessage[];
  stream?: boolean;
  format?: string | object;
  keep_alive?: string | number;
  think?: boolean;
};

export type ModelDetails = {
  parent_model?: string;
  format: string;
  family?: string;
  families?: string[];
  parameter_size?: string;
  quantization_level?: string;
};

/**
 * An installed model, in the shape Ollama's `GET /api/tags` returns.
 * OpenAI-compatible servers only provide `name`/`model`; the rest is filled
 * with placeholders there. `modified_at` arrives as an ISO string.
 */
export type ModelResponse = {
  name: string;
  model: string;
  modified_at?: string | Date;
  size: number;
  digest: string;
  details: ModelDetails;
  expires_at?: string | Date;
  size_vram?: number;
};

export type ChatItem = {
  request: string;
  response?: string;
  timestamp: number;
  role: ChatRole;
  imagePaths?: string[];
  modelName: string;
  engine: AIProviders;
};

export type HistoryModel = {
  history: ChatItem[];
  lastModelName: string;
  engine: AIProviders;
};

export type ChatImage = {
  uuid: string;
  path: string;
  base64?: string;
};

export type PullModelResponse = {
  model: string;
  total: string;
  completed: string;
  status: string;
};
