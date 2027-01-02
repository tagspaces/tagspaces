/* Copyright (c) 2016-present - TagSpaces GmbH. All rights reserved. */

import { expect, test } from '@playwright/test';
import {
  getThinkOption,
  newOllamaMessage,
} from '-/components/chat/OllamaClient';
import { newOpenAIMessage } from '-/components/chat/OpenAIClient';

const provider = {
  id: 'p1',
  engine: 'ollama',
  name: 'Ollama',
  enable: true,
  url: 'http://localhost:11434',
};

test.describe('getThinkOption', () => {
  test('disables thinking for generated content by default', () => {
    ['tags', 'description', 'summary', 'organize'].forEach((mode) => {
      expect(getThinkOption(provider, mode)).toEqual({ think: false });
    });
  });

  test('never sends think: true, models without thinking reject it', () => {
    ['tags', 'description', 'summary', 'organize'].forEach((mode) => {
      expect(getThinkOption({ ...provider, thinking: true }, mode)).toEqual({});
    });
  });

  test('leaves the chat and the loading of models on the model default', () => {
    [undefined, 'helpful', 'rephrase'].forEach((mode) => {
      expect(getThinkOption(provider, mode)).toEqual({});
    });
  });
});

test.describe('think in the request', () => {
  const originalFetch = global.fetch;
  let sentBody;

  test.beforeEach(() => {
    sentBody = undefined;
    global.fetch = async (url, init) => {
      sentBody = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          message: { content: 'ok' },
          choices: [{ message: { content: 'ok' } }],
        }),
      );
    };
  });

  test.afterEach(() => {
    global.fetch = originalFetch;
  });

  const request = {
    model: 'qwen3',
    messages: [{ role: 'user', content: 'Hi' }],
    think: false,
  };

  test('is passed on to Ollama', async () => {
    expect(await newOllamaMessage(provider.url, request)).toBe('ok');
    expect(sentBody.think).toBe(false);
  });

  test('is not sent to OpenAI-compatible servers', async () => {
    expect(await newOpenAIMessage('http://localhost:1234', request)).toBe('ok');
    expect(sentBody).not.toHaveProperty('think');
  });
});
