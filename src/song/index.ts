import { parseSong } from './parse';
import { buildTimeline } from './timing';
import { Issue, Song, Timeline } from './types';

export * from './types';
export { parseSong, parseTime, normalizeText } from './parse';
export { buildTimeline, locate, FALLBACK_LINE_SECONDS, MIN_LINE_SECONDS } from './timing';

export interface LoadedSong {
  /** Null when there are errors: the song must not replace a stored version. */
  song: Song | null;
  timeline: Timeline | null;
  errors: Issue[];
  warnings: Issue[];
}

/** Parse and time a song in one go, with all issues in source order. */
export function loadSong(text: string, fallbackTitle?: string): LoadedSong {
  const parsed = parseSong(text, fallbackTitle);
  if (!parsed.song) return { song: null, timeline: null, errors: parsed.errors, warnings: parsed.warnings };
  const timeline = buildTimeline(parsed.song);
  const warnings = parsed.warnings.concat(timeline.warnings).sort((a, b) => a.line - b.line);
  return { song: parsed.song, timeline, errors: [], warnings };
}
export { buildScrollMap, offsetAt, timeAt } from './scroll';
export type { ScrollMap } from './scroll';
