const { test, expect } = require('@playwright/test');
const { findSelected, getSelectionKey } = require('-/utils/selection');

function file(path, uuid, locationID = 'loc') {
  return { path, uuid, locationID, isFile: true };
}

test.describe('findSelected', () => {
  test('keeps the files selected while their folder was reloaded, as new entries', () => {
    const selected = [file('dir/a.txt', 'old-a'), file('dir/b.txt', 'old-b')];
    const listed = [
      file('dir/a.txt', 'new-a'),
      file('dir/b.txt', 'new-b'),
      file('dir/c.txt', 'new-c'),
    ];

    expect(findSelected(listed, selected).map((e) => e.uuid)).toEqual([
      'new-a',
      'new-b',
    ]);
  });

  test('drops files of the folder that was left', () => {
    const selected = [file('dir/a.txt', 'a')];

    expect(findSelected([file('other/a.txt', 'b')], selected)).toEqual([]);
  });

  test('drops a file with the same path in another location', () => {
    const selected = [file('a.txt', 'a', 'loc1')];

    expect(findSelected([file('a.txt', 'b', 'loc2')], selected)).toEqual([]);
  });

  test('keeps the order of the selection, the last one is the anchor for shift-click', () => {
    const listed = [file('a', '1'), file('b', '2'), file('c', '3')];

    const found = findSelected(listed, [file('c', 'x'), file('a', 'y')]);

    expect(found.map((e) => e.path)).toEqual(['c', 'a']);
  });

  test('returns nothing without a selection', () => {
    expect(findSelected([file('a', '1')], [])).toEqual([]);
    expect(findSelected([file('a', '1')], undefined)).toEqual([]);
  });
});

test.describe('getSelectionKey', () => {
  test('stays the same when the stored id of a file is loaded', () => {
    expect(getSelectionKey(file('dir/a.txt', 'temporary'))).toBe(
      getSelectionKey(file('dir/a.txt', 'stored')),
    );
  });

  test('tells files with the same path in two locations apart', () => {
    expect(getSelectionKey(file('a.txt', '1', 'loc1'))).not.toBe(
      getSelectionKey(file('a.txt', '1', 'loc2')),
    );
  });
});
