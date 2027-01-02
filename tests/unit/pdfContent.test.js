/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
require('./helpers/rendererEnv');
const Module = require('module');
const { test, expect } = require('@playwright/test');

// pdf.js itself does not run here, only its interface is used
let pdf;
const loadModule = Module._load;
Module._load = function load(request, ...args) {
  return request === 'pdfjs-dist/build/pdf.min.mjs'
    ? { getDocument: (options) => pdf.getDocument(options) }
    : loadModule.call(this, request, ...args);
};
const { extractPDFcontent } = require('-/services/thumbsgenerator');

/** A document with a text for every page, an Error fails for its page */
function makePdf(pages) {
  const state = { read: [], destroyed: 0 };
  state.getDocument = () => ({
    promise: Promise.resolve({
      numPages: pages.length,
      getPage: async (nr) => {
        state.read.push(nr);
        const text = pages[nr - 1];
        if (text instanceof Error) {
          throw text;
        }
        return {
          getTextContent: async () => ({
            items: text.split(' ').map((str) => ({ str })),
          }),
        };
      },
    }),
    destroy: async () => {
      state.destroyed += 1;
    },
  });
  return state;
}

test.describe('text of a PDF', () => {
  test('without a limit all of the pages are read', async () => {
    pdf = makePdf(['page one', 'page two', 'page three']);
    expect(await extractPDFcontent(new ArrayBuffer(1))).toBe(
      'page one\npage two\npage three\n\r\n',
    );
    expect(pdf.read).toEqual([1, 2, 3]);
    expect(pdf.destroyed).toBe(1);
  });

  test('no more pages are read when the limit is reached', async () => {
    pdf = makePdf(['page one', 'page two', 'page three']);
    const text = await extractPDFcontent(new ArrayBuffer(1), 10);
    expect(text).toContain('page one\npage two');
    expect(pdf.read).toEqual([1, 2]);
    expect(pdf.destroyed).toBe(1);
  });

  test('the document is released after errors', async () => {
    pdf = makePdf(['page one', new Error('broken page'), 'page three']);
    expect(await extractPDFcontent(new ArrayBuffer(1))).toBe('page one\n');
    expect(pdf.destroyed).toBe(1);

    pdf = makePdf([]);
    const { getDocument } = pdf;
    pdf.getDocument = () => ({
      ...getDocument(),
      promise: Promise.reject(new Error('no PDF')),
    });
    expect(await extractPDFcontent(new ArrayBuffer(1))).toBe('');
    expect(pdf.destroyed).toBe(1);
  });

  test('a document which cannot be released does not reject', async () => {
    pdf = makePdf(['page one']);
    const { getDocument } = pdf;
    pdf.getDocument = () => ({
      ...getDocument(),
      destroy: async () => {
        throw new Error('worker gone');
      },
    });
    expect(await extractPDFcontent(new ArrayBuffer(1))).toBe('page one\n\r\n');
    // an unhandled rejection would fail the test
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
});
