import { describe, expect, it } from 'vitest';
import { slugify, uniqueId } from '../src/library';
import { StoredSong } from '../src/store/db';
import { planSync } from '../src/sync/plan';

const song = (id: string, base: string | null, dirty: boolean, text: string | null = 'x'): StoredSong => ({ id, text, base, dirty });
const ids = (list: { id: string }[]) => list.map((entry) => entry.id);

describe('planSync', () => {
  it('first sync pulls everything', () => {
    const plan = planSync([], [{ id: 'a', sha: '1' }, { id: 'b', sha: '2' }]);
    expect(ids(plan.pull)).toEqual(['a', 'b']);
  });
  it('does nothing when both sides agree', () => {
    const plan = planSync([song('a', '1', false)], [{ id: 'a', sha: '1' }]);
    expect(plan).toEqual({ pull: [], push: [], conflict: [], pushDelete: [], restore: [], removedRemotely: [], forget: [] });
  });
  it('pulls what changed there, pushes what changed here', () => {
    const plan = planSync(
      [song('a', '1', false), song('b', '2', true), song('new', null, true)],
      [{ id: 'a', sha: '9' }, { id: 'b', sha: '2' }],
    );
    expect(ids(plan.pull)).toEqual(['a']);
    expect(ids(plan.push)).toEqual(['b', 'new']);
  });
  it('never overwrites when both changed', () => {
    const plan = planSync([song('a', '1', true)], [{ id: 'a', sha: '9' }]);
    expect(plan.push).toEqual([]);
    expect(plan.pull).toEqual([]);
    expect(plan.conflict).toEqual([{ local: song('a', '1', true), remote: { id: 'a', sha: '9' } }]);
  });
  it('a new song here with the name of a new song there is a conflict too', () => {
    expect(planSync([song('a', null, true)], [{ id: 'a', sha: '9' }]).conflict.length).toBe(1);
  });
  it('carries a deletion to the repository only if the song did not change there', () => {
    const plan = planSync(
      [song('a', '1', true, null), song('b', '2', true, null), song('c', '3', true, null)],
      [{ id: 'a', sha: '1' }, { id: 'b', sha: '9' }],
    );
    expect(ids(plan.pushDelete)).toEqual(['a']);
    expect(ids(plan.restore)).toEqual(['b']);
    expect(ids(plan.forget)).toEqual(['c']);
  });
  it('asks before removing what vanished from the repository, and re-uploads what was edited here', () => {
    const plan = planSync([song('a', '1', false), song('b', '2', true)], []);
    expect(ids(plan.removedRemotely)).toEqual(['a']);
    expect(ids(plan.push)).toEqual(['b']);
  });
});

describe('song ids', () => {
  it('makes file names from titles', () => {
    expect(slugify('Így működik!')).toBe('igy-mukodik');
    expect(slugify('  220 felett ')).toBe('220-felett');
    expect(slugify('???')).toBe('song');
  });
  it('avoids taken names', () => {
    expect(uniqueId('a', ['b'])).toBe('a');
    expect(uniqueId('a', ['a', 'a-2'])).toBe('a-3');
  });
});
