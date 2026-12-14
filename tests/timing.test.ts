import { describe, expect, it } from 'vitest';
import { buildTimeline, loadSong, locate, parseSong, Timeline } from '../src/song';
import hu from '../songs/igy-mukodik.txt?raw';
import en from '../songs/how-it-works.txt?raw';

const timeline = (body: string, header = 'duration: 1:00') => {
  const result = parseSong(header + '\n---\n' + body);
  expect(result.errors).toEqual([]);
  return buildTimeline(result.song!);
};
const lengths = (t: Timeline) => t.segments.map((s) => +(s.end - s.start).toFixed(6));
const expectContiguous = (t: Timeline) => {
  let at = 0;
  for (const segment of t.segments) {
    expect(segment.start).toBeCloseTo(at, 9);
    expect(segment.end).toBeGreaterThan(segment.start);
    at = segment.end;
  }
  expect(at).toBe(t.total);
};

describe('demo songs', () => {
  for (const [name, text] of [['hu', hu], ['en', en]] as const) {
    it(name + ': 240 s, 47 s instrumental, 30 s for the bridge, 163 s over 33 line units', () => {
      const t = buildTimeline(parseSong(text).song!);
      const perLine = 163 / 33;
      expect(t.warnings).toEqual([]);
      expect(t.total).toBe(240);
      expectContiguous(t);
      // 3 instrumental blocks + 2 + 4 + 2 + 4 + 4 + 5 + 5 + 4 lyric lines
      expect(t.segments.length).toBe(33);
      expect(t.segments[0].end - t.segments[0].start).toBeCloseTo(perLine, 9);
      expect(t.segments[2]).toMatchObject({ section: 1, item: -1, kind: 'pause' });
      expect(t.segments[2].end - t.segments[2].start).toBeCloseTo(12, 9);
      // The bridge has a time of its own: 30 s over its five lines, whatever the rest gets.
      const bridge = t.segments.filter((s) => s.section === 8);
      expect(bridge.length).toBe(5);
      expect(bridge[0].end - bridge[0].start).toBeCloseTo(6, 9);
      // Chorus x2: shown once, each line lasts twice as long.
      const chorus = t.segments.filter((s) => s.section === 4);
      expect(chorus.length).toBe(4);
      expect(chorus[0].end - chorus[0].start).toBeCloseTo(2 * perLine, 9);
      expect(t.sectionStarts.length).toBe(11);
      expect(t.sectionStarts[1]).toBeCloseTo(2 * perLine, 9);
      expect(t.sectionStarts[10]).toBeCloseTo(225, 9);
    });
  }
});

describe('buildTimeline', () => {
  it('shares the remaining time by line count', () => {
    const t = timeline('[Intro] {0:10}\n[A]\na\nb\nc\n[B]\nd\ne');
    expect(lengths(t)).toEqual([10, 10, 10, 10, 10, 10]);
    expect(t.sectionStarts).toEqual([0, 10, 40]);
  });
  it('header time is per pass, for instrumental and lyric sections alike', () => {
    const t = timeline('[Solo] x2 {0:05}\n[Chorus] x2 {0:10}\na\nb\n[V]\nc\nd\ne', 'duration: 60');
    // 10 + 20 fixed, 30 left for 3 free lines
    expect(lengths(t)).toEqual([10, 10, 10, 10, 10, 10]);
    expect(t.total).toBe(60);
  });
  it('a reused section inherits the time override', () => {
    const t = timeline('[C] {0:10}\na\nb\n[V]\nc\n[C]', 'duration: 30');
    expect(lengths(t)).toEqual([5, 5, 10, 5, 5]);
  });
  it('pauses inside a section are fixed time; gaps take none', () => {
    const t = timeline('[A] x2\na\n\n{0:05}\nb', 'duration: 30');
    expect(t.segments.map((s) => [s.item, s.kind])).toEqual([
      [0, 'line'],
      [2, 'pause'],
      [3, 'line'],
    ]);
    expect(lengths(t)).toEqual([10, 10, 10]);
  });
  it('a song without a duration has no timeline', () => {
    const loaded = loadSong('title: T\n---\n[I] {0:10}\n[A] x2\na\nb');
    expect(loaded.timeline).toBeNull();
    expect(loaded.errors).toEqual([{ line: 1, message: expect.stringContaining('duration') }]);
  });
  it('falls back and warns when the instrumental time eats the duration', () => {
    for (const duration of ['0:30', '0:31', '0:20']) {
      const t = timeline('[I] {0:30}\n[A]\na\nb', 'title: T\nduration: ' + duration);
      expect(t.total).toBe(38);
      expect(t.warnings).toEqual([{ line: 2, message: expect.stringContaining('4 s') }]);
      expectContiguous(t);
    }
    expect(timeline('[I] {0:30}\n[A]\na\nb', 'duration: 0:32').warnings).toEqual([]);
  });
  it('an all-instrumental song runs as long as its blocks', () => {
    const t = timeline('[I] {0:30}\n[O] {0:10}', 'duration: 1:00');
    expect(t.total).toBe(40);
    // Said out loud: the declared length is not what will run.
    expect(t.warnings.length).toBe(1);
    expect(t.warnings[0].message).toContain('0:40, not 1:00');
  });
  it('ends exactly on the duration despite rounding', () => {
    const t = timeline('[A]\n' + 'la\n'.repeat(7), 'duration: 10');
    expect(t.total).toBe(10);
    expectContiguous(t);
  });
  it('an empty section takes no time', () => {
    const t = timeline('[A]\na\n[B]\n[C]\nb', 'duration: 10');
    expect(t.sectionStarts).toEqual([0, 5, 5]);
    expect(t.segments.map((s) => s.section)).toEqual([0, 2]);
  });
});

describe('locate', () => {
  const t = timeline('[I] {0:10}\n[A]\na\nb', 'duration: 30');
  it('finds the segment and the progress in it', () => {
    expect(locate(t, 5)).toEqual({ index: 0, fraction: 0.5 });
    expect(locate(t, 12.5)).toEqual({ index: 1, fraction: 0.25 });
    expect(locate(t, 29)).toEqual({ index: 2, fraction: 0.9 });
  });
  it('gives a boundary to the later segment', () => {
    expect(locate(t, 10)).toEqual({ index: 1, fraction: 0 });
    expect(locate(t, 20)).toEqual({ index: 2, fraction: 0 });
  });
  it('clamps outside the song', () => {
    expect(locate(t, -3)).toEqual({ index: 0, fraction: 0 });
    expect(locate(t, NaN)).toEqual({ index: 0, fraction: 0 });
    expect(locate(t, 30)).toEqual({ index: 2, fraction: 1 });
    expect(locate(t, 999)).toEqual({ index: 2, fraction: 1 });
  });
  it('handles a timeline with no segments', () => {
    expect(locate({ total: 0, segments: [], sectionStarts: [], warnings: [] }, 1)).toEqual({ index: -1, fraction: 0 });
  });
  it('agrees with a linear scan on the demo song', () => {
    const demo = buildTimeline(parseSong(hu).song!);
    for (let time = 0; time < 210; time += 0.37) {
      const position = locate(demo, time);
      const segment = demo.segments[position.index];
      expect(segment.start).toBeLessThanOrEqual(time);
      expect(segment.end).toBeGreaterThan(time);
    }
  });
});
