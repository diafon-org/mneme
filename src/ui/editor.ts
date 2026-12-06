import { LibrarySong, NEW_SONG_TEMPLATE } from '../library';
import { loadSong } from '../song';
import { Meta, coverUrl, emptyMeta, headerLines, joinSource, splitSource } from '../song/source';
import { el, formatTime } from './dom';
import { icon } from './icons';

export interface EditorHost {
  /** Stores the text. `id` is null for a new song. Resolves with the song's id. */
  save(id: string | null, text: string): Promise<string>;
  remove(id: string): Promise<void>;
  /** The editor closed. `id` is the song to show, or null if nothing changed. */
  closed(id: string | null): void;
}

export interface Editor {
  /** Opens a song's source, or a template for a new song when `entry` is null. */
  open(entry: LibrarySong | null): void;
  isOpen(): boolean;
}

function pill(className: string, text: string, onPress: () => void): HTMLButtonElement {
  const node = el('button', 'pill ' + className, text);
  node.type = 'button';
  node.addEventListener('click', onPress);
  return node;
}

interface FieldSpec {
  key: keyof Meta;
  label: string;
  hint?: string;
  half?: boolean;
}

const DURATION_HINT = 'm:ss. Drives the scroll speed.';
/** The header line the import leaves on a song whose length was worked out from its line count. */
const ESTIMATED = 'meta: duration estimated, check';

const FIELDS: FieldSpec[] = [
  { key: 'title', label: 'Title' },
  { key: 'artist', label: 'Artist' },
  { key: 'duration', label: 'Duration', hint: DURATION_HINT, half: true },
  { key: 'cover', label: 'Cover picture', hint: 'An https address. Shown when online, kept for offline once seen.' },
];

/**
 * A song in two parts: Info (the header as a form) and Lyrics (the flow as
 * text). Both are joined and checked by the parser on every change.
 */
