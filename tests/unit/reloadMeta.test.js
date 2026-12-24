const { test, expect } = require('@playwright/test');
const { applyReloadedMeta } = require('-/utils/reloadMeta');

const path = 'dir/a.txt';
const tags = [{ title: 'old' }];

/** Applies what was read for one file that is on screen with `shown` */
function reload(shown, read, { unread = [], carried = shown } = {}) {
  const [entry] = applyReloadedMeta(
    [{ path, uuid: shown?.id, meta: shown }],
    [{ path, meta: read }],
    new Map([[path, carried]]),
    new Set(unread),
  );
  return entry;
}

test.describe('applyReloadedMeta', () => {
  test('drops metadata that is no longer stored', () => {
    const shown = { id: '1', tags, description: 'old', color: 'red' };

    expect(reload(shown, { id: '1' }).meta).toEqual({ id: '1' });
  });

  test('shows the stored metadata and takes over its id', () => {
    const read = { id: '2', tags: [{ title: 'new' }] };
    const entry = reload({ id: '1', tags, color: 'red' }, read);

    expect(entry.meta).toEqual(read);
    expect(entry.uuid).toBe('2');
  });

  test('keeps the metadata on screen if it cannot be read', () => {
    const shown = { id: '1', tags, description: 'old' };
    const entry = reload(shown, { id: '2' }, { unread: [path] });

    expect(entry.meta).toEqual(shown);
    expect(entry.uuid).toBe('1');
  });

  test('shows a new thumbnail even if the metadata cannot be read', () => {
    const shown = { id: '1', tags, thumbPath: 'old.jpg' };
    const read = { id: '2', thumbPath: 'new.jpg' };

    expect(reload(shown, read, { unread: [path] }).meta).toEqual({
      ...shown,
      thumbPath: 'new.jpg',
    });
  });

  test('keeps the thumbnail and its cache key', () => {
    const shown = { id: '1', tags, thumbPath: 'a.jpg', lastUpdated: 5 };

    expect(reload(shown, { id: '1' }).meta).toEqual({
      id: '1',
      thumbPath: 'a.jpg',
      lastUpdated: 5,
    });
  });

  test('keeps a tag added while the metadata was read', () => {
    const shown = { id: '1', tags: [{ title: 'just added' }] };

    expect(reload(shown, { id: '1' }, { carried: { id: '1' } }).meta).toEqual(
      shown,
    );
  });

  test('leaves entries alone that were not read', () => {
    const entry = { path: 'dir/new.txt', meta: { id: '3', tags } };

    expect(
      applyReloadedMeta([entry], [], new Map(), new Set()),
    ).toEqual([entry]);
  });
});
