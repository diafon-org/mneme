/**
 * Splits a song source into its header fields ("meta") and its lyrics ("flow"),
 * and joins them back. Pure functions; the lyrics are never changed.
 */
export interface Meta {
  title: string;
  artist: string;
  lang: string;
  key: string;
  duration: string;
  cover: string;
  /** Every other header line, verbatim, one per line. */
  other: string;
}

export const META_KEYS: Array<keyof Meta> = ['title', 'artist', 'lang', 'key', 'duration', 'cover'];

export interface SourceParts {
  meta: Meta;
  flow: string;
}

export function emptyMeta(): Meta {
  return { title: '', artist: '', lang: 'hu', key: '', duration: '', cover: '', other: '' };
}

function isSeparator(line: string): boolean {
  return /^(-{3,}|[–—][-–—]*)$/.test(line.trim());
}

/** A source without a `---` line is all lyrics. */
export function splitSource(text: string): SourceParts {
  const lines = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  const meta = emptyMeta();
  let separator = -1;
  for (let i = 0; i < lines.length && separator < 0; i++) if (isSeparator(lines[i])) separator = i;
  if (separator < 0) return { meta, flow: lines.join('\n') };

  const other: string[] = [];
  const seen: { [key: string]: boolean } = {};
  for (let i = 0; i < separator; i++) {
    const raw = lines[i].trim();
    if (raw === '') continue;
    const match = /^([^:\s][^:]*?)\s*:\s*(.*)$/.exec(raw);
    const key = match ? match[1].toLowerCase() : '';
    if (match && META_KEYS.indexOf(key as keyof Meta) >= 0 && !seen[key]) {
      seen[key] = true;
      meta[key as keyof Meta] = match[2];
    } else {
      other.push(raw);
    }
  }
  meta.other = other.join('\n');
  return { meta, flow: lines.slice(separator + 1).join('\n') };
}

/** Header lines in a fixed order, empty fields left out, then `---` and the lyrics as they are. */
export function joinSource(meta: Meta, flow: string): string {
  const head: string[] = [];
  META_KEYS.forEach((key) => {
    const value = meta[key].replace(/\s+/g, ' ').trim();
    if (value !== '') head.push(key + ': ' + value);
  });
  meta.other.split('\n').forEach((line) => {
    if (line.trim() !== '') head.push(line.trim());
  });
  return head.join('\n') + '\n---\n' + flow;
}

/** Number of lines before the lyrics in `joinSource` output, the `---` included. */
export function headerLines(meta: Meta): number {
  return joinSource(meta, '').split('\n').length - 1;
}

/** Address of a cover picture: a full https address, or nothing. */
export function coverUrl(value: string | undefined): string | null {
  const text = (value || '').trim();
  return /^https:\/\/[^\s"'<>]+$/.test(text) ? text : null;
}