export function createEditor(root: HTMLElement, host: EditorHost): Editor {
  const overlay = el('div', 'overlay');
  overlay.style.display = 'none';
  const sheet = el('div', 'sheet');
  overlay.appendChild(sheet);
  root.appendChild(overlay);

  const head = el('div', 'sheet-head');
  const title = el('h1', 'sheet-title');
  const status = el('span', 'sheet-count');
  // At the foot of the Info form, away from Save and Cancel, and it asks first.
  const remove = pill('delete', 'Delete this song', () => {
    if (current === null) return;
    const name = inputs.title.value.trim() || 'this song';
    if (!window.confirm('Delete “' + name + '”?\n\nIt is removed from this device, and from the song repository at the next sync.')) return;
    host.remove(current).then(() => close(null, true));
  });
  // Closing never loses work without a word: it asks, but only when something changed.
  const leave = (): void => {
    if (text() !== pristine && !window.confirm('Close without saving the changes?')) return;
    close(null, false);
  };
  const cancel = el('button', 'sq');
  cancel.type = 'button';
  cancel.setAttribute('aria-label', 'Close');
  cancel.innerHTML = icon('close', 24);
  cancel.addEventListener('click', leave);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) leave();
  });
  const save = pill('primary', 'Save', () => {
    if (save.disabled) return;
    save.disabled = true;
    host.save(current, text()).then(
      (id) => close(id, true),
      () => check(),
    );
  });
  const tabs = el('div', 'tabs');
  const tabLyrics = el('button', 'tab', 'Lyrics');
  const tabInfo = el('button', 'tab', 'Info');
  tabLyrics.type = 'button';
  tabInfo.type = 'button';
  tabLyrics.addEventListener('click', () => show('lyrics'));
  tabInfo.addEventListener('click', () => show('info'));
  tabs.appendChild(tabLyrics);
  tabs.appendChild(tabInfo);
  head.appendChild(title);
  head.appendChild(tabs);
  head.appendChild(status);
  head.appendChild(save);
  head.appendChild(cancel);

  const area = el('textarea', 'source scroll');
  area.setAttribute('autocomplete', 'off');
  area.setAttribute('autocorrect', 'off');
  area.setAttribute('autocapitalize', 'sentences');
  area.spellcheck = false;
  const issues = el('div', 'issues scroll');
  const form = el('div', 'meta-form scroll');
  const inputs: { [key: string]: HTMLInputElement } = {};
  let durationHint: HTMLElement | null = null;
  FIELDS.forEach((spec) => {
    const field = el('label', 'field' + (spec.half ? ' half' : ''));
    field.appendChild(el('span', 'field-label', spec.label));
    const input = el('input');
    input.type = 'text';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('autocapitalize', spec.key === 'title' || spec.key === 'artist' ? 'words' : 'off');
    input.spellcheck = false;
    input.addEventListener('input', check);
    inputs[spec.key] = input;
    field.appendChild(input);
    if (spec.hint) {
      const hint = el('span', 'field-hint', spec.hint);
      if (spec.key === 'duration') durationHint = hint;
      field.appendChild(hint);
    }
    form.appendChild(field);
  });
  const langField = el('div', 'field half');
  langField.appendChild(el('span', 'field-label', 'Language'));
  const langs = el('div', 'tabs');
  const langButtons: { [lang: string]: HTMLButtonElement } = {};
  ['hu', 'en'].forEach((code) => {
    const node = el('button', 'tab', code === 'hu' ? 'Magyar' : 'English');
    node.type = 'button';
    node.addEventListener('click', () => {
      lang = code;
      check();
    });
    langButtons[code] = node;
    langs.appendChild(node);
  });
  langField.appendChild(langs);
  form.insertBefore(langField, inputs.duration.parentNode);
  const cover = el('img', 'cover-preview');
  cover.alt = '';
  cover.addEventListener('error', () => {
    cover.style.display = 'none';
  });
  cover.addEventListener('load', () => {
    cover.style.display = '';
  });
  form.insertBefore(cover, form.firstChild);
  form.appendChild(remove);

  const panes = el('div', 'editor-panes');
  panes.appendChild(area);
  panes.appendChild(form);
  const body = el('div', 'sheet-body editor-body');
  body.appendChild(panes);
  body.appendChild(issues);
  sheet.appendChild(head);
  sheet.appendChild(body);

  let open = false;
  let current: string | null = null;
  let original = '';
  /** The text as the editor opened with it: closing asks only when it differs. */
  let pristine = '';
  let lang = 'hu';
  let shownCover = '';
  // Header lines the form has no field for (mbid, meta): kept as they are, not shown.
  let otherLines = '';
  // The musical key has no field (nothing shows it); a song that has one keeps it.
  let keptKey = '';

  // A length typed by hand is no longer an estimate: the mark goes with the first change.
  const estimated = (): boolean => otherLines.split('\n').indexOf(ESTIMATED) >= 0;
  function showEstimate(): void {
    if (!durationHint) return;
    durationHint.textContent = estimated() ? 'Estimated from the number of lines, not measured. Type the real length (m:ss).' : DURATION_HINT;
    durationHint.className = 'field-hint' + (estimated() ? ' warn' : '');
  }
  inputs.duration.addEventListener('input', () => {
    if (!estimated()) return;
    otherLines = otherLines
      .split('\n')
      .filter((line) => line !== ESTIMATED)
      .join('\n');
    showEstimate();
    check();
  });

  function meta(): Meta {
    const value = emptyMeta();
    FIELDS.forEach((spec) => {
      value[spec.key] = inputs[spec.key].value;
    });
    value.lang = lang;
    value.key = keptKey;
    value.other = otherLines;
    return value;
  }

  function text(): string {
    return joinSource(meta(), area.value);
  }

  function show(tab: 'lyrics' | 'info'): void {
    const info = tab === 'info';
    area.style.display = info ? 'none' : '';
    form.style.display = info ? '' : 'none';
    tabLyrics.className = 'tab' + (info ? '' : ' on');
    tabInfo.className = 'tab' + (info ? ' on' : '');
    if (info) area.blur();
  }

  function issueRow(line: number, message: string, error: boolean, offset: number): HTMLElement {
    const inLyrics = line > offset;
    const row = el('div', 'issue' + (error ? ' error' : ''), (inLyrics ? 'Lyrics line ' + (line - offset) : 'Info') + ': ' + message);
    row.addEventListener('click', () => show(inLyrics ? 'lyrics' : 'info'));
    return row;
  }

  function check(): void {
    const fields = meta();
    const offset = headerLines(fields);
    const loaded = loadSong(joinSource(fields, area.value));
    Object.keys(langButtons).forEach((code) => {
      langButtons[code].className = 'tab' + (code === lang ? ' on' : '');
    });
    const address = coverUrl(fields.cover) || '';
    if (address !== shownCover) {
      shownCover = address;
      cover.style.display = 'none';
      if (address) cover.src = address;
      else cover.removeAttribute('src');
    }
    issues.textContent = '';
    loaded.errors.forEach((issue) => issues.appendChild(issueRow(issue.line, issue.message, true, offset)));
    loaded.warnings.forEach((issue) => issues.appendChild(issueRow(issue.line, issue.message, false, offset)));
    if (fields.cover.trim() !== '' && !address) issues.appendChild(issueRow(0, 'The cover picture must be an https address.', false, offset));
    // The file name of a new song is made from its title, so it needs one.
    const untitled = current === null && loaded.song !== null && fields.title.trim() === '';
    if (untitled) issues.insertBefore(issueRow(0, 'Give the song a title.', true, offset), issues.firstChild);
    const ok = loaded.song !== null && loaded.timeline !== null && !untitled;
    if (ok && loaded.song && loaded.timeline) {
      status.textContent = formatTime(loaded.timeline.total);
      status.className = 'sheet-count';
    } else {
      const count = loaded.errors.length + (untitled ? 1 : 0);
      status.textContent = count + (count === 1 ? ' error' : ' errors') + ', cannot be saved yet';
      status.className = 'sheet-count bad';
    }
    save.disabled = !ok || text() === original;
  }
  area.addEventListener('input', check);

  function close(id: string | null, changed: boolean): void {
    if (!open) return;
    open = false;
    area.blur();
    FIELDS.forEach((spec) => inputs[spec.key].blur());
    overlay.style.display = 'none';
    host.closed(changed ? id : null);
  }

  return {
    open(entry): void {
      open = true;
      current = entry ? entry.id : null;
      const parts = splitSource(entry ? entry.text : NEW_SONG_TEMPLATE);
      title.textContent = entry ? 'Edit song' : 'New song';
      remove.style.display = entry ? '' : 'none';
      FIELDS.forEach((spec) => {
        inputs[spec.key].value = parts.meta[spec.key];
      });
      lang = parts.meta.lang.toLowerCase() === 'en' ? 'en' : 'hu';
      otherLines = parts.meta.other;
      keptKey = parts.meta.key;
      showEstimate();
      area.value = parts.flow;
      // Compared in joined form, so reordering the header alone is not a change.
      original = text();
      pristine = original;
      overlay.style.display = '';
      // A new song starts with its title; an existing one with its lyrics.
      show(entry ? 'lyrics' : 'info');
      area.scrollTop = 0;
      form.scrollTop = 0;
      check();
      // A new song must be saveable as soon as it is valid, even though it equals the template at first.
      if (!entry) original = '';
    },
    isOpen: () => open,
  };
}
