/**
 * Turns lyrics pasted from anywhere (a web page, a chord sheet, an old
 * document) into a song in the stored format. Rules only, no network.
 * Conservative: what it does not understand stays in the song as a lyric
 * line, so nothing the singer pasted is lost without a count of it. Pure.
 */
import { loadSong } from './index';
import { Block, emptyBlock, joinFlow } from './blocks';
import { emptyMeta, joinSource, splitSource } from './source';

/** The header line on a song whose length was worked out from its line count. */
export const ESTIMATED = 'meta: duration estimated, check';

export interface ImportResult {
  /** The song source, or empty when no lyric line was found. */
  text: string;
  /** The text was a song in the stored format already and is passed on as it is. */
  native: boolean;
  title: string;
  artist: string;
  lang: string;
  sections: number;
  /** Lyric lines written out. */
  lines: number;
  /** Sections that repeat an earlier one and are written as a bare header or a count. */
  reused: number;
  /** Lines that were chords, or had chords taken out of them. */
  chords: number;
  /** Other lines left out: page furniture, credits, rules. */
  dropped: number;
  /** The length was guessed from the number of lines. */
  estimated: boolean;
}

type Kind = 'chorus' | 'verse' | 'part' | 'inst' | 'custom' | null;

interface LabelDef {
  kind: Kind;
  hu: string;
  en: string;
}

interface Stanza {
  kind: Kind;
  label: LabelDef | null;
  number: string;
  repeat: number;
  lines: string[];
  /** The stanza this one repeats. */
  ref: Stanza | null;
  name: string;
  time: string;
}

type Token = { kind: 'blank' } | { kind: 'gone' } | { kind: 'text'; text: string };

const def = (kind: Kind, hu: string, en: string): LabelDef => ({ kind, hu, en });
const CHORUS = def('chorus', 'Refrén', 'Chorus');
const VERSE = def('verse', 'Versszak', 'Verse');
const BRIDGE = def('part', 'Híd', 'Bridge');
const PRE = def('part', 'Előrefrén', 'Pre-Chorus');
const POST = def('part', 'Utórefrén', 'Post-Chorus');
const INTRO = def('inst', 'Intro', 'Intro');
const OUTRO = def('inst', 'Outro', 'Outro');
const SOLO = def('inst', 'Szóló', 'Solo');
const GUITAR = def('inst', 'Gitárszóló', 'Guitar Solo');
const INSTR = def('inst', 'Instrumentális', 'Instrumental');
const INTERLUDE = def('inst', 'Közjáték', 'Interlude');
const BREAK = def('inst', 'Kiállás', 'Break');
const WAMP = def('inst', 'Wamp', 'Wamp');

/** Section marks as people write them, folded (no accents, no punctuation). */
const LABELS: { [folded: string]: LabelDef } = {
  refr: CHORUS, ref: CHORUS, refren: CHORUS, refrein: CHORUS, refrain: CHORUS, chorus: CHORUS, r: CHORUS,
  verse: VERSE, vers: VERSE, versszak: VERSE, strofa: VERSE,
  bridge: BRIDGE, hid: BRIDGE,
  'pre chorus': PRE, prechorus: PRE, elorefren: PRE, 'pre refren': PRE,
  'post chorus': POST, postchorus: POST, utorefren: POST,
  hook: def('part', 'Hook', 'Hook'), coda: def('part', 'Coda', 'Coda'), rap: def('part', 'Rap', 'Rap'),
  intro: INTRO, bevezeto: INTRO, bevezetes: INTRO,
  outro: OUTRO, kivezetes: OUTRO, levezetes: OUTRO,
  solo: SOLO, szolo: SOLO,
  'guitar solo': GUITAR, gitarszolo: GUITAR, 'gitar szolo': GUITAR,
  instr: INSTR, instrumental: INSTR, instrumentalis: INSTR, 'instrumental break': INSTR,
  kozjatek: INTERLUDE, interlude: INTERLUDE,
  break: BREAK, kiallas: BREAK,
  wamp: WAMP, vamp: WAMP,
  szinti: def('inst', 'Szinti', 'Synth'),
};

