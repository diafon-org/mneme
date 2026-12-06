import { describe, expect, it } from 'vitest';
import { fit, readSetup, setupCode } from '../src/qr/setup';

const token = 'github_pat_11ABCDEFG0abcdefghijkl_MNOPQRSTUVWXYZ0123456789';

describe('setup code', () => {
  it('carries repository, token and expiry', () => {
    const setup = { repo: 'owner/songs', token, expires: '2027-03-01' };
    expect(readSetup(setupCode(setup))).toEqual(setup);
  });
  it('keeps an empty expiry', () => {
    expect(readSetup(setupCode({ repo: 'owner/songs', token, expires: '' }))).toEqual({ repo: 'owner/songs', token, expires: '' });
  });
  it('reads a bare token', () => {
    expect(readSetup(' ' + token + '\n')).toEqual({ repo: '', token, expires: '' });
    expect(readSetup('ghp_abcDEF123')).toEqual({ repo: '', token: 'ghp_abcDEF123', expires: '' });
  });
  it('refuses anything else', () => {
    expect(readSetup('https://example.com')).toBeNull();
    expect(readSetup('mneme-setup|owner/songs|not a token|')).toBeNull();
    expect(readSetup('other|owner/songs|' + token + '|')).toBeNull();
    expect(readSetup('')).toBeNull();
  });
});

describe('fit', () => {
  it('scales the longer side down', () => {
    expect(fit(2592, 1936, 1024)).toEqual({ width: 1024, height: 765 });
    expect(fit(1936, 2592, 1024)).toEqual({ width: 765, height: 1024 });
  });
  it('never enlarges', () => {
    expect(fit(400, 300, 1024)).toEqual({ width: 400, height: 300 });
  });
});
