import { describe, expect, it } from 'vitest';
import loadCore from '../src/diafon/vendor/core.js';
import spec from '../src/diafon/vendor/spec.json';
import en from '../src/diafon/vendor/en.json';
import vectors from './fixtures/diafon-vectors.json';
import { makeConverter } from '../src/diafon/convert';

const core = loadCore().create(spec);
core.addLexicon('en', en);
const converter = makeConverter(core);
const text = (line: string, lang: 'hu' | 'en'): string => converter.line(line, lang).map((part) => part.text).join('');

describe('vendored alphabet', () => {
  it('reproduces the alphabet vectors it was cut for', () => {
    expect(vectors.length).toBeGreaterThan(0);
    for (const [source, stage, want] of vectors as string[][]) {
      expect(core.convert(source, stage, 'script')).toBe(want);
      expect(text(source, stage.slice(6) as 'hu' | 'en')).toBe(want);
    }
  });
});

describe('converter', () => {
  it('reads Hungarian by its letters', () => {
    expect(converter.line('Gyöngyhajú lány, szállj fel magasra!', 'hu')).toEqual([{ text: 'D̦önd̦hajú lán̦, sállj fel magașra!', plain: false }]);
  });

  it('reads English from the dictionary, with the before-vowel form', () => {
    expect(text('The apple and the tree', 'en')).toBe('Ḍi äpël ënd ḍë trí');
  });

  it('leaves an unknown English word plain and marks it', () => {
    expect(converter.line('love zzyzx love', 'en')).toEqual([
      { text: 'lav ', plain: false },
      { text: 'zzyzx', plain: true },
      { text: ' lav', plain: false },
    ]);
  });

  it('treats typographic apostrophes as plain ones', () => {
    expect(text('don’t', 'en')).toBe(text("don't", 'en'));
    expect(converter.line('don’t', 'en')[0].plain).toBe(false);
  });

  it('reads an English word in a Hungarian song as English', () => {
    const parts = converter.line('szeretlek baby', 'hu');
    expect(parts.map((part) => part.plain)).toEqual([false, false]);
    expect(parts[1].text).toBe('bejbí');
  });

  it('keeps punctuation, digits and empty text', () => {
    expect(text('', 'hu')).toBe('');
    expect(text('1, 2, 3...', 'hu')).toBe('1, 2, 3...');
  });

  it('never throws', () => {
    const broken = makeConverter({ ...core, convert: () => { throw new Error('x'); } });
    expect(broken.line('szép', 'hu')).toEqual([{ text: 'szép', plain: true }]);
  });
});
