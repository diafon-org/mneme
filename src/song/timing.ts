import { Issue, Position, Segment, Song, Timeline } from './types';
import { hasLines } from './parse';

/** Used when there is no duration, or the instrumental time leaves too little for the lyrics. */
export const FALLBACK_LINE_SECONDS = 4;
/** Below this the declared duration cannot be right, so the fallback applies. */
export const MIN_LINE_SECONDS = 1;

function clock(seconds: number): string {
  const whole = Math.round(seconds);
  return Math.floor(whole / 60) + ':' + (whole % 60 < 10 ? '0' : '') + (whole % 60);
}

/**
 * Spreads the song's duration over its lines and pauses.
 *
 * Fixed time: pauses, instrumental blocks, and sections whose header carries a
 * time. The rest is shared by the remaining lyric lines in equal parts.
 * A repeated section is shown once, so each of its segments lasts `repeat`
 * times longer. Pure function.
 */
export function buildTimeline(song: Song): Timeline {
  const warnings: Issue[] = [];

  let fixed = 0;
  let freeLines = 0;
  for (const section of song.sections) {
    let lineCount = 0;
    let pauses = 0;
    for (const item of section.items) {
      if (item.kind === 'line') lineCount++;
      else if (item.kind === 'pause') pauses += item.seconds;
    }
    fixed += section.repeat * pauses;
    if (section.time !== null) fixed += section.repeat * section.time;
    else freeLines += section.repeat * lineCount;
  }

  let perLine = 0;
  let exact = song.duration !== null;
  if (freeLines > 0) {
    if (song.duration === null) {
      perLine = FALLBACK_LINE_SECONDS;
    } else {
      perLine = (song.duration - fixed) / freeLines;
      if (perLine < MIN_LINE_SECONDS) {
        perLine = FALLBACK_LINE_SECONDS;
        exact = false;
        warnings.push({
          line: song.durationLine ?? 1,
          message:
            'Instrumental time leaves too little of the duration for the lyrics, using ' +
            FALLBACK_LINE_SECONDS +
            ' s per line.',
        });
      }
    }
  } else if (song.duration !== null && fixed !== song.duration) {
    // Nothing to stretch: the timed blocks decide the length.
    exact = false;
    warnings.push({
      line: song.durationLine ?? 1,
      message: 'Every section has its own time: they add up to ' + clock(fixed) + ', not ' + clock(song.duration) + '. The sections decide.',
    });
  }

  const segments: Segment[] = [];
  const sectionStarts: number[] = [];
  let t = 0;
  const push = (section: number, item: number, kind: 'line' | 'pause', seconds: number): void => {
    if (seconds <= 0) return;
    segments.push({ section, item, kind, start: t, end: t + seconds });
    t += seconds;
  };

  song.sections.forEach((section, s) => {
    sectionStarts.push(t);
    const lines = hasLines(section);
    let lineSeconds = perLine;
    if (section.time !== null) {
      if (lines) {
        const count = section.items.filter((item) => item.kind === 'line').length;
        lineSeconds = section.time / count;
      } else {
        push(s, -1, 'pause', section.repeat * section.time);
      }
    }
    section.items.forEach((item, i) => {
      if (item.kind === 'line') push(s, i, 'line', section.repeat * lineSeconds);
      else if (item.kind === 'pause') push(s, i, 'pause', section.repeat * item.seconds);
    });
  });

  // Remove the rounding drift of the running sum, so the song ends on time.
  let total = t;
  if (exact && song.duration !== null && segments.length > 0) {
    total = song.duration;
    segments[segments.length - 1].end = total;
  }

  return { total, segments, sectionStarts, warnings };
}

/**
 * Finds the segment playing at time `t` (seconds). Times outside the song are
 * clamped. On a boundary the later segment wins, except at the very end.
 */
export function locate(timeline: Timeline, t: number): Position {
  const segments = timeline.segments;
  if (segments.length === 0) return { index: -1, fraction: 0 };
  if (!(t > 0)) return { index: 0, fraction: 0 };
  if (t >= timeline.total) return { index: segments.length - 1, fraction: 1 };

  let low = 0;
  let high = segments.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (segments[mid].end <= t) low = mid + 1;
    else high = mid;
  }
  const segment = segments[low];
  const fraction = (t - segment.start) / (segment.end - segment.start);
  return { index: low, fraction: Math.min(1, Math.max(0, fraction)) };
}
