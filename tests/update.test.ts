import { describe, expect, it } from 'vitest';
import { isNewer, reloadMessage } from '../src/update';

describe('isNewer', () => {
  const current = '2026-12-06T10:00:00.000Z';
  it('is true only for a later release', () => {
    expect(isNewer('2026-12-06T10:00:01.000Z', current)).toBe(true);
    expect(isNewer(current, current)).toBe(false);
    expect(isNewer('2026-12-05T23:00:00.000Z', current)).toBe(false);
  });
  it('ignores a missing or odd answer', () => {
    expect(isNewer(null, current)).toBe(false);
    expect(isNewer('yes', current)).toBe(false);
  });
});

describe('reloadMessage', () => {
  const stamp = (iso: string): string => iso.slice(0, 10);
  it('tells an update from a plain reload', () => {
    expect(reloadMessage('2026-12-05T10:00:00.000Z', '2026-12-06T10:00:00.000Z', stamp)).toContain('Updated');
    expect(reloadMessage('2026-12-06T10:00:00.000Z', '2026-12-06T10:00:00.000Z', stamp)).toContain('Nothing newer');
  });
});
