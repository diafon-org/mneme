import { Issue, Item, Lang, ParseResult, Section, Song } from './types';

/**
 * Parses `m:ss` or plain seconds. Returns null when the text is neither,
 * or when the time is zero.
 */
/** Blank lines in a row that still add space. */
const MAX_GAPS = 6;

export function parseTime(text: string): number | null {
  const value = text.trim();
  let seconds: number;
  const clock = /^(\d{1,3}):([0-5]\d)$/.exec(value);
  if (clock) seconds = parseInt(clock[1], 10) * 60 + parseInt(clock[2], 10);
  else if (/^\d{1,5}$/.test(value)) seconds = parseInt(value, 10);
  else return null;
  return seconds > 0 ? seconds : null;
}

/**
 * Undoes what Google Docs export and autocorrect do to plain text,
 * without touching the lyrics themselves (curly quotes stay).
 * Line count is preserved so that issue line numbers match the source.
 */
export function normalizeText(text: string): string[] {
  return text
    .replace(/^﻿/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[   ]/g, ' ')
    .replace(/[​﻿]/g, '')
    .normalize('NFC')
    .split('\n')
    .map((line) => line.replace(/\s+$/, ''));
}

/** `---`, or the dash Google Docs turns it into. */
function isSeparator(line: string): boolean {
  return /^(-{3,}|[–—][-–—]*)$/.test(line.trim());
}

function sectionKey(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ');
}

function hasLines(section: Section): boolean {
  return section.items.some((item) => item.kind === 'line');
}

/**
 * Parses one song. Pure: same text in, same result out.
 * `fallbackTitle` is used when the header has no `title` (the Doc name).
 */
