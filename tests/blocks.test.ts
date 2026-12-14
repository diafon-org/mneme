import { describe, expect, it } from 'vitest';
import { blockAt, emptyBlock, joinFlow, splitFlow } from '../src/song/blocks';
import { buildTimeline, parseSong } from '../src/song';
import { splitSource, joinSource } from '../src/song/source';
import hu from '../songs/igy-mukodik.txt?raw';
import en from '../songs/how-it-works.txt?raw';

/** The parsed song without the line numbers, which a rewrite may move. */
const shape = (text: string) => {
  const result = parseSong(text);
  expect(result.errors).toEqual([]);
  return result.song!.sections.map((section) => ({
    name: section.name,
    repeat: section.repeat,
    time: section.time,
    gapsBefore: section.gapsBefore,
    reused: section.reused,
    items: section.items.map((item) => (item.kind === 'line' ? item.text : item.kind === 'pause' ? item.seconds : null)),
  }));
};

describe('splitFlow', () => {
  it('reads name, repeat, time and body of each section', () => {
    const blocks = splitFlow('[Intro] {0:15}\n\n[Verse 1]\none\n\ntwo\n\n[Chorus] ×2 {0:40}\nla\n{0:05}\n');
    expect(blocks).toEqual([
      { header: true, name: 'Intro', repeat: 1, time: '0:15', extra: '', body: '' },
      { header: true, name: 'Verse 1', repeat: 1, time: '', extra: '', body: 'one\n\ntwo' },
      { header: true, name: 'Chorus', repeat: 2, time: '0:40', extra: '', body: 'la\n{0:05}' },
    ]);
  });

  it('keeps text before the first section as a block without a header', () => {
    const blocks = splitFlow('\nloose\n\n[A]\nx\n');
    expect(blocks[0]).toEqual({ header: false, name: '', repeat: 1, time: '', extra: '', body: 'loose' });
    expect(joinFlow(blocks).text).toBe('loose\n\n[A]\nx\n');
  });

  it('keeps what it cannot read, so the parser still reports it', () => {
    const blocks = splitFlow('[A] twice {9}\nx\n');
    expect(blocks[0].extra).toBe('twice {9}');
    expect(joinFlow(blocks).text).toBe('[A] twice {9}\nx\n');
    expect(parseSong('duration: 10\n---\n' + joinFlow(blocks).text).errors.length).toBe(1);
  });

  it('keeps extra blank lines before a header: they are space on screen', () => {
    const flow = '[A]\nx\n\n\n\n[B]\ny\n';
    expect(joinFlow(splitFlow(flow)).text).toBe(flow);
  });

  it('an empty flow has no blocks', () => {
    expect(splitFlow('\n\n')).toEqual([]);
  });
});

describe('joinFlow', () => {
  it('writes headers the parser reads and says where each block starts', () => {
    const a = emptyBlock('Verse');
    a.body = 'one\ntwo';
    const b = emptyBlock('Chorus');
    b.repeat = 2;
    b.time = '0:40';
    const joined = joinFlow([a, b]);
    expect(joined.text).toBe('[Verse]\none\ntwo\n\n[Chorus] x2 {0:40}\n');
    expect(joined.starts).toEqual([1, 5]);
    expect(blockAt(joined.starts, 3)).toBe(0);
    expect(blockAt(joined.starts, 5)).toBe(1);
    expect(blockAt([], 1)).toBe(-1);
  });

  it('a header typed into a body becomes a section of its own', () => {
    const a = emptyBlock('Verse');
    a.body = 'one\n[Chorus] x2\nla';
    expect(splitFlow(joinFlow([a]).text).map((block) => block.name)).toEqual(['Verse', 'Chorus']);
  });
});

describe('round trip', () => {
  for (const [name, text] of [['hu', hu], ['en', en]] as const) {
    it(name + ': the demo song reads the same after split and join', () => {
      const parts = splitSource(text);
      const again = joinSource(parts.meta, joinFlow(splitFlow(parts.flow)).text);
      expect(shape(again)).toEqual(shape(text));
      expect(buildTimeline(parseSong(again).song!).total).toBe(buildTimeline(parseSong(text).song!).total);
    });
  }
});
