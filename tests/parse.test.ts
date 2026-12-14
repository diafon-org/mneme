import { describe, expect, it } from 'vitest';
import { normalizeText, parseSong, parseTime } from '../src/song';
import hu from '../songs/igy-mukodik.txt?raw';
import en from '../songs/how-it-works.txt?raw';

const song = (body: string, header = 'title: T\nduration: 1:00') => parseSong(header + '\n---\n' + body);
const ok = (body: string, header?: string) => {
  const result = song(body, header);
  expect(result.errors).toEqual([]);
  return result.song!;
};
const lineTexts = (items: { kind: string; text?: string }[]) =>
  items.map((item) => (item.kind === 'line' ? item.text : item.kind));

describe('parseTime', () => {
  it('reads m:ss and seconds', () => {
    expect(parseTime('3:50')).toBe(230);
    expect(parseTime('0:15')).toBe(15);
    expect(parseTime(' 210 ')).toBe(210);
  });
  it('rejects anything else', () => {
    for (const bad of ['', 'abc', '1:60', '1:5', '-3', '1:2:3', '0', '0:00', '1.5']) {
      expect(parseTime(bad)).toBeNull();
    }
  });
});

describe('demo songs', () => {
  for (const [name, text, chorus, verse] of [
    ['hu', hu, 'Refrén', 'Versszak 1'],
    ['en', en, 'Chorus', 'Verse 1'],
  ] as const) {
    it(name + ' parses cleanly', () => {
      const result = parseSong(text);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
      const s = result.song!;
      expect(s.lang).toBe(name);
      expect(s.key).toBe('G');
      expect(s.duration).toBe(240);
      expect(s.sections.length).toBe(11);
      // What the app is and where it lives comes first.
      expect(s.sections[0]).toMatchObject({ name: 'Mnẹ́mẹ́', time: null, line: 6 });
      expect(s.sections[0].items[1]).toMatchObject({ kind: 'line' });
      expect((s.sections[0].items[1] as { text: string }).text).toContain('mneme.diafon.io');
      expect(s.sections[1]).toMatchObject({ name: 'Intro', time: 12, items: [], line: 10 });
      expect(s.sections[2].name).toBe(verse);
      expect(s.sections[2].items.length).toBe(4);
      // A section with lines and a time of its own.
      expect(s.sections[8]).toMatchObject({ time: 30 });
      expect(s.sections[8].items.length).toBe(5);

      const first = s.sections[4];
      const second = s.sections[9];
      expect(first).toMatchObject({ name: chorus, repeat: 2, reused: false });
      expect(second).toMatchObject({ name: chorus, repeat: 2, reused: true });
      expect(second.items).toEqual(first.items);
      expect(first.items.length).toBe(4);
    });
  }
  it('keeps the Diafon spelling intact', () => {
    expect(parseSong(hu).song!.title).toBe('Így működik');
    const chorus = parseSong(hu).song!.sections[4].items[0];
    expect(chorus.kind === 'line' && chorus.text.indexOf('Mnẹ́mẹ́')).toBe(0);
  });
});

describe('header', () => {
  it('applies defaults', () => {
    const result = parseSong('duration: 60\n---\n[A]\nla', 'Doc name');
    expect(result.song).toMatchObject({ title: 'Doc name', lang: 'hu', key: null, duration: 60 });
    expect(result.warnings).toEqual([]);
  });
  it('refuses a song without a duration', () => {
    const result = parseSong('title: T\n---\n[A]\nla');
    expect(result.song).toBeNull();
    expect(result.errors).toEqual([{ line: 1, message: expect.stringContaining('duration') }]);
  });
  it('keeps unknown keys and ignores case', () => {
    const s = ok('[A]\nla', 'Title: X\nTempo: 120\nLANG: EN\nduration: 90');
    expect(s).toMatchObject({ title: 'X', lang: 'en', duration: 90, durationLine: 4 });
    expect(s.extra).toEqual({ tempo: '120' });
  });
  it('warns about an unknown lang', () => {
    const result = song('[A]\nla', 'lang: de\nduration: 10');
    expect(result.song!.lang).toBe('hu');
    expect(result.warnings).toEqual([{ line: 1, message: expect.stringContaining('de') }]);
  });
  it('accepts the dash Google Docs makes of ---', () => {
    expect(parseSong('duration: 10\n—\n[A]\nla').errors).toEqual([]);
    expect(parseSong('duration: 10\n–-\n[A]\nla').errors).toEqual([]);
  });
});

