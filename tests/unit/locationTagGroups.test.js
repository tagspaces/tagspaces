import { expect, test } from '@playwright/test';
import {
  addTagGroup,
  editTagGroup,
  mergeTagGroup,
  removeTagGroup,
} from '-/utils/locationTagGroups';

const tag = (title) => ({ title });
const group = (uuid, ...titles) => ({
  uuid,
  title: uuid,
  children: titles.map(tag),
});
const stored = [group('g1', 'a'), group('g2', 'b')];

test.describe('tag groups stored in a location', () => {
  test('a new group is added to the others', () => {
    expect(addTagGroup(stored, group('g3', 'c'))).toEqual([
      ...stored,
      group('g3', 'c'),
    ]);
    expect(addTagGroup(undefined, group('g3'))).toEqual([group('g3')]);
  });

  test('an edited group keeps its stored tags unless they are replaced', () => {
    const edited = group('g1', 'a', 'new');
    expect(editTagGroup(stored, edited)).toEqual([group('g2', 'b'), edited]);
    expect(editTagGroup(stored, group('g1', 'new'))).toEqual([
      group('g2', 'b'),
      edited,
    ]);
    expect(editTagGroup(stored, group('g1', 'new'), true)).toEqual([
      group('g2', 'b'),
      group('g1', 'new'),
    ]);
  });

  for (const [name, change] of [
    ['edited', editTagGroup],
    ['merged', mergeTagGroup],
  ]) {
    test(`a group that is not stored yet is added when it is ${name}`, () => {
      expect(change(stored, group('g3', 'c'))).toEqual([
        ...stored,
        group('g3', 'c'),
      ]);
      expect(change(undefined, group('g3', 'c'))).toEqual([group('g3', 'c')]);
    });
  }

  test('a merged group keeps its stored tags', () => {
    expect(
      mergeTagGroup(stored, { ...group('g1', 'new'), title: 'renamed' }),
    ).toEqual([group('g2', 'b'), { ...group('g1', 'a'), title: 'renamed' }]);
  });

  test('only the removed group disappears', () => {
    expect(removeTagGroup(stored, 'g1')).toEqual([group('g2', 'b')]);
    expect(removeTagGroup(undefined, 'g1')).toBeUndefined();
  });
});
