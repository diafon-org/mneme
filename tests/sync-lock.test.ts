import { describe, expect, it } from 'vitest';
import { beginSync, endSync, isSyncing } from '../src/sync/lock';

describe('sync lock', () => {
  it('gives the turn to one sync at a time', () => {
    expect(isSyncing()).toBe(false);
    expect(beginSync()).toBe(true);
    expect(isSyncing()).toBe(true);
    expect(beginSync()).toBe(false);
    endSync();
    expect(isSyncing()).toBe(false);
    expect(beginSync()).toBe(true);
    endSync();
  });
});