describe('sections', () => {
  it('reads repeat and time in any order and spelling', () => {
    const s = ok('[A] x2\nla\n[B] ×3 {0:10}\n[C] {20} X2\n[D]x 4\nla');
    expect(s.sections.map((x) => [x.repeat, x.time])).toEqual([
      [2, null],
      [3, 10],
      [2, 20],
      [4, null],
    ]);
  });
  it('treats a time on its own line as a pause inside the section', () => {
    const s = ok('[A]\none\n{0:08}\ntwo\n[Solo]\n{0:20}');
    expect(s.sections[0].items).toEqual([
      { kind: 'line', text: 'one', line: 5 },
      { kind: 'pause', seconds: 8, line: 6 },
      { kind: 'line', text: 'two', line: 7 },
    ]);
    expect(s.sections[0].time).toBeNull();
    expect(s.sections[1].items).toEqual([{ kind: 'pause', seconds: 20, line: 9 }]);
  });
  it('keeps every blank line between lines as a gap, up to six, and drops those at the ends', () => {
    const s = ok('[A]\n\n\none\n\n\n\ntwo\nthree\n\n[B]\nfour\n\n');
    expect(lineTexts(s.sections[0].items)).toEqual(['one', 'gap', 'gap', 'gap', 'two', 'three']);
    const apart = ok('[A]\none\n\n\n\n[B]\ntwo\n\n[C]\nthree');
    expect(apart.sections.map((section) => section.gapsBefore)).toEqual([0, 2, 0]);
    const many = ok('[A]\none' + '\n'.repeat(12) + 'two');
    expect(lineTexts(many.sections[0].items).filter((text) => text === 'gap').length).toBe(6);
    expect(lineTexts(s.sections[1].items)).toEqual(['four']);
  });
  it('reuses by name without case, keeping its own repeat', () => {
    const s = ok('[Chorus] x2 {0:30}\nla\nla\n[Verse]\nv\n[CHORUS]\n[Solo] {0:10}\n[solo]');
    expect(s.sections[2]).toMatchObject({ repeat: 1, time: 30, reused: true });
    expect(s.sections[2].items.length).toBe(2);
    expect(s.sections[4]).toMatchObject({ time: 10, reused: true, items: [] });
  });
  it('does not reuse when the header has a time: that is an instrumental block', () => {
    const s = ok('[Chorus]\nla\n[Chorus] {0:10}');
    expect(s.sections[1]).toMatchObject({ time: 10, items: [], reused: false });
  });
  it('warns about an empty section with nothing to reuse', () => {
    const result = song('[A]\nla\n[B]');
    expect(result.song).not.toBeNull();
    expect(result.warnings).toEqual([{ line: 6, message: expect.stringContaining('[B]') }]);
  });
  it('warns once about text before the first section', () => {
    const result = song('one\ntwo\n[A]\nla');
    expect(result.warnings).toEqual([{ line: 4, message: expect.stringContaining('before') }]);
    expect(result.song!.sections[0]).toMatchObject({ name: '', items: [{ text: 'one' }, { text: 'two' }] });
  });
  it('leaves x2 and brackets inside lyrics alone', () => {
    const s = ok('[A]\nx2 means twice\nsing [loud] here {now}');
    expect(lineTexts(s.sections[0].items)).toEqual(['x2 means twice', 'sing [loud] here {now}']);
  });
});

describe('Google Docs tolerance', () => {
  it('strips BOM, CRLF, non-breaking and trailing spaces', () => {
    const text = '﻿title: Dal \r\nduration: 1:00 \r\n---\r\n[A] x2 \r\n  la la  \r\n';
    const result = parseSong(text);
    expect(result.errors).toEqual([]);
    expect(result.song!.title).toBe('Dal');
    expect(result.song!.sections[0]).toMatchObject({ repeat: 2, items: [{ text: 'la la' }] });
  });
  it('keeps curly quotes in lyrics and composes accents', () => {
    const s = ok('[A]\n“Tonight’s” őri');
    expect(lineTexts(s.sections[0].items)).toEqual(['“Tonight’s” őri']);
  });
  it('keeps the line count', () => {
    expect(normalizeText('a\r\nb\rc\n\nd').length).toBe(5);
  });
});

describe('errors carry line numbers', () => {
  const errorsOf = (body: string, header?: string) => {
    const result = song(body, header);
    expect(result.song).toBeNull();
    return result.errors;
  };
  it('header without ---', () => {
    const result = parseSong('title: T\n[A]\nla');
    expect(result.song).toBeNull();
    expect(result.errors).toEqual([{ line: 1, message: expect.stringContaining('---') }]);
  });
  it('bad duration', () => {
    expect(errorsOf('[A]\nla', 'title: T\nduration: 3.50')).toEqual([
      { line: 2, message: expect.stringContaining('3.50') },
    ]);
  });
  it('header line without a colon', () => {
    expect(errorsOf('[A]\nla', 'Slow River\nduration: 10')).toEqual([
      { line: 1, message: expect.stringContaining('key: value') },
    ]);
  });
  it('bad time', () => {
    expect(errorsOf('[A] {abc}\n[B]\nla\n{1:75}')).toEqual([
      { line: 4, message: expect.stringContaining('{abc}') },
      { line: 7, message: expect.stringContaining('{1:75}') },
    ]);
  });
  it('unclosed bracket and brace', () => {
    expect(errorsOf('[Verse 1\nla\n[B] {0:10\n{0:10')).toEqual([
      { line: 4, message: expect.stringContaining(']') },
      { line: 6, message: expect.stringContaining('}') },
      { line: 7, message: expect.stringContaining('}') },
    ]);
  });
  it('junk after the section name', () => {
    expect(errorsOf('[A] (0:20)\nla')).toEqual([{ line: 4, message: expect.stringContaining('(0:20)') }]);
    expect(errorsOf('[A] x0\nla')[0].line).toBe(4);
    expect(errorsOf('[]\nla')[0].line).toBe(4);
  });
  it('empty song', () => {
    expect(errorsOf('\n\n')).toEqual([{ line: 3, message: expect.stringContaining('empty') }]);
    expect(errorsOf('[A]\n[B]')).toEqual([{ line: 3, message: expect.stringContaining('empty') }]);
  });
});

describe('language', () => {
  const withLang = (lang: string) => parseSong('title: X\nlang: ' + lang + '\nduration: 1:00\n---\n[A]\nla\n');
  it('knows Hungarian, American and British English', () => {
    expect(withLang('hu').song!.lang).toBe('hu');
    expect(withLang('en').song!.lang).toBe('en');
    expect(withLang('en-GB').song!.lang).toBe('en-gb');
    expect(withLang('en-us').song!.lang).toBe('en');
  });
  it('warns about anything else and reads it as Hungarian', () => {
    const result = withLang('de');
    expect(result.song!.lang).toBe('hu');
    expect(result.warnings.length).toBe(1);
  });
});
