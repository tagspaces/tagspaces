const { test, expect } = require('@playwright/test');
const {
  renameColumn,
  toggleColumn,
  withDefaultColumns,
} = require('-/utils/folderColumns');

const defaults = [
  { uuid: '1', name: 'todo' },
  { uuid: '2', name: 'done' },
];

test.describe('folderColumns', () => {
  test('withDefaultColumns adds the columns to metadata without a folder order', () => {
    expect(withDefaultColumns({ id: 'x', color: 'red' }, defaults)).toEqual({
      id: 'x',
      color: 'red',
      customOrder: { folders: defaults },
    });
  });

  test('withDefaultColumns keeps the saved file order', () => {
    const files = [{ uuid: '3', name: 'a.txt' }];
    expect(withDefaultColumns({ customOrder: { files } }, defaults)).toEqual({
      customOrder: { files, folders: defaults },
    });
  });

  test('withDefaultColumns never replaces a saved folder order, even an empty one', () => {
    const saved = { customOrder: { folders: [] } };
    expect(withDefaultColumns(saved, defaults)).toEqual(saved);
  });

  test('withDefaultColumns adds nothing when there are no columns', () => {
    expect(withDefaultColumns({ id: 'x' }, [])).toEqual({ id: 'x' });
    expect(withDefaultColumns({ id: 'x' }, undefined)).toEqual({ id: 'x' });
  });

  test('renameColumn renames only the matching column and keeps the order', () => {
    expect(renameColumn(defaults, 'todo', 'next')).toEqual([
      { uuid: '1', name: 'next' },
      { uuid: '2', name: 'done' },
    ]);
    expect(defaults[0].name).toBe('todo');
  });

  test('toggleColumn removes a shown column and adds a hidden one at the end', () => {
    expect(toggleColumn(defaults, { uuid: 'other', name: 'todo' })).toEqual([
      { uuid: '2', name: 'done' },
    ]);
    const hidden = { uuid: '3', name: 'later' };
    expect(toggleColumn(defaults, hidden)).toEqual([...defaults, hidden]);
    expect(defaults).toHaveLength(2);
  });

  test('toggleColumn keeps a new column which is already shown by default', () => {
    const added = { uuid: '3', name: 'new' };
    // the default columns are read after the new folder is listed
    expect(toggleColumn([...defaults, added], added, true)).toEqual([
      ...defaults,
      added,
    ]);
    expect(toggleColumn(defaults, added, true)).toEqual([...defaults, added]);
  });

  test('toggleColumn hides a column only if it is shown', () => {
    expect(toggleColumn(defaults, defaults[0], false)).toEqual([defaults[1]]);
    expect(
      toggleColumn(defaults, { uuid: '3', name: 'later' }, false),
    ).toEqual(defaults);
  });
});