const NOTE = '[A-H](?:isz|esz|sz|is|es|#|b|♯|♭)?';
const CHORD = new RegExp(
  '^\\(?' + NOTE + '(?:maj|min|mi|m|M|dim|aug|sus|add|o|\\+|°)?\\d{0,2}(?:(?:sus|add|maj|b|#|\\+|-)\\d{1,2})*(?:/' + NOTE + ')?\\)?$',
);
const CHORD_FILLER = /^(?:[-–—/|\\.,:;()x×*]+|N\.?C\.?|\d+x|x\d+|\(\d+x\))$/i;
/** Chord names that are also words: a line of these alone is a chord line only in a text that has real chords. */
const AMBIGUOUS: { [word: string]: boolean } = { a: true, e: true, am: true, go: true, do: true, his: true, ami: true, ho: true };
/** A line of guitar tablature, or a rule drawn with dashes. */
const TAB = /^[A-Ha-h]?[|:]?[-|0-9hpbrsx/\\~^(). ]*-{3,}[-|0-9hpbrsx/\\~^(). ]*$/;

const REPEAT = /^[[(]?\s*(?:(\d)\s*[xX×]|[xX×]\s*(\d))\s*[\])]?$/;
const REPEAT_TAIL = /(?:\s+[[(]?|\s*[[(])(?:(\d)\s*[xX×]|[xX×]\s*(\d))[\])]?$/;
const ELLIPSIS = /(?:…|\.{2,})\s*$/;

/** What web pages put around lyrics. Whole lines only. */
const JUNK: RegExp[] = [
  /^(?:lyrics|dalsz[oö]veg|zenesz[oö]veg|songtext|sz[oö]veg)\s*:?$/i,
  /^you might also like$/i,
  /^see .{1,60} live$/i,
  /^get tickets as low as/i,
  /^\d*\s*embed$/i,
  /^\d+\s+contributors?$/i,
  /^translations?$/i,
  /^submit corrections$/i,
  /^(?:writer\(s\)|writers?|songwriters?|written by|lyrics by|music by|composers?|source|forr[aá]s|zeneszerz[oő]|dalsz[oö]veg[ií]r[oó]|sz[oö]veg[ií]r[oó]|szerz[oő]k?)\s*:/i,
  /^lyrics (?:powered|licensed|provided) by/i,
  /^(?:©|\(c\)\s|copyright\b)/i,
  /^(?:https?:\/\/|www\.)\S+$/i,
];

/** `key: value` lines that stand above the lyrics on chord and lyric pages. */
const HEAD_KEYS: { [folded: string]: 'title' | 'artist' | 'duration' | 'key' | 'drop' } = {
  title: 'title', cim: 'title', song: 'title', dal: 'title',
  artist: 'artist', eloado: 'artist', band: 'artist', zenekar: 'artist', egyuttes: 'artist',
  duration: 'duration', length: 'duration', hossz: 'duration', ido: 'duration', jatekido: 'duration', time: 'duration',
  key: 'key', hangnem: 'key',
  album: 'drop', year: 'drop', ev: 'drop', tempo: 'drop', bpm: 'drop', genre: 'drop', mufaj: 'drop', capo: 'drop',
  tuning: 'drop', hangolas: 'drop', difficulty: 'drop',
};

/** Seconds given to an instrumental mark, so it shows as a block until the singer times it. */
const INTRO_TIME = '0:10';
const INSTRUMENTAL_TIME = '0:15';

/** Lower case, no accents, anything but letters and digits is one space. */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function toLines(raw: string): string[] {
  return raw
    .replace(/^\ufeff/, '')
    .replace(/\r\n?|[\u2028\u2029\v\f]/g, '\n')
    .replace(/[\u00a0\u2007\u202f\t]/g, ' ')
    .replace(/[\u200b\u200c\ufeff\u00ad]/g, '')
    .normalize('NFC')
    .split('\n');
}

function cleanLine(line: string): string {
  return line
    .replace(/^\s*[•·▪◦‣*]\s+/, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

function isSeparator(line: string): boolean {
  return /^(-{3,}|[–—][-–—]*)$/.test(line.trim());
}

/** 0: not a chord line. 1: only chord names that are also words. 2: a chord line. */
function chordLine(raw: string): number {
  const tokens = raw.trim().split(/\s+/);
  let chords = 0;
  let sure = false;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (CHORD.test(token)) {
      chords++;
      if (!AMBIGUOUS[token.toLowerCase()]) sure = true;
    } else if (!CHORD_FILLER.test(token)) {
      return 0;
    }
  }
  if (chords === 0) return 0;
  return sure ? 2 : 1;
}

/** Takes `[Am]` marks out of a line. A bracket that is not a chord stays. */
function stripInlineChords(line: string): string {
  return line.replace(/\[([^\]]*)\]/g, (whole: string, inner: string) => (CHORD.test(inner.trim()) ? '' : whole));
}

function repeatCount(match: RegExpExecArray | null): number {
  if (!match) return 0;
  return parseInt(match[1] || match[2], 10);
}

interface Label {
  def: LabelDef | null;
  /** The name as written, for a bracketed mark this module has no word for. */
  custom: string;
  number: string;
  repeat: number;
  /** Text after the mark on the same line; null when there is none. */
  rest: string | null;
}

/** A known mark with an optional number before or after it: "Verse 2", "2. versszak", "Refr". */
function knownLabel(head: string): { def: LabelDef; number: string; repeat: number } | null {
  let text = head.trim();
  let repeat = 1;
  const tail = REPEAT_TAIL.exec(text);
  if (tail && tail.index > 0) {
    repeat = repeatCount(tail);
    text = text.slice(0, tail.index);
  }
  const folded = foldText(text);
  if (folded === '' || folded.length > 24) return null;
  let number = '';
  let word = folded;
  const before = /^(\d{1,2})(?:st|nd|rd|th)? (.+)$/.exec(folded);
  const after = /^(.+?) ?(\d{1,2})$/.exec(folded);
  if (before) {
    number = before[1];
    word = before[2];
  } else if (after) {
    number = after[2];
    word = after[1];
  }
  const found = Object.prototype.hasOwnProperty.call(LABELS, word) ? LABELS[word] : null;
  return found ? { def: found, number, repeat } : null;
}

/** Reads a line as a section mark, or returns null when it is a lyric line. */
function readLabel(line: string): Label | null {
  const bracket = /^\[([^\]]+)\]\s*(.*)$/.exec(line);
  if (bracket) {
    // "[Verse 1: Singer]": what follows the colon names who sings it.
    const inner = bracket[1].split(':')[0].trim();
    const rest = bracket[2].trim() === '' ? null : bracket[2].trim();
    const known = knownLabel(inner);
    if (known) return { def: known.def, custom: '', number: known.number, repeat: known.repeat, rest };
    let custom = inner;
    let repeat = 1;
    const tail = REPEAT_TAIL.exec(custom);
    if (tail && tail.index > 0) {
      repeat = repeatCount(tail);
      custom = custom.slice(0, tail.index).trim();
    }
    if (custom === '' || custom.length > 40) return null;
    return { def: null, custom, number: '', repeat, rest };
  }
  // The whole line: "Chorus", "(Refr.)", "2. versszak", "Solo x2".
  const round = /^\(([^)]+)\)\s*:?$/.exec(line);
  const whole = knownLabel(round ? round[1] : line.replace(/[:.]+$/, ''));
  if (whole) return { def: whole.def, custom: '', number: whole.number, repeat: whole.repeat, rest: null };
  // "Refr: first line", then "Refr. first line".
  const colon = line.indexOf(':');
  if (colon > 0) {
    const known = knownLabel(line.slice(0, colon));
    if (known) return { def: known.def, custom: '', number: known.number, repeat: known.repeat, rest: line.slice(colon + 1).trim() };
  }
  const dot = /^([^\s.]{1,13})\.\s+(\S.*)$/.exec(line);
  if (dot) {
    const known = knownLabel(dot[1]);
    if (known) return { def: known.def, custom: '', number: known.number, repeat: known.repeat, rest: dot[2].trim() };
  }
  return null;
}

