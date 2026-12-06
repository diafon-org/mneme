import { describe, expect, it } from 'vitest';
import { coverUrl, emptyMeta, headerLines, joinSource, splitSource } from '../src/song/source';
import { parseSong } from '../src/song';

const TEXT = 'title: Slow River\nlang: en\ntempo: 120\nartist: The Band\nduration: 3:50\n---\n[Verse]\n  one\n\ntwo \n';

describe('splitSource', () => {
  it('separates known fields, other lines and the lyrics', () => {
    const parts = splitSource(TEXT);
    expect(parts.meta).toEqual({ title: 'Slow River', artist: 'The Band', lang: 'en', key: '', duration: '3:50', cover: '', other: 'tempo: 120' });
    expect(parts.flow).toBe('[Verse]\n  one\n\ntwo \n');
  });

  it('treats a source without a separator as lyrics only', () => {
    expect(splitSource('[Verse]\none')).toEqual({ meta: emptyMeta(), flow: '[Verse]\none' });
  });

  it('keeps a value with colons and a repeated key', () => {
    const parts = splitSource('cover: https://example.org/a.jpg\ntitle: A\ntitle: B\n---\nx');
    expect(parts.meta.cover).toBe('https://example.org/a.jpg');
    expect(parts.meta.title).toBe('A');
    expect(parts.meta.other).toBe('title: B');
  });
});

describe('joinSource', () => {
  it('leaves the lyrics byte for byte', () => {
    const parts = splitSource(TEXT);
    const joined = joinSource(parts.meta, parts.flow);
    expect(joined.split('\n---\n')[1]).toBe(TEXT.split('\n---\n')[1]);
    expect(joined).toBe('title: Slow River\nartist: The Band\nlang: en\nduration: 3:50\ntempo: 120\n---\n[Verse]\n  one\n\ntwo \n');
  });

  it('is stable after one round', () => {
    const once = splitSource(TEXT);
    const text = joinSource(once.meta, once.flow);
    const twice = splitSource(text);
    expect(joinSource(twice.meta, twice.flow)).toBe(text);
  });

  it('gives the parser the same song', () => {
    const parts = splitSource(TEXT);
    const a = parseSong(TEXT).song;
    const b = parseSong(joinSource(parts.meta, parts.flow)).song;
    expect(b && b.title).toBe(a && a.title);
    expect(b && b.duration).toBe(a && a.duration);
    expect(b && b.sections.length).toBe(a && a.sections.length);
  });

  it('counts the header lines for line numbers', () => {
    const parts = splitSource(TEXT);
    expect(headerLines(parts.meta)).toBe(6);
    expect(headerLines(emptyMeta())).toBe(2);
  });
});

describe('coverUrl', () => {
  it('accepts only https addresses', () => {
    expect(coverUrl('https://coverartarchive.org/release-group/x/front-250')).toBe('https://coverartarchive.org/release-group/x/front-250');
    expect(coverUrl('http://a.b/c.jpg')).toBeNull();
    expect(coverUrl('javascript:alert(1)')).toBeNull();
    expect(coverUrl(undefined)).toBeNull();
  });
});
