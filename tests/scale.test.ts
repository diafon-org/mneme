import { describe, expect, it } from 'vitest';
import { rootSize, sizeLabel } from '../src/ui/scale';

describe('rootSize', () => {
  it('is 16 on the iPad', () => {
    expect(rootSize(1024, 768)).toBe(16);
  });
  it('follows the tighter side', () => {
    expect(rootSize(2048, 768)).toBe(16);
    expect(rootSize(2048, 1536)).toBe(32);
  });
  it('keeps the same sizes when the iPad is held upright', () => {
    expect(rootSize(768, 1024)).toBe(16);
    expect(rootSize(768, 1004)).toBe(15.69);
    expect(rootSize(1536, 2048)).toBe(32);
  });
  it('stays within limits and survives a zero size', () => {
    expect(rootSize(100, 100)).toBe(8);
    expect(rootSize(99999, 99999)).toBe(64);
    expect(rootSize(0, 0)).toBe(16);
  });
});

describe('sizeLabel', () => {
  it('shows the size against the default', () => {
    expect(sizeLabel(42, 42)).toBe('1.0×');
    expect(sizeLabel(28, 42)).toBe('0.67×');
    expect(sizeLabel(63, 42)).toBe('1.5×');
  });
});
