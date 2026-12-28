import { describe, expect, test } from '@playwright/test';

import { isExistingFile, joinObjectKey } from '-/utils/folderUpload';

describe('joinObjectKey', () => {
  test('builds keys without leading, trailing and double slashes', () => {
    expect(joinObjectKey('', 'photos', 'a.txt')).toBe('photos/a.txt');
    expect(joinObjectKey('/', 'photos', '')).toBe('photos');
    expect(joinObjectKey('/docs/', 'photos', 'x/a.txt')).toBe(
      'docs/photos/x/a.txt',
    );
  });
});

describe('isExistingFile', () => {
  test('a file, also one encrypted with another key, exists', () => {
    expect(isExistingFile({ isFile: true })).toBe(true);
    expect(isExistingFile(true)).toBe(true);
  });

  test('a mere match of the prefix is not an existing file', () => {
    // S3 reports "report.pdf" as a folder if only "report.pdf.sig" exists
    expect(isExistingFile({ isFile: false })).toBe(false);
    expect(isExistingFile(false)).toBe(false);
    expect(isExistingFile(undefined)).toBe(false);
  });
});
