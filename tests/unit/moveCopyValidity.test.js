import { describe, expect, test } from '@playwright/test';

import { computeMoveCopyValidity } from '-/components/dialogs/components/computeMoveCopyValidity';

const location = (uuid, isReadOnly = false, isCloud = false) => ({
  uuid,
  isReadOnly,
  haveObjectStoreSupport: () => isCloud,
  getDirSeparator: () => '/',
});
const validity = (params) =>
  computeMoveCopyValidity({
    entries: [{ path: '/source/a.txt', isFile: true }],
    targetPath: '/target',
    targetLocation: location('target'),
    sourceLocation: location('source'),
    mode: 'copy',
    ...params,
  });
const READ_ONLY = { disabled: true, reason: 'readonly' };

describe('computeMoveCopyValidity', () => {
  test('allows both modes between writable locations', () => {
    expect(validity({ mode: 'copy' })).toEqual({ disabled: false });
    expect(validity({ mode: 'move' })).toEqual({ disabled: false });
  });

  test('refuses a read-only target', () => {
    const targetLocation = location('target', true);
    expect(validity({ targetLocation, mode: 'copy' })).toEqual(READ_ONLY);
    expect(validity({ targetLocation, mode: 'move' })).toEqual(READ_ONLY);
  });

  test('allows only copying from a read-only source', () => {
    const sourceLocation = location('source', true);
    expect(validity({ sourceLocation, mode: 'copy' })).toEqual({
      disabled: false,
    });
    expect(validity({ sourceLocation, mode: 'move' })).toEqual(READ_ONLY);
  });

  test('has no source location for files from outside', () => {
    const sourceLocation = undefined;
    expect(validity({ sourceLocation, mode: 'move' })).toEqual({
      disabled: false,
    });
  });

  test('allows only copying from S3 to a local location', () => {
    const sourceLocation = location('source', false, true);
    expect(validity({ sourceLocation, mode: 'copy' })).toEqual({
      disabled: false,
    });
    expect(validity({ sourceLocation, mode: 'move' })).toEqual({
      disabled: true,
      reason: 'cloud-move',
    });
    const targetLocation = location('target', true);
    expect(validity({ sourceLocation, targetLocation, mode: 'copy' })).toEqual(
      READ_ONLY,
    );
  });

  test('refuses everything between two S3 locations', () => {
    const sourceLocation = location('source', false, true);
    const targetLocation = location('target', false, true);
    for (const mode of ['copy', 'move']) {
      expect(validity({ sourceLocation, targetLocation, mode })).toEqual({
        disabled: true,
        reason: 'cloud-to-cloud',
      });
    }
  });

  test('allows both modes inside of one S3 location', () => {
    const s3 = location('s3', false, true);
    for (const mode of ['copy', 'move']) {
      expect(
        validity({ sourceLocation: s3, targetLocation: s3, mode }),
      ).toEqual({ disabled: false });
    }
  });

  test('refuses a local source with a target on S3', () => {
    const targetLocation = location('target', false, true);
    expect(validity({ targetLocation, mode: 'copy' })).toEqual({
      disabled: true,
      reason: 'cloud-cross-location',
    });
  });
});
