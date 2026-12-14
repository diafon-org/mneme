/**
 * The lyrics part of a song as a list of sections that a form can edit, and
 * back to text. Pure functions. The text stays the stored form: `joinFlow`
 * writes exactly what the parser reads.
 */
export interface Block {
  /** False only for text that stands before the first `[Name]`. */
  header: boolean;
  name: string;
  /** 1 when the header has no `x2`. */
  repeat: number;
  /** What stands between the braces of the header, as typed; empty for none. */
  time: string;
  /** Anything else after the name: the parser reports it, the form keeps it. */
  extra: string;
  /** The lines of the section as free text: lyrics, blank lines, `{m:ss}` pauses. */
  body: string;
}

export interface JoinedFlow {
  text: string;
  /** First line of each block in `text`, 1-based. */
  starts: number[];
}

export function emptyBlock(name: string): Block {
  return { header: true, name, repeat: 1, time: '', extra: '', body: '' };
}

function isHeader(line: string): boolean {
  return line.trim().charAt(0) === '[';
}

function readHeader(line: string): Block {
  const raw = line.trim();
  const block = emptyBlock('');
  const close = raw.indexOf(']');
  if (close < 0) {
    block.name = raw.slice(1).trim();
    return block;
  }
  block.name = raw.slice(1, close).trim();
  let rest = raw.slice(close + 1).trim();
  while (rest !== '') {
    const repeat = /^[xX×]\s*(\d+)/.exec(rest);
    const time = /^\{([^}]*)\}/.exec(rest);
    if (repeat && parseInt(repeat[1], 10) >= 1 && parseInt(repeat[1], 10) <= 99) {
      block.repeat = parseInt(repeat[1], 10);
      rest = rest.slice(repeat[0].length).trim();
    } else if (time) {
      block.time = time[1].trim();
      rest = rest.slice(time[0].length).trim();
    } else {
      block.extra = rest;
      rest = '';
    }
  }
  return block;
}

/** Leading blank lines mean nothing to the parser; one trailing blank line is the usual gap before the next header. */
function bodyOf(lines: string[], last: boolean): string {
  let from = 0;
  let to = lines.length;
  while (from < to && lines[from].trim() === '') from++;
  if (last) while (to > from && lines[to - 1].trim() === '') to--;
  else if (to > from && lines[to - 1].trim() === '') to--;
  return lines.slice(from, to).join('\n');
}

export function splitFlow(flow: string): Block[] {
  const lines = flow.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let current: Block | null = null;
  let held: string[] = [];
  const close = (last: boolean): void => {
    const body = bodyOf(held, last);
    if (current) {
      current.body = body;
      blocks.push(current);
    } else if (body !== '') {
      const loose = emptyBlock('');
      loose.header = false;
      loose.body = body;
      blocks.push(loose);
    }
    held = [];
  };
  lines.forEach((line) => {
    if (isHeader(line)) {
      close(false);
      current = readHeader(line);
    } else {
      held.push(line);
    }
  });
  close(true);
  return blocks;
}

export function headerLine(block: Block): string {
  const time = block.time.trim();
  return (
    '[' + block.name.replace(/[\[\]\n]/g, ' ').trim() + ']' +
    (block.repeat > 1 ? ' x' + block.repeat : '') +
    (time !== '' ? ' {' + time.replace(/[{}]/g, '') + '}' : '') +
    (block.extra !== '' ? ' ' + block.extra : '')
  );
}

export function joinFlow(blocks: Block[]): JoinedFlow {
  const lines: string[] = [];
  const starts: number[] = [];
  blocks.forEach((block, i) => {
    if (i > 0) lines.push('');
    starts.push(lines.length + 1);
    if (block.header) lines.push(headerLine(block));
    if (block.body !== '') block.body.replace(/\r\n?/g, '\n').split('\n').forEach((line) => lines.push(line));
  });
  return { text: lines.join('\n') + '\n', starts };
}

/** The block that line `line` of the joined text belongs to, or -1. */
export function blockAt(starts: number[], line: number): number {
  let found = -1;
  for (let i = 0; i < starts.length; i++) if (starts[i] <= line) found = i;
  return found;
}