export function parseSong(text: string, fallbackTitle?: string): ParseResult {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const lines = normalizeText(text);

  const separator = lines.findIndex(isSeparator);
  if (separator < 0) {
    errors.push({ line: 1, message: 'No "---" line between the header and the lyrics.' });
    return { song: null, errors, warnings };
  }

  const song: Song = {
    title: fallbackTitle ?? 'Untitled',
    lang: 'hu',
    key: null,
    duration: null,
    durationLine: null,
    extra: {},
    sections: [],
  };

  // Header
  for (let i = 0; i < separator; i++) {
    const raw = lines[i].trim();
    const line = i + 1;
    if (raw === '') continue;
    const match = /^([^:\s][^:]*?)\s*:\s*(.*)$/.exec(raw);
    if (!match) {
      errors.push({ line, message: 'Header line is not "key: value": ' + raw });
      continue;
    }
    const key = match[1].toLowerCase();
    const value = match[2];
    if (key === 'title') {
      if (value !== '') song.title = value;
    } else if (key === 'lang') {
      const lang = value.toLowerCase();
      if (lang === 'hu' || lang === 'en' || lang === 'en-gb') song.lang = lang as Lang;
      else if (lang === 'en-us') song.lang = 'en';
      else warnings.push({ line, message: 'Unknown lang "' + value + '", using hu.' });
    } else if (key === 'key') {
      song.key = value === '' ? null : value;
    } else if (key === 'duration') {
      const seconds = parseTime(value);
      if (seconds === null) {
        errors.push({ line, message: 'Bad duration "' + value + '". Use m:ss or seconds.' });
      } else {
        song.duration = seconds;
        song.durationLine = line;
      }
    } else {
      song.extra[key] = value;
    }
  }

  // Lyrics
  let current: Section | null = null;
  let pendingGaps = 0;
  let warnedLoose = false;

  const open = (line: number): Section => {
    if (current) return current;
    if (!warnedLoose) {
      warnings.push({ line, message: 'Text before the first [Section].' });
      warnedLoose = true;
    }
    current = { name: '', line, gapsBefore: 0, repeat: 1, time: null, items: [], reused: false };
    song.sections.push(current);
    return current;
  };

  const add = (line: number, item: Item): void => {
    const section = open(line);
    // Leading blank lines are dropped. Each further one is a gap of its own, so the
    // writer can space verses out; a slip of the Enter key stays within bounds.
    if (section.items.length > 0) for (let n = 0; n < Math.min(pendingGaps, MAX_GAPS); n++) section.items.push({ kind: 'gap' });
    pendingGaps = 0;
    section.items.push(item);
  };

  for (let i = separator + 1; i < lines.length; i++) {
    const raw = lines[i].trim();
    const line = i + 1;

    if (raw === '') {
      pendingGaps++;
      continue;
    }

    if (raw.charAt(0) === '[') {
      const close = raw.indexOf(']');
      if (close < 0) {
        errors.push({ line, message: 'Missing "]" after the section name.' });
        continue;
      }
      const name = raw.slice(1, close).trim();
      if (name === '') {
        errors.push({ line, message: 'Empty section name.' });
        continue;
      }
      // One blank line before a header is how songs are written; each further one asks for more room.
      const gapsBefore = song.sections.length === 0 ? 0 : Math.min(Math.max(0, pendingGaps - 1), MAX_GAPS);
      const section: Section = { name, line, gapsBefore, repeat: 1, time: null, items: [], reused: false };
      let rest = raw.slice(close + 1).trim();
      let bad = false;
      while (rest !== '' && !bad) {
        const repeat: RegExpExecArray | null = /^[xX×]\s*(\d+)/.exec(rest);
        const time: RegExpExecArray | null = /^\{([^}]*)\}/.exec(rest);
        if (repeat) {
          const count = parseInt(repeat[1], 10);
          if (count < 1 || count > 99) {
            errors.push({ line, message: 'Bad repeat count "' + repeat[0] + '".' });
            bad = true;
          }
          section.repeat = count;
          rest = rest.slice(repeat[0].length).trim();
        } else if (time) {
          const seconds = parseTime(time[1]);
          if (seconds === null) {
            errors.push({ line, message: 'Bad time "' + time[0] + '". Use {m:ss}.' });
            bad = true;
          }
          section.time = seconds;
          rest = rest.slice(time[0].length).trim();
        } else if (rest.charAt(0) === '{') {
          errors.push({ line, message: 'Missing "}" after the time.' });
          bad = true;
        } else {
          errors.push({ line, message: 'Unexpected text after the section name: ' + rest });
          bad = true;
        }
      }
      current = section;
      pendingGaps = 0;
      song.sections.push(section);
      continue;
    }

    if (raw.charAt(0) === '{') {
      const time = /^\{([^}]*)\}$/.exec(raw);
      if (!time) {
        errors.push({
          line,
          message: raw.indexOf('}') < 0 ? 'Missing "}" after the time.' : 'Unexpected text after the time.',
        });
        continue;
      }
      const seconds = parseTime(time[1]);
      if (seconds === null) {
        errors.push({ line, message: 'Bad time "' + raw + '". Use {m:ss}.' });
        continue;
      }
      add(line, { kind: 'pause', seconds, line });
      continue;
    }

    add(line, { kind: 'line', text: raw, line });
  }

  // A bare header reuses the content of the most recent section with the same
  // name. Repeat count stays its own. A header with a time and no lines is an
  // instrumental block and reuses nothing.
  let hasContent = false;
  for (let i = 0; i < song.sections.length; i++) {
    const section = song.sections[i];
    if (section.items.length === 0 && section.time === null) {
      let source: Section | null = null;
      for (let j = i - 1; j >= 0 && !source; j--) {
        const earlier = song.sections[j];
        const filled = earlier.items.length > 0 || earlier.time !== null;
        if (filled && sectionKey(earlier.name) === sectionKey(section.name)) source = earlier;
      }
      if (source) {
        section.items = source.items.slice();
        section.time = source.time;
        section.reused = true;
      } else {
        warnings.push({
          line: section.line,
          message: 'Section [' + section.name + '] is empty and there is no earlier one to reuse.',
        });
      }
    }
    if (section.items.length > 0 || section.time !== null) hasContent = true;
  }

  if (!hasContent && errors.length === 0) {
    errors.push({ line: separator + 1, message: 'The song is empty.' });
  }
  if (song.duration === null && errors.length === 0) {
    // The scroll speed comes from it; a guess per line was never close enough to sing to.
    errors.push({ line: 1, message: 'The song needs a duration (m:ss).' });
  }

  // Keep the reading order of the source in the report.
  errors.sort((a, b) => a.line - b.line);
  warnings.sort((a, b) => a.line - b.line);

  return { song: errors.length > 0 ? null : song, errors, warnings };
}

export { hasLines };
