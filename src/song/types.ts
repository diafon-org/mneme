/** `en` is American English, `en-gb` British. They differ only in the Diafon reading. */
export type Lang = 'hu' | 'en' | 'en-gb';

/** A problem in the song source. `line` is 1-based, counted in the original text. */
export interface Issue {
  line: number;
  message: string;
}

export type Item =
  /** One lyric line. */
  | { kind: 'line'; text: string; line: number }
  /** A `{m:ss}` on its own line: an instrumental pause inside the section. */
  | { kind: 'pause'; seconds: number; line: number }
  /** A blank line kept as a visual gap, one per blank line. Takes no time. */
  | { kind: 'gap' };

export interface Section {
  /** Empty for text that comes before the first `[Name]`. */
  name: string;
  line: number;
  /** Blank lines before the header beyond the usual one: extra space on screen. 0 to 6. */
  gapsBefore: number;
  /** 1 unless the header says `x2` etc. Text is shown once; time is multiplied. */
  repeat: number;
  /**
   * `{m:ss}` from the header, in seconds, per pass.
   * With no lyric lines: the length of an instrumental block.
   * With lyric lines: the time budget of those lines.
   */
  time: number | null;
  items: Item[];
  /** Content was copied from an earlier section with the same name. */
  reused: boolean;
}

export interface Song {
  title: string;
  lang: Lang;
  key: string | null;
  /** Declared length in seconds. */
  duration: number | null;
  /** Line of the `duration` header, for messages about it. */
  durationLine: number | null;
  /** Unknown header keys, kept and ignored. */
  extra: { [key: string]: string };
  sections: Section[];
}

export interface ParseResult {
  /** Null when there are errors. */
  song: Song | null;
  errors: Issue[];
  warnings: Issue[];
}

export interface Segment {
  /** Index into `song.sections`. */
  section: number;
  /** Index into the section's `items`, or -1 for the instrumental block of the header. */
  item: number;
  kind: 'line' | 'pause';
  /** Seconds from the start of the song. Repeats are already included. */
  start: number;
  end: number;
}

export interface Timeline {
  /** Actual running time in seconds. Equals the declared duration unless a fallback applied. */
  total: number;
  segments: Segment[];
  /** Start time of each section, same indexing as `song.sections`. For progress bar ticks. */
  sectionStarts: number[];
  warnings: Issue[];
}

export interface Position {
  /** Index into `timeline.segments`, or -1 when there are none. */
  index: number;
  /** 0..1 progress through that segment. */
  fraction: number;
}
