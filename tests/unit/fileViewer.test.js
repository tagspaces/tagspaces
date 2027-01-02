/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
require('./helpers/rendererEnv');
const { expect, test } = require('@playwright/test');
const { addViewer, isFailedRead } = require('-/services/fileViewer');

const fileTypes = [
  {
    type: 'png',
    viewer: '@tagspaces/extensions/image-viewer',
    color: '#123456',
  },
  {
    type: 'md',
    viewer: '@tagspaces/extensions/md-viewer',
    editor: '@tagspaces/extensions/md-editor',
  },
];

const viewerOf = (path, overrideId) =>
  addViewer({ path, isFile: true }, fileTypes, '/', overrideId);

test('the file type gives the viewer, the extension in any case', () => {
  const entry = viewerOf('folder/a.PNG');
  expect(entry.viewingExtensionId).toBe('@tagspaces/extensions/image-viewer');
  expect(entry.viewingExtensionPath).toContain(
    '@tagspaces/extensions/image-viewer',
  );
});

test('an unknown extension gets the text viewer', () => {
  expect(viewerOf('folder/a.unknown').viewingExtensionPath).toContain(
    '@tagspaces/extensions/text-viewer',
  );
});

test('an override id wins for viewer and editor', () => {
  const id = '@tagspaces/extensions/json-editor';
  const entry = viewerOf('a.png', id);
  expect(entry.viewingExtensionId).toBe(id);
  expect(entry.editingExtensionId).toBe(id);
  expect(entry.viewingExtensionPath).toContain(id);
  expect(entry.editingExtensionPath).toContain(id);
});

test('the passed entry is not changed', () => {
  const passed = { path: 'a.png', isFile: true, meta: { id: '1' } };
  const before = JSON.parse(JSON.stringify(passed));
  addViewer(passed, fileTypes, '/');
  expect(passed).toEqual(before);
});

test('the edit mode is passed on', () => {
  const entry = { path: 'a.md', isFile: true };
  expect(addViewer(entry, fileTypes, '/', undefined, true).openInEditMode).toBe(
    true,
  );
  expect(addViewer(entry, fileTypes, '/').openInEditMode).toBeUndefined();
});

test('a type can have its own editor', () => {
  const entry = viewerOf('a.md');
  expect(entry.viewingExtensionId).toBe('@tagspaces/extensions/md-viewer');
  expect(entry.editingExtensionId).toBe('@tagspaces/extensions/md-editor');
  expect(entry.editingExtensionPath).toContain('md-editor');
});

test('Windows and S3 paths', () => {
  const image = '@tagspaces/extensions/image-viewer';
  const viewer = (path, separator) =>
    addViewer({ path, isFile: true }, fileTypes, separator).viewingExtensionId;
  expect(viewer('C:\\Users\\me\\my.photos\\a.png', '\\')).toBe(image);
  expect(viewer('bucket-folder/my.photos/a.PNG', '/')).toBe(image);
  // a dot in a folder name is not an extension of the file
  expect(viewer('C:\\shots.png\\readme', '\\')).toBe('');
  expect(viewer('shots.png/readme', '/')).toBe('');
});

test('an empty read of a file with content has failed', () => {
  // S3 answers failed requests with an empty string
  expect(isFailedRead('', 5)).toBe(true);
  expect(isFailedRead(new ArrayBuffer(0), 5)).toBe(true);
  expect(isFailedRead(new Uint8Array(0), 5)).toBe(true);
  expect(isFailedRead(undefined, 0)).toBe(true);
  expect(isFailedRead(null, 0)).toBe(true);
  // really empty files
  expect(isFailedRead('', 0)).toBe(false);
  expect(isFailedRead(new ArrayBuffer(0), 0)).toBe(false);
  expect(isFailedRead('text', 4)).toBe(false);
  expect(isFailedRead(new ArrayBuffer(4), 4)).toBe(false);
});
