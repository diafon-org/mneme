import { describe, expect, it } from 'vitest';
import { migrateOldState, SIZES, SIZE_PERCENT, clampSpeed, daysLeft, prefsFor, sanitizePosition, sanitizeState, sanitizeSync } from '../src/store/settings';

describe('stored state', () => {
  it('starts from defaults when nothing usable is stored', () => {
    for (const raw of [null, undefined, 'x', 3, [], { defaults: 'no', songs: [] }]) {
      expect(sanitizeState(raw)).toEqual({ songId: null, defaults: { size: 4, speed: 100 }, songs: {}, tonight: null, diafon: false, font: 'serif', ui: null });
    }
  });
  it('keeps valid values and repairs the rest', () => {
    const state = sanitizeState({
      songId: 'a',
      defaults: { size: 99, speed: 83 },
      songs: { a: { size: 1 }, b: { speed: 500, size: 'big' }, c: 7 },
    });
    expect(state).toEqual({
      songId: 'a',
      defaults: { size: 9, speed: 85 },
      songs: { a: { size: 1 }, b: { speed: 200, size: 9 } },
      tonight: null,
      diafon: false,
      font: 'serif',
      ui: null,
    });
  });
  it('moves sizes stored for the old six steps to the same sizes among the new ones', () => {
    const state = sanitizeState(migrateOldState({ songId: 'a', defaults: { size: 2, speed: 90 }, songs: { a: { size: 0 }, b: { speed: 50 } }, tonight: ['a'] }));
    expect(state.defaults).toEqual({ size: 4, speed: 90 });
    expect(state.songs).toEqual({ a: { size: 2 }, b: { speed: 50 } });
    expect(state.tonight).toEqual(['a']);
    expect(sanitizeState(migrateOldState(null)).defaults.size).toBe(4);
  });
  it('names each size step by its share of the default', () => {
    expect(SIZES.length).toBe(SIZE_PERCENT.length);
    SIZES.forEach((px, i) => expect(Math.abs(px / 42 - SIZE_PERCENT[i] / 100)).toBeLessThan(0.01));
  });
  it('a song uses its own values where set, the defaults otherwise', () => {
    const state = sanitizeState({ defaults: { size: 3, speed: 90 }, songs: { a: { speed: 120 } } });
    expect(prefsFor(state, 'a')).toEqual({ size: 3, speed: 120 });
    expect(prefsFor(state, 'new')).toEqual({ size: 3, speed: 90 });
  });
  it('keeps tonight\'s list, without repeats or junk', () => {
    expect(sanitizeState({ tonight: ['b', 'a', 'b', 3, null] }).tonight).toEqual(['b', 'a']);
    expect(sanitizeState({ tonight: [] }).tonight).toEqual([]);
    expect(sanitizeState({ tonight: 'x' }).tonight).toBeNull();
  });
  it('speed stays on the 5 % grid between 0 and 200', () => {
    expect(clampSpeed(0, 100)).toBe(0);
    expect(clampSpeed(-20, 100)).toBe(0);
    expect(clampSpeed(102, 100)).toBe(100);
    expect(clampSpeed(NaN, 100)).toBe(100);
  });
  it('rejects a damaged position', () => {
    expect(sanitizePosition({ songId: 'a', time: 12.5 })).toEqual({ songId: 'a', time: 12.5 });
    for (const raw of [null, {}, { songId: 'a' }, { songId: 'a', time: -1 }, { songId: 1, time: 2 }]) {
      expect(sanitizePosition(raw)).toBeNull();
    }
  });
});

describe('sync settings', () => {
  it('defaults to the band repository with no token', () => {
    expect(sanitizeSync(null)).toEqual({ repo: 'diafon-org/mneme-songs', token: '', expires: '', lastSync: 0 });
  });
  it('keeps valid values, trims the token, drops junk', () => {
    expect(sanitizeSync({ repo: 'me/songs', token: ' abc \n', expires: '2027-12-01', lastSync: 5 })).toEqual({
      repo: 'me/songs', token: 'abc', expires: '2027-12-01', lastSync: 5,
    });
    expect(sanitizeSync({ repo: 'not a repo', expires: 'soon', lastSync: -1 })).toEqual({
      repo: 'diafon-org/mneme-songs', token: '', expires: '', lastSync: 0,
    });
  });
  it('counts the days to token expiry', () => {
    const now = Date.UTC(2026, 11, 6, 12);
    expect(daysLeft('2026-12-07', now)).toBe(0);
    expect(daysLeft('2027-01-05', now)).toBe(29);
    expect(daysLeft('2026-12-01', now)).toBe(-6);
    expect(daysLeft('', now)).toBeNull();
  });
});

describe('lyrics font', () => {
  it('is serif unless sans was chosen', () => {
    expect(sanitizeState({ font: 'sans' }).font).toBe('sans');
    expect(sanitizeState({ font: 'mono' }).font).toBe('serif');
    expect(sanitizeState({}).font).toBe('serif');
  });
});
