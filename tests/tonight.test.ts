import { describe, expect, it } from 'vitest';
import { fold, groupByLetter, letterOf, matches, moveItem, pruneList, sortByTitle, toggleItem } from '../src/store/tonight';

const songs = (...titles: string[]) => titles.map((title, i) => ({ id: 's' + i, title }));
const titles = (list: { title: string }[]) => list.map((song) => song.title);

describe('song list', () => {
  it('folds case and accents', () => {
    expect(fold('Így Működik')).toBe('igy mukodik');
    expect(fold('Mnẹ́mẹ́')).toBe('mneme');
  });
  it('finds the index letter', () => {
    expect(letterOf('Így működik')).toBe('I');
    expect(letterOf(' őszi dal')).toBe('O');
    expect(letterOf('220 felett')).toBe('#');
    expect(letterOf('')).toBe('#');
  });
  it('sorts A to Z without regard to case or accents, numbers last', () => {
    const sorted = sortByTitle(songs('zene', 'Ég veled', '8 óra', 'eső', 'Alma', 'álom'));
    expect(titles(sorted)).toEqual(['Alma', 'álom', 'Ég veled', 'eső', 'zene', '8 óra']);
  });
  it('does not change the list it sorts', () => {
    const list = songs('b', 'a');
    sortByTitle(list);
    expect(titles(list)).toEqual(['b', 'a']);
  });
  it('groups under letters', () => {
    const groups = groupByLetter(sortByTitle(songs('Eső', 'alma', 'Ég', '7 nap', 'Álom')));
    expect(groups.map((group) => [group.letter, titles(group.items)])).toEqual([
      ['A', ['alma', 'Álom']],
      ['E', ['Ég', 'Eső']],
      ['#', ['7 nap']],
    ]);
  });
  it('searches by words, in any order, without accents', () => {
    expect(matches('Így működik', 'mukod')).toBe(true);
    expect(matches('Így működik', 'muk igy')).toBe(true);
    expect(matches('Így működik', '')).toBe(true);
    expect(matches('Így működik', 'igy nem')).toBe(false);
  });
});

describe("tonight's list", () => {
  it('moves an entry and keeps the rest in order', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c'], 1, 99)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b', 'c'], 1, -5)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b'], 7, 0)).toEqual(['a', 'b']);
  });
  it('toggles membership, adding at the end', () => {
    expect(toggleItem(['a', 'b'], 'c')).toEqual(['a', 'b', 'c']);
    expect(toggleItem(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });
  it('prunes songs that are gone', () => {
    expect(pruneList(['a', 'x', 'b', 'a'], ['a', 'b', 'c'])).toEqual(['a', 'b']);
  });
});