function looksInstrumental(name: string): boolean {
  return /\b(?:solo|szolo|gitarszolo|instr\w*|intro|outro|interlude|kozjatek|break|riff)\b/.test(foldText(name));
}

const HU_WORDS = [
  'az', 'egy', 'nem', 'hogy', 'meg', 'csak', 'vagy', 'mint', 'ha', 'te', 'en', 'es', 'mar', 'van', 'volt', 'lesz', 'ez', 'itt', 'most', 'minden',
  'de', 'mert', 'ami', 'aki', 'ki', 'mi', 'majd', 'ne', 'sem', 'nincs', 'kell', 'el', 'fel',
];
const EN_WORDS = [
  'the', 'and', 'you', 'my', 'me', 'of', 'to', 'in', 'love', "i'm", "don't", 'it', 'your', 'we', 'with', 'for', 'on', 'that', 'all',
  'i', 'are', 'was', 'this', 'but', 'not', 'when', 'what', 'they', 'by', 'one', 'no', 'so', 'her', 'his', 'she', 'he',
];

/** `hu` or `en` from the letters and the small words; `fallback` when the text says neither. */
export function detectLang(lines: string[], fallback: string): string {
  const text = lines.join(' ').toLowerCase().replace(/[’‘]/g, "'");
  const letters = (text.match(/[a-z\u00e0-\u017f]/g) || []).length || 1;
  const accents = (text.match(/[áéíóöőúüű]/g) || []).length;
  if (accents / letters > 0.02) return 'hu';
  const seen: { [word: string]: boolean } = {};
  (text.match(/[a-z\u00e0-\u017f']+/g) || []).forEach((word) => {
    seen[word.normalize('NFD').replace(/[\u0300-\u036f]/g, '')] = true;
  });
  const count = (list: string[]): number => list.filter((word) => seen[word]).length;
  const english = count(EN_WORDS);
  const hungarian = count(HU_WORDS);
  if (english >= 4 && english > hungarian) return 'en';
  if (hungarian >= 3 && hungarian > english) return 'hu';
  return fallback;
}

function clock(seconds: number): string {
  const whole = Math.max(1, Math.round(seconds));
  return Math.floor(whole / 60) + ':' + (whole % 60 < 10 ? '0' : '') + (whole % 60);
}

function validTime(text: string): boolean {
  return /^\d{1,2}:[0-5]\d$/.test(text) && text !== '0:00' && text !== '00:00';
}

function sentenceCase(text: string): string {
  if (text !== text.toUpperCase() && text !== text.toLowerCase()) return text;
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

function empty(native: boolean): ImportResult {
  return { text: '', native, title: '', artist: '', lang: '', sections: 0, lines: 0, reused: 0, chords: 0, dropped: 0, estimated: false };
}

/** A song in the stored format: a header of `key: value` lines, `---`, and at least one `[Section]`. */
function readNative(lines: string[]): ImportResult | null {
  let separator = -1;
  for (let i = 0; i < lines.length && separator < 0; i++) if (isSeparator(lines[i])) separator = i;
  if (separator < 0) return null;
  let keys = 0;
  for (let i = 0; i < separator; i++) {
    const raw = lines[i].trim();
    if (raw === '') continue;
    const match = /^([^:\s][^:]*?)\s*:\s*(.*)$/.exec(raw);
    if (!match) return null;
    if (/^(?:title|artist|lang|key|duration)$/i.test(match[1])) keys++;
  }
  if (keys === 0) return null;
  let sections = 0;
  let lyricLines = 0;
  for (let i = separator + 1; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (/^\[[^\]]+\]/.test(raw)) sections++;
    else if (raw !== '' && raw.charAt(0) !== '{') lyricLines++;
  }
  if (sections === 0) return null;
  const text = lines.map((line) => line.replace(/\s+$/, '')).join('\n').replace(/\n+$/, '') + '\n';
  const parts = splitSource(text);
  const result = empty(true);
  result.text = text;
  result.title = parts.meta.title;
  result.artist = parts.meta.artist;
  result.lang = parts.meta.lang;
  result.sections = sections;
  result.lines = lyricLines;
  return result;
}

/**
 * `raw` is what was pasted. `fallbackLang` (`hu` or `en`) names the sections
 * and becomes the song's language when the text itself does not tell.
 */
export function importSong(raw: string, fallbackLang: string): ImportResult {
  const rawLines = toLines(raw);
  const native = readNative(rawLines);
  if (native) return native;

  const result = empty(false);

  // Pass 0: chords and page furniture go, blank lines stay as stanza breaks.
  // A removed line is not a blank line: it does not split the stanza it stood in.
  let last = rawLines.length - 1;
  while (last >= 0 && rawLines[last].trim() === '') last--;
  // Genius glues its "Embed" button to the last lyric line.
  if (last >= 0 && /\S\d*Embed$/.test(rawLines[last])) rawLines[last] = rawLines[last].replace(/\d*Embed$/, '');

  let realChords = false;
  for (let i = 0; i < rawLines.length && !realChords; i++) {
    const line = rawLines[i];
    if (line.trim() === '') continue;
    if (chordLine(line) === 2) realChords = true;
    else if (stripInlineChords(line) !== line) realChords = true;
  }

  const tokens: Token[] = [];
  rawLines.forEach((rawLine) => {
    if (rawLine.trim() === '') {
      tokens.push({ kind: 'blank' });
      return;
    }
    const chord = chordLine(rawLine);
    if (chord === 2 || (chord === 1 && realChords)) {
      result.chords++;
      tokens.push({ kind: 'gone' });
      return;
    }
    let line = rawLine;
    const stripped = stripInlineChords(line);
    if (stripped !== line) {
      result.chords++;
      line = stripped;
    }
    line = cleanLine(line);
    if (line === '') {
      tokens.push({ kind: 'gone' });
      return;
    }
    // A rule, a row of stars, tablature: nothing to sing.
    if (!REPEAT.test(line) && (!/[A-Za-z0-9\u00c0-\u024f]/.test(line) || TAB.test(line))) {
      result.dropped++;
      tokens.push({ kind: 'gone' });
      return;
    }
    if (JUNK.some((pattern) => pattern.test(line))) {
      result.dropped++;
      tokens.push({ kind: 'gone' });
      return;
    }
    tokens.push({ kind: 'text', text: line });
  });

  // Some sheets have an empty paragraph after every line and two between stanzas.
  // There a single blank line is not a stanza break.
  const runs: number[] = [];
  let blanks = 0;
  tokens.forEach((token) => {
    if (token.kind === 'blank') {
      blanks++;
      return;
    }
    if (token.kind === 'text') runs.push(blanks);
    blanks = 0;
  });
  const inner = runs.slice(1);
  const doubleSpaced = inner.length >= 8 && inner.filter((run) => run >= 1).length / inner.length > 0.85;
  const need = doubleSpaced ? 2 : 1;

  // The head: a title line and `key: value` lines above the lyrics.
  let title = '';
  let artist = '';
  let duration = '';
  let key = '';
  const firstText = (): number => {
    for (let i = 0; i < tokens.length; i++) if (tokens[i].kind === 'text') return i;
    return -1;
  };
  const textAt = (index: number): string => {
    const token = tokens[index];
    return token && token.kind === 'text' ? token.text : '';
  };
  /** Lines of the paragraph that starts at `index`, and whether text follows it. */
  const isKeyLine = (text: string): boolean => {
    const match = /^([^:]{1,16}):\s*(.+)$/.exec(text);
    if (!match) return false;
    const name = foldText(match[1]);
    if (!Object.prototype.hasOwnProperty.call(HEAD_KEYS, name)) return false;
    return HEAD_KEYS[name] !== 'duration' || validTime(match[2].trim());
  };
  const paragraph = (index: number, pastKeys?: boolean): { lines: number; more: boolean } => {
    let lines = 0;
    let gap = 0;
    let i = index;
    for (; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.kind === 'blank') {
        gap++;
        if (gap >= need) break;
      } else {
        gap = 0;
        if (token.kind === 'text' && !(pastKeys && lines > 0 && isKeyLine(token.text))) lines++;
      }
    }
    let more = false;
    for (; i < tokens.length; i++) if (tokens[i].kind === 'text') more = true;
    return { lines, more };
  };
  const headKeys = (): void => {
    for (;;) {
      const at = firstText();
      if (at < 0) return;
      const match = /^([^:]{1,16}):\s*(.+)$/.exec(textAt(at));
      if (!match || !isKeyLine(textAt(at))) return;
      const what = HEAD_KEYS[foldText(match[1])];
      const value = match[2].trim();
      if (what === 'title' && title === '') title = value;
      else if (what === 'artist' && artist === '') artist = value;
      else if (what === 'duration') duration = value;
      else if (what === 'key') key = value;
      else if (what === 'drop') result.dropped++;
      tokens[at] = { kind: 'gone' };
    }
  };

  headKeys();
  const at = firstText();
  if (at >= 0 && title === '') {
    let head = textAt(at).replace(/^\d+\s+Contributors?\s*/i, '');
    const here = paragraph(at, true);
    const mark = REPEAT.test(head) || readLabel(head) !== null || head.charAt(0) === '[' || head.charAt(0) === '{';
    if (here.lines === 1 && here.more && !mark && head.length <= 80) {
      let found = false;
      let time = '';
      const timed = /\s*[[(]?(\d{1,2}:[0-5]\d)[\])]?$/.exec(head);
      if (timed && timed.index > 0 && validTime(timed[1])) {
        time = timed[1];
        head = head.slice(0, timed.index).trim();
        found = true;
      }
      const suffix = /\s+(?:lyrics|dalsz[oö]veg|songtext)$/i.exec(head);
      if (suffix && suffix.index > 0) {
        head = head.slice(0, suffix.index).trim();
        found = true;
      }
      let newTitle = head;
      let newArtist = '';
      const dash = /^(.{2,60}?)\s+[-–—]\s+(.{1,60})$/.exec(head);
      const slash = /^(.{2,60}?)\s*\/\s*([^/]{2,40})$/.exec(head);
      if (dash) {
        newArtist = dash[1].trim();
        newTitle = dash[2].trim();
        found = true;
      } else if (slash) {
        newTitle = slash[1].trim();
        newArtist = slash[2].trim();
        found = true;
      }
      // A short line alone above a stanza is the title, not a one-line verse.
      if (!found) {
        let next = at + 1;
        while (next < tokens.length && (tokens[next].kind !== 'text' || isKeyLine(textAt(next)))) next++;
        found = head.length <= 60 && !/[,;]$/.test(head) && paragraph(next).lines >= 2;
      }
      if (found && newTitle !== '') {
        title = sentenceCase(newTitle.replace(/^["“”„]+|["“”„]+$/g, '').trim());
        if (artist === '') artist = newArtist.replace(/^["“”„]+|["“”„]+$/g, '').trim();
        if (duration === '') duration = time;
        tokens[at] = { kind: 'gone' };
        headKeys();
      }
    }
  }

  // Pass 1: stanzas, split at blank lines and at section marks.
  const stanzas: Stanza[] = [];
  let current: Stanza | null = null;
  const start = (kind: Kind, label: LabelDef | null, number: string): Stanza => {
    const stanza: Stanza = { kind, label, number, repeat: 1, lines: [], ref: null, name: '', time: '' };
    stanzas.push(stanza);
    current = stanza;
    return stanza;
  };

  blanks = 0;
  tokens.forEach((token) => {
    if (token.kind === 'blank') {
      blanks++;
      if (blanks >= need) current = null;
      return;
    }
    blanks = 0;
    if (token.kind === 'gone') return;
    const line = token.text;

    const repeat = repeatCount(REPEAT.exec(line));
    if (repeat > 0) {
      const target: Stanza | null = current || (stanzas.length > 0 ? stanzas[stanzas.length - 1] : null);
      if (target && repeat > 1) {
        target.repeat = repeat;
        return;
      }
      if (repeat <= 1) return;
    }

    const label = readLabel(line);
    if (label) {
      const kind: Kind = label.def ? label.def.kind : 'custom';
      const stanza = start(kind, label.def, label.number);
      if (!label.def) stanza.name = label.custom;
      stanza.repeat = label.repeat;
      const rest = label.rest || '';
      const restRepeat = repeatCount(REPEAT.exec(rest));
      if (restRepeat > 0) {
        if (restRepeat > 1) stanza.repeat = restRepeat;
      } else if (rest !== '' && chordLine(rest) === 0) {
        // A sentence after "Solo:" is a remark worth keeping; a word or two there is not sung.
        if (kind !== 'inst' || rest.split(/\s+/).length > 3) stanza.lines.push(rest);
      }
      if (kind === 'inst' && stanza.lines.length === 0) current = null;
      return;
    }

    const target: Stanza = current || start(null, null, '');
    target.lines.push(line);
  });

  const lyricLines = stanzas.reduce((list: string[], stanza) => list.concat(stanza.lines), []);
  if (lyricLines.length === 0) return result;

  const lang = detectLang(lyricLines, fallbackLang === 'en' ? 'en' : 'hu');
  const pick = (label: LabelDef): string => (lang === 'hu' ? label.hu : label.en);

  // Pass 2: stanzas that come back. Word for word, or as "First words…" on a line of its own.
  const keys = stanzas.map((stanza) => foldText(stanza.lines.join(' ')));
  stanzas.forEach((stanza, i) => {
    if (stanza.kind === 'inst') return;
    if (stanza.lines.length === 1 && ELLIPSIS.test(stanza.lines[0])) {
      const stem = foldText(stanza.lines[0].replace(ELLIPSIS, ''));
      if (stem.length >= 6) {
        for (let j = i - 1; j >= 0 && !stanza.ref; j--) {
          if (!stanzas[j].ref && stanzas[j].lines.length > 1 && keys[j].indexOf(stem) === 0) stanza.ref = stanzas[j];
        }
      }
    } else if (stanza.lines.length > 0) {
      for (let j = 0; j < i && !stanza.ref; j++) {
        if (!stanzas[j].ref && stanzas[j].lines.length > 0 && keys[j] === keys[i] && keys[i].length > 12) stanza.ref = stanzas[j];
      }
    }
  });

  // A chorus mark with no text ("Refr:") repeats the latest chorus.
  let lastChorus: Stanza | null = null;
  stanzas.forEach((stanza) => {
    if (stanza.kind !== 'chorus') return;
    if (stanza.lines.length > 0) {
      if (!stanza.ref) lastChorus = stanza;
    } else if (lastChorus) {
      stanza.ref = lastChorus;
    }
  });

  // Pass 3: names. A stanza that comes back unchanged is the chorus, unless the text names one.
  const counts: number[] = stanzas.map(() => 0);
  stanzas.forEach((stanza) => {
    if (stanza.ref) counts[stanzas.indexOf(stanza.ref)]++;
  });
  const labelledChorus = stanzas.some((stanza) => stanza.kind === 'chorus' && stanza.lines.length > 0);
  const repeated = stanzas
    .map((_stanza, i) => i)
    .filter((i) => counts[i] > 0 && stanzas[i].kind === null)
    .sort((a, b) => counts[b] - counts[a] || a - b);
  // "Refr." in a text that never names its chorus points at the stanza that comes back most.
  if (!labelledChorus && repeated.length > 0) {
    stanzas.forEach((stanza, i) => {
      if (stanza.kind === 'chorus' && stanza.lines.length === 0 && !stanza.ref && repeated[0] < i) stanza.ref = stanzas[repeated[0]];
    });
  }
  let verse = 0;
  let extraChorus = 0;
  stanzas.forEach((stanza, i) => {
    if (stanza.ref) return;
    if (stanza.kind === 'custom') return;
    if (stanza.label && (stanza.kind === 'chorus' || stanza.kind === 'part' || stanza.kind === 'inst')) {
      stanza.name = pick(stanza.label) + (stanza.number ? ' ' + stanza.number : '');
    } else if (stanza.label && stanza.kind === 'verse') {
      verse = stanza.number ? parseInt(stanza.number, 10) : verse + 1;
      stanza.name = pick(stanza.label) + ' ' + verse;
    } else if (repeated.indexOf(i) >= 0 && !labelledChorus && i === repeated[0]) {
      stanza.name = pick(CHORUS);
    } else if (repeated.indexOf(i) >= 0) {
      extraChorus++;
      stanza.name = pick(CHORUS) + ' ' + (extraChorus + 1);
    } else {
      verse++;
      stanza.name = pick(VERSE) + ' ' + verse;
    }
  });

  // The same name on two different written-out stanzas would make a later bare
  // header reuse the wrong one, so later ones get a letter.
  const seen: { [name: string]: number } = {};
  stanzas.forEach((stanza) => {
    if (stanza.ref || stanza.lines.length === 0) return;
    const nameKey = stanza.name.toLowerCase();
    const n = seen[nameKey] || 0;
    seen[nameKey] = n + 1;
    if (n > 0) stanza.name = stanza.name + ' ' + 'bcdefgh'.charAt(Math.min(n - 1, 6));
  });

  // An instrumental mark has no lines to take its time from: it gets a guess.
  const written: { [name: string]: boolean } = {};
  stanzas.forEach((stanza) => {
    if (stanza.ref) return;
    if (stanza.lines.length > 0) {
      written[stanza.name.toLowerCase()] = true;
      return;
    }
    const instrumental = stanza.kind === 'inst' || (stanza.kind === 'custom' && !written[stanza.name.toLowerCase()] && looksInstrumental(stanza.name));
    if (instrumental) stanza.time = /^(?:intro|outro)\b/i.test(stanza.name) ? INTRO_TIME : INSTRUMENTAL_TIME;
  });

  // The same stanza twice in a row is one section sung twice.
  const merged: Stanza[] = [];
  stanzas.forEach((stanza) => {
    const before = merged.length > 0 ? merged[merged.length - 1] : null;
    if (before && stanza.ref && (before.ref || before) === stanza.ref) {
      before.repeat = Math.min(99, before.repeat + stanza.repeat);
      result.reused++;
      return;
    }
    // Two bare marks of one name in a row, with nothing known to repeat: still one section twice.
    if (before && !stanza.ref && !before.ref && stanza.lines.length === 0 && before.lines.length === 0 && stanza.time === '' && before.time === '' && stanza.name.toLowerCase() === before.name.toLowerCase()) {
      before.repeat = Math.min(99, before.repeat + stanza.repeat);
      return;
    }
    if (stanza.ref) result.reused++;
    merged.push(stanza);
  });

  // Pass 4: write.
  const blocks: Block[] = merged.map((stanza) => {
    const block = emptyBlock(stanza.ref ? stanza.ref.name : stanza.name);
    block.repeat = stanza.repeat;
    block.time = stanza.time;
    if (!stanza.ref) {
      block.body = stanza.lines
        // A lyric line must not read as a section header or a time.
        .map((line) => (line.charAt(0) === '[' || line.charAt(0) === '{' ? '(' + line.slice(1).replace(/[\]}]/, ')') : line))
        .join('\n');
      result.lines += stanza.lines.length;
    }
    return block;
  });
  const flow = joinFlow(blocks).text;

  const meta = emptyMeta();
  meta.title = title;
  meta.artist = artist;
  meta.lang = lang;
  meta.key = key;
  meta.duration = duration;
  if (duration === '') {
    // Four seconds a line plus the timed blocks: the same guess the editor offers.
    meta.duration = '1';
    const loaded = loadSong(joinSource(meta, flow));
    meta.duration = loaded.timeline ? clock(loaded.timeline.total) : '';
    if (meta.duration !== '') {
      meta.other = ESTIMATED;
      result.estimated = true;
    }
  }

  result.text = joinSource(meta, flow);
  result.title = title;
  result.artist = artist;
  result.lang = lang;
  result.sections = blocks.length;
  return result;
}
