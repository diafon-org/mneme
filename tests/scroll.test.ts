import { describe, expect, it } from 'vitest';
import { buildScrollMap, buildTimeline, offsetAt, parseSong, timeAt } from '../src/song';
import hu from '../songs/igy-mukodik.txt?raw';

const timeline = (body: string, duration: string) => buildTimeline(parseSong('duration: ' + duration + '\n---\n' + body).song!);

describe('scroll map', () => {
  // 10 s intro block, then two lines of 10 s each. The second line is wrapped (taller).
  const t = timeline('[I] {0:10}\n[A]\na\nb', '30');
  const map = buildScrollMap(t, [30, 120, 170], 280);

  it('puts each element on the reading line at its start time', () => {
    expect(offsetAt(map, 0)).toBe(30);
    expect(offsetAt(map, 10)).toBe(120);
    expect(offsetAt(map, 20)).toBe(170);
    expect(offsetAt(map, 30)).toBe(280);
  });
  it('moves at its own pace inside each segment', () => {
    expect(offsetAt(map, 5)).toBe(75);
    expect(offsetAt(map, 15)).toBe(145);
    expect(offsetAt(map, 25)).toBe(225);
  });
  it('clamps', () => {
    expect(offsetAt(map, -1)).toBe(30);
    expect(offsetAt(map, NaN)).toBe(30);
    expect(offsetAt(map, 99)).toBe(280);
    expect(timeAt(map, 0)).toBe(0);
    expect(timeAt(map, 999)).toBe(30);
  });
  it('timeAt is the inverse of offsetAt', () => {
    for (let time = 0; time <= 30; time += 0.7) {
      expect(timeAt(map, offsetAt(map, time))).toBeCloseTo(time, 9);
    }
  });
  it('survives elements that share a top, or measurements that go backwards', () => {
    const odd = buildScrollMap(t, [50, 50, 40], 100);
    expect(odd.offsets).toEqual([50, 50, 50, 100]);
    expect(offsetAt(odd, 15)).toBe(50);
    // The top of the content is always the start of the song.
    expect(timeAt(odd, 50)).toBe(0);
    expect(timeAt(odd, 51)).toBeCloseTo(20.2, 9);
    expect(timeAt(odd, 75)).toBe(25);
  });
  it('handles a song with no segments', () => {
    const empty = buildScrollMap({ total: 0, segments: [], sectionStarts: [], warnings: [] }, [], 0);
    expect(offsetAt(empty, 5)).toBe(0);
    expect(timeAt(empty, 5)).toBe(0);
  });
  it('is monotonic over the demo song', () => {
    const demo = buildTimeline(parseSong(hu).song!);
    const tops = demo.segments.map((_, i) => 40 + i * 55);
    const demoMap = buildScrollMap(demo, tops, 40 + demo.segments.length * 55);
    let previous = -1;
    for (let time = 0; time <= demo.total; time += 0.5) {
      const y = offsetAt(demoMap, time);
      expect(y).toBeGreaterThanOrEqual(previous);
      previous = y;
    }
  });
});
