const { test, expect } = require('@playwright/test');
const { selectStaleThumbs } = require('-/utils/thumbFreshness');

const file = (path, lmdt = 100) => ({
  path,
  name: path.split('/').pop(),
  isFile: true,
  lmdt,
});
const thumb = (path, lmdt = 200) => ({ path, lmdt });

test.describe('selectStaleThumbs', () => {
  test('a thumbnail as new as its file or newer is current', () => {
    const files = [file('a/1.jpg'), file('a/2.jpg')];
    const listing = [
      thumb('a/.ts/1.jpg.jpg', 200),
      thumb('a/.ts/2.jpg.jpg', 100),
    ];
    expect(selectStaleThumbs(files, listing)).toEqual([]);
  });

  test('returns files whose thumbnail is older or missing', () => {
    const [current, older, missing] = [
      file('a/1.jpg'),
      file('a/2.jpg', 300),
      file('a/11.jpg'),
    ];
    const listing = [thumb('a/.ts/1.jpg.jpg'), thumb('a/.ts/2.jpg.jpg')];
    expect(selectStaleThumbs([current, older, missing], listing)).toEqual([
      older,
      missing,
    ]);
  });

  test('all files are stale if the .ts folder is empty', () => {
    const files = [file('a/1.jpg')];
    expect(selectStaleThumbs(files, [])).toEqual(files);
  });

  test('is undecided without dates or without a listing', () => {
    const files = [file('a/1.jpg')];
    expect(
      selectStaleThumbs(files, [{ path: '1.jpg.jpg' }, { path: 'tsm.json' }]),
    ).toBeUndefined();
    expect(selectStaleThumbs(files, undefined)).toBeUndefined();
  });

  test('a file without a date is stale', () => {
    const files = [{ ...file('a/1.jpg'), lmdt: undefined }];
    expect(selectStaleThumbs(files, [thumb('a/.ts/1.jpg.jpg')])).toEqual(files);
  });

  ['100%.jpg', 'a%20b.jpg', 'c#1.jpg', 'my photo.jpg', 'ü[tag].jpg'].forEach(
    (name) => {
      test(`matches the file name ${name}`, () => {
        expect(
          selectStaleThumbs(
            [file('a b/' + name)],
            [thumb(`a b/.ts/${name}.jpg`)],
          ),
        ).toEqual([]);
      });
    },
  );
});
