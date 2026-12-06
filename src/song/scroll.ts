import { Timeline } from './types';

/**
 * Anchor points of the piecewise linear time to scroll offset mapping.
 * Both arrays have the same length and never decrease.
 */
export interface ScrollMap {
  times: number[];
  offsets: number[];
}

/**
 * `tops[i]` is the measured top of the element of segment `i`, `bottom` the
 * bottom of the last one, all in the same coordinate space. At a segment's
 * start time its element's top sits on the reading line; by the end of the
 * song the last element has just passed it. Pure function.
 */
export function buildScrollMap(timeline: Timeline, tops: number[], bottom: number): ScrollMap {
  const times: number[] = [];
  const offsets: number[] = [];
  let last = 0;
  timeline.segments.forEach((segment, i) => {
    last = Math.max(last, tops[i] || 0);
    times.push(segment.start);
    offsets.push(last);
  });
  if (times.length === 0) return { times: [0], offsets: [0] };
  times.push(timeline.total);
  offsets.push(Math.max(last, bottom));
  return { times, offsets };
}

/** Index i of the span [keys[i], keys[i+1]) that holds `value`; spans of zero length are skipped. */
function span(keys: number[], value: number): number {
  let low = 0;
  let high = keys.length - 2;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (keys[mid + 1] <= value) low = mid + 1;
    else high = mid;
  }
  return low;
}

function interpolate(from: number[], to: number[], value: number): number {
  const n = from.length;
  if (n < 2 || !(value > from[0])) return to[0];
  if (value >= from[n - 1]) return to[n - 1];
  const i = span(from, value);
  const width = from[i + 1] - from[i];
  if (width <= 0) return to[i];
  return to[i] + ((value - from[i]) / width) * (to[i + 1] - to[i]);
}

/** Scroll offset at song time `t`, clamped to the song. */
export function offsetAt(map: ScrollMap, t: number): number {
  return interpolate(map.times, map.offsets, t);
}

/** Song time at scroll offset `y`, clamped. Inverse of `offsetAt`. */
export function timeAt(map: ScrollMap, y: number): number {
  return interpolate(map.offsets, map.times, y);
}
