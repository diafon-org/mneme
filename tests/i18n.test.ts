import { afterEach, describe, expect, it } from 'vitest';
import { pickUiLang, setUiLang, t, tIssue } from '../src/i18n';
import { HU } from '../src/i18n-hu';
import { loadSong } from '../src/song';

afterEach(() => setUiLang('en'));

/** Every source file of the app as text, the vendored converter and the tables themselves left out. */
const FILES = import.meta.glob('../src/**/*.ts', { query: '?raw', eager: true, import: 'default' }) as { [path: string]: string };
const sources = (): string[] =>
  Object.keys(FILES)
    .filter((path) => path.indexOf('/vendor/') < 0 && !/\/i18n[^/]*$/.test(path))
    .map((path) => FILES[path]);

describe('pickUiLang', () => {
  it('follows the device until something is chosen', () => {
    expect(pickUiLang(null, 'hu-HU')).toBe('hu');
    expect(pickUiLang(null, 'de-DE')).toBe('en');
    expect(pickUiLang(undefined, undefined)).toBe('en');
    expect(pickUiLang('en', 'hu-HU')).toBe('en');
    expect(pickUiLang('hu', 'en-US')).toBe('hu');
    expect(pickUiLang('xx', 'hu')).toBe('hu');
  });
});

describe('t', () => {
  it('is the English text itself in English, with the values filled in', () => {
    expect(t('{0} songs', 3)).toBe('3 songs');
    expect(t('No such sentence {0}', 'x')).toBe('No such sentence x');
  });

  it('speaks Hungarian when asked to', () => {
    setUiLang('hu');
    expect(t('{0} songs', 3)).toBe('3 dal');
    expect(t('No such sentence')).toBe('No such sentence');
  });

  it('every sentence in the code has a Hungarian form with the same placeholders', () => {
    const missing: string[] = [];
    expect(sources().length).toBeGreaterThan(20);
    sources().forEach((text) => {
      const pattern = /\bt\('((?:[^'\\]|\\.)*)'/g;
      let match = pattern.exec(text);
      while (match) {
        const key = match[1];
        const holes = (s: string): string => (s.match(/\{\d\}/g) || []).sort().join('');
        if (HU[key] === undefined || holes(HU[key]) !== holes(key)) missing.push(key);
        match = pattern.exec(text);
      }
    });
    expect(missing).toEqual([]);
  });
});

describe('tIssue', () => {
  const messages = (text: string): string[] => {
    const loaded = loadSong(text);
    return loaded.errors.concat(loaded.warnings).map((issue) => issue.message);
  };
  const SAMPLES = [
    'no separator',
    'oops\nlang: xx\nduration: abc\n---\n[A]\nx',
    'duration: 1:00\n---\nloose\n[A\n[]\n[B] x0\n[C] {zz}\n[D] {1\n[E] what\n{0:10} more\n{bad}\n[F]\n',
    'duration: 1:00\n---\n',
    '---\n[A]\nx',
    'duration: 0:05\n---\n[A] {0:10}\n[B]\none\ntwo',
    'duration: 1:00\n---\n[A] {0:10}\n[B] {0:20}',
  ];

  it('leaves English alone', () => {
    expect(tIssue('The song is empty.')).toBe('The song is empty.');
  });

  it('knows every message the parser and the timing model can give', () => {
    const all = SAMPLES.reduce((list: string[], sample) => list.concat(messages(sample)), []);
    expect(all.length).toBeGreaterThan(14);
    setUiLang('hu');
    all.forEach((message) => expect(tIssue(message), message).not.toBe(message));
  });
});
