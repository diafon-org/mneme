import { LibrarySong, newSongTemplate } from '../library';
import { t, tIssue } from '../i18n';
import { loadSong, parseTime } from '../song';
import { Block, blockAt, emptyBlock, joinFlow, splitFlow } from '../song/blocks';
import { ESTIMATED } from '../song/import';
import { Meta, emptyMeta, headerLines, joinSource, splitSource } from '../song/source';
import { ask, confirmAsk } from './dialog';
import { el, formatTime } from './dom';
import { icon } from './icons';
import { guideLine } from './lyrics';

export interface EditorHost {
  /** Stores the text. `id` is null for a new song. Resolves with the song's id. */
  save(id: string | null, text: string): Promise<string>;
  remove(id: string): Promise<void>;
  /** Takes the song off this device only. */
  forget(id: string): Promise<void>;
  /** The song repository has this song, so it can be removed here alone. */
  inRepository(id: string): boolean;
  /** The editor closed. `id` is the song to show, or null if nothing changed. */
  closed(id: string | null): void;
  /** Size of the lyric text in the reading view, in pixels at 1rem = 16px. */
  fontPx(): number;
}

/** Where the reading view stands: a section of the parsed song and a row of its lines. */
export interface EditPlace {
  section: number;
  row: number;
  /** The reading line, in pixels from the top of the column. */
  guide: number;
}

export interface Editor {
  /**
   * Opens a song for editing, or an empty one that needs a title and an artist when `entry` is null.
   * `draft` is the text a new song starts from (an import): it counts as unsaved work from the start.
   */
  open(entry: LibrarySong | null, at?: EditPlace, draft?: string): void;
  isOpen(): boolean;
}

function button(className: string, label: string, html: string, onPress: () => void): HTMLButtonElement {
  const node = el('button', className);
  node.type = 'button';
  node.setAttribute('aria-label', label);
  node.innerHTML = html;
  node.addEventListener('click', onPress);
  return node;
}

function plain(input: HTMLInputElement | HTMLTextAreaElement, capitals: string): void {
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('autocorrect', 'off');
  input.setAttribute('autocapitalize', capitals);
  input.spellcheck = false;
}

const durationHint = (): string => t('m:ss. The whole song; it drives the scroll speed.');
/** Seconds one tap on a section's − or + changes its time by. */
const TIME_STEP = 5;
/** The lyric languages by their codes, as the reading view shows them. */
export const LANG_LABELS: { [code: string]: string } = { hu: 'hu', en: 'en-US', 'en-gb': 'en-GB' };

interface Card {
  root: HTMLElement;
  name: HTMLInputElement;
  badge: HTMLElement;
  time: HTMLElement;
  body: HTMLTextAreaElement;
  issues: HTMLElement;
  /** Seconds per pass the section gets when it has no time of its own, or null when unknown. */
  auto: number | null;
}

/**
 * Editing happens where the song is read, and looks like it: the same two
 * header rows (title and artist become fields, the language a button), the
 * same column of section labels and lines in the same face and size, the
 * same rail (Close and Save). Nothing moves when the mode changes. What a
 * section has besides its name and lines (repeat, time, delete, a new
 * section after it) is in one bar that floats over the top of the column
 * for the section being worked on. The song's length and Delete are at the
 * foot. The text stays the stored form and the parser checks it on every change.
 */
export function createEditor(root: HTMLElement, host: EditorHost): Editor {
  const view = el('div', 'edit');
  view.style.display = 'none';
  const main = el('div', 'main');
  const header = el('div', 'header');
  const field = (className: string, placeholder: string): HTMLInputElement => {
    const input = el('input', className + ' edit-in');
    input.type = 'text';
    input.placeholder = placeholder;
    input.setAttribute('aria-label', placeholder);
    plain(input, 'words');
    input.addEventListener('input', check);
    return input;
  };
  const inputs: { [key: string]: HTMLInputElement } = {};
  inputs.title = field('title', t('Title'));
  const status = el('button', 'edit-status');
  status.type = 'button';
  header.appendChild(inputs.title);
  header.appendChild(status);
  const sub = el('div', 'sub');
  const subInfo = el('div', 'sub-info');
  inputs.artist = field('sub-artist', t('Artist'));
  // A drop-down where the reading view names the language.
  const langButton = el('select', 'edit-lang');
  langButton.setAttribute('aria-label', t('Lyrics language'));
  Object.keys(LANG_LABELS).forEach((code) => {
    const option = el('option', '', LANG_LABELS[code]);
    option.value = code;
    langButton.appendChild(option);
  });
  langButton.addEventListener('change', () => {
    lang = langButton.value;
    check();
  });
  subInfo.appendChild(inputs.artist);
  subInfo.appendChild(langButton);
  sub.appendChild(subInfo);

  const body = el('div', 'edit-body');
  const list = el('div', 'edit-list scroll');
  const sections = el('div', 'edit-sections');
  // Before the first section and after the last: a new one.
  const firstAdder = button('adder first', t('Add a section here'), icon('plus', 18) + '<span>' + t('Section') + '</span>', () => addAt(0));
  const lastAdder = button('adder', t('Add a section here'), icon('plus', 18) + '<span>' + t('Section') + '</span>', () => addAt(blocks.length));
  // The foot: the length, which is easier to give once the lines are in, and Delete.
  const foot = el('div', 'card edit-foot');
  list.appendChild(firstAdder);
  list.appendChild(sections);
  list.appendChild(lastAdder);
  list.appendChild(foot);

  // The bar of the section being worked on. It floats, so showing it moves nothing.
  const tools = el('div', 'edit-tools');
  tools.style.display = 'none';
  const repeat = el('span', 'step-value');
  const repeats = el('div', 'stepper');
  const less = button('step', t('Fewer repeats'), '−', () => {
    if (!activeBlock) return;
    activeBlock.repeat = Math.max(1, activeBlock.repeat - 1);
    check();
  });
  repeats.appendChild(less);
  repeats.appendChild(repeat);
  repeats.appendChild(
    button('step', t('More repeats'), '+', () => {
      if (!activeBlock) return;
      activeBlock.repeat = Math.min(99, activeBlock.repeat + 1);
      check();
    }),
  );
  const time = el('input', 'card-time');
  time.type = 'text';
  time.setAttribute('aria-label', t('Time of this section, m:ss. Empty: its share of the song.'));
  plain(time, 'off');
  time.addEventListener('input', () => {
    if (!activeBlock) return;
    activeBlock.time = time.value;
    check();
  });
  const times = el('div', 'stepper');
  times.appendChild(button('step', t('Shorter'), '−', () => stepTime(-TIME_STEP)));
  times.appendChild(time);
  times.appendChild(button('step', t('Longer'), '+', () => stepTime(TIME_STEP)));
  const drop = button('card-del', t('Delete this section'), icon('trash', 22), () => {
    const block = activeBlock;
    if (!block) return;
    const go = (): void => {
      blocks.splice(blocks.indexOf(block), 1);
      activeBlock = null;
      renderCards();
      check();
    };
    if (block.body.trim() === '') go();
    else {
      confirmAsk(t('Delete the section “{0}”?', block.name.trim() || t('No name')), [t('Its lines go with it.')], t('Delete'), t('Keep'), true).then((yes) => {
        if (yes) go();
      });
    }
  });
  const addAfter = button('step add', t('Add a section here'), icon('plus', 20), () => {
    addAt(activeBlock ? blocks.indexOf(activeBlock) + 1 : blocks.length);
  });
  tools.appendChild(repeats);
  tools.appendChild(times);
  tools.appendChild(drop);
  tools.appendChild(el('span', 'edit-tools-gap'));
  tools.appendChild(addAfter);
  body.appendChild(list);
  body.appendChild(tools);
  main.appendChild(header);
  main.appendChild(sub);
  main.appendChild(body);

  // The rail keeps its place; while editing it holds Close and Save.
  const rail = el('div', 'rail edit-rail');
  const cancel = button('rb', t('Close'), icon('close', 26), () => leave());
  const save = button('rb play', t('Save'), icon('save', 28), () => {
    if (save.disabled) return;
    save.disabled = true;
    host.save(current, text()).then(
      (id) => close(id, true),
      () => check(),
    );
  });
  // Both at the top: the keyboard covers the lower half of the screen.
  rail.appendChild(cancel);
  rail.appendChild(save);
  rail.appendChild(el('div', 'edit-rail-gap'));
  view.appendChild(main);
  view.appendChild(rail);
  root.appendChild(view);

  // Foot
  const infoIssues = el('div', 'info-issues');
  const lengthField = el('label', 'field half');
  lengthField.appendChild(el('span', 'field-label', t('Song length')));
  inputs.duration = el('input');
  inputs.duration.type = 'text';
  inputs.duration.placeholder = t('m:ss');
  plain(inputs.duration, 'off');
  inputs.duration.addEventListener('input', check);
  lengthField.appendChild(inputs.duration);
  const lengthHint = el('span', 'field-hint');
  lengthField.appendChild(lengthHint);
  foot.appendChild(lengthField);
  // For a song nobody has timed yet: better a marked guess than no song.
  const guess = button('pill estimate', t('Estimate from the lines'), t('Estimate from the lines'), () => {
    const fields = meta();
    fields.duration = '1';
    const loaded = loadSong(joinSource(fields, joinFlow(blocks).text));
    if (!loaded.timeline || loaded.timeline.total < 1) return;
    inputs.duration.value = formatTime(Math.round(loaded.timeline.total));
    if (!estimated()) otherLines = (otherLines === '' ? '' : otherLines + '\n') + ESTIMATED;
    check();
  });
  foot.appendChild(guess);
  foot.appendChild(infoIssues);
  // At the foot of the column, away from Save, and it asks first.
  const remove = button('pill delete', t('Delete this song'), t('Delete this song'), () => {
    const id = current;
    if (id === null) return;
    const name = inputs.title.value.trim() || t('this song');
    const gone = (): void => close(null, true);
    // A song the repository has can leave this device alone, or go from both.
    if (host.inRepository(id)) {
      ask({
        title: t('Delete “{0}”?', name),
        text: [
          t('From this device only: it stays in the song repository and comes back with the next sync.'),
          t('Everywhere: it is removed from this device, and from the song repository at the next sync.'),
        ],
        choices: [
          { id: 'keep', label: t('Keep'), kind: 'primary' },
          { id: 'device', label: t('From this device only') },
          { id: 'all', label: t('Everywhere'), kind: 'danger' },
        ],
        dismiss: 'keep',
      }).then((answer) => {
        if (answer === 'device') host.forget(id).then(gone);
        else if (answer === 'all') host.remove(id).then(gone);
      });
      return;
    }
    confirmAsk(t('Delete “{0}”?', name), [t('It is removed from this device. It was never uploaded, so nothing else has it.')], t('Delete'), t('Keep'), true).then((yes) => {
      if (yes) host.remove(id).then(gone);
    });
  });
  list.appendChild(remove);

  let open = false;
  let current: string | null = null;
  let blocks: Block[] = [];
  let cards: Card[] = [];
  /** The section the bar belongs to: the one last touched. */
  let activeBlock: Block | null = null;
  /** The joined text as the editor opened with it: only a real change can be saved or lost. */
  let pristine = '';
  let lang = 'hu';
  // Header lines the form has no field for (mbid, meta): kept as they are, not shown.
  let otherLines = '';
  // The musical key and the cover picture have no field (nothing shows them); a song that has them keeps them.
  let keptKey = '';
  let keptCover = '';
  /** Where the first problem is: a card to scroll to, or the title, artist or length. */
  let firstProblem: Card | 'info' | null = null;
  /** Card of each section of the parsed song, for opening where the reading view stood. */
  let sectionCards: number[] = [];
  /** Lyric text size, as the reading view has it. */
  let fontEm = 1;

  // A length typed by hand is no longer an estimate: the mark goes with the first change.
  const estimated = (): boolean => otherLines.split('\n').indexOf(ESTIMATED) >= 0;
  inputs.duration.addEventListener('input', () => {
    if (!estimated()) return;
    otherLines = otherLines
      .split('\n')
      .filter((line) => line !== ESTIMATED)
      .join('\n');
    check();
  });

  function meta(): Meta {
    const value = emptyMeta();
    value.title = inputs.title.value;
    value.artist = inputs.artist.value;
    value.duration = inputs.duration.value;
    value.lang = lang;
    value.key = keptKey;
    value.cover = keptCover;
    value.other = otherLines;
    return value;
  }

  function text(): string {
    return joinSource(meta(), joinFlow(blocks).text);
  }

  /** Title and artist are what a new song must have; an older song may have no artist. */
  const missing = (key: 'title' | 'artist'): boolean => inputs[key].value.trim() === '' && (key === 'title' || current === null);

  // Sections

  /** Each text box is as tall as its text: the column scrolls, not the boxes. One pass of writes, one of reads. */
  function fit(areas: HTMLTextAreaElement[]): void {
    // An empty box is as high as the reading view's instrumental block (style sheet), not a line of lyrics.
    areas.forEach((area) => {
      area.className = area.value === '' ? 'ebody empty' : 'ebody';
      area.style.height = area.value === '' ? '' : 'auto';
    });
    const heights = areas.map((area) => (area.value === '' ? 0 : area.scrollHeight));
    areas.forEach((area, i) => {
      if (area.value !== '') area.style.height = heights[i] + 'px';
    });
  }

  function addAt(at: number): void {
    const block = emptyBlock('');
    blocks.splice(at, 0, block);
    activeBlock = block;
    renderCards();
    check();
    cards[at].name.focus();
  }

  function stepTime(delta: number): void {
    const block = activeBlock;
    if (!block) return;
    const card = cards[blocks.indexOf(block)];
    const now = parseTime(block.time);
    let next: number;
    if (now === null) {
      // From "automatic": start at what the section gets anyway, so one tap changes nothing by surprise.
      next = Math.max(TIME_STEP, Math.round(((card && card.auto) || 0) / TIME_STEP) * TIME_STEP);
    } else {
      next = now + delta;
    }
    block.time = next > 0 ? formatTime(next) : '';
    time.value = block.time;
    check();
  }

  function activate(block: Block): void {
    if (activeBlock === block) return;
    activeBlock = block;
    time.value = block.time;
    check();
  }

  function makeCard(block: Block): Card {
    const node = el('div', 'ecard');
    const top = el('div', 'sec-row');
    const name = el('input', 'ename edit-in');
    name.type = 'text';
    name.placeholder = block.header ? t('Section name') : t('No name');
    name.value = block.name;
    plain(name, 'words');
    name.addEventListener('focus', () => activate(block));
    name.addEventListener('input', () => {
      block.name = name.value;
      // Text before the first section becomes a section once it has a name.
      if (block.name.trim() !== '') block.header = true;
      check();
    });
    const badge = el('span', 'badge');
    const shown = el('span', 'etime');
    top.appendChild(name);
    top.appendChild(badge);
    top.appendChild(shown);

    const area = el('textarea', 'ebody');
    area.rows = 1;
    area.value = block.body;
    area.style.fontSize = fontEm + 'em';
    area.placeholder = t('Lyrics. Empty: instrumental, or the same-named section again.');
    plain(area, 'sentences');
    area.addEventListener('focus', () => activate(block));
    area.addEventListener('input', () => {
      block.body = area.value;
      fit([area]);
      check();
    });
    // A whole song pasted into one box: its [headers] become sections of their own.
    area.addEventListener('change', () => {
      if (!/^\s*\[/m.test(block.body)) return;
      blocks = splitFlow(joinFlow(blocks).text);
      activeBlock = null;
      renderCards();
      check();
    });

    const issues = el('div', 'card-issues');
    node.appendChild(top);
    node.appendChild(area);
    node.appendChild(issues);
    return { root: node, name, badge, time: shown, body: area, issues, auto: null };
  }

  function renderCards(): void {
    sections.textContent = '';
    cards = blocks.map(makeCard);
    cards.forEach((card) => sections.appendChild(card.root));
    fit(cards.map((card) => card.body));
  }

  // Checking

  function note(parent: HTMLElement, message: string, error: boolean): void {
    parent.appendChild(el('div', 'issue' + (error ? ' error' : ''), message));
  }

  function check(): void {
    const fields = meta();
    const offset = headerLines(fields);
    const joined = joinFlow(blocks);
    const loaded = loadSong(joinSource(fields, joined.text));
    langButton.value = lang;

    infoIssues.textContent = '';
    firstProblem = null;
    let problems = 0;
    const bad: boolean[] = [];
    cards.forEach((card, i) => {
      const block = blocks[i];
      card.issues.textContent = '';
      card.auto = null;
      card.badge.textContent = '×' + block.repeat;
      card.badge.style.display = block.repeat > 1 ? '' : 'none';
      card.time.textContent = block.time;
      // As wide as its name, so the repeat badge stands where the reading view has it.
      card.name.size = Math.max(6, (block.name || card.name.placeholder).length + 2);
      bad[i] = false;
    });
    const place = (line: number, message: string, error: boolean): void => {
      const at = blockAt(joined.starts, line - offset);
      if (error) problems++;
      // The song has no length yet: said by the field itself, below.
      if (line <= offset && fields.duration.trim() === '' && /needs a duration/.test(message)) return;
      if (line <= offset || at < 0) {
        note(infoIssues, tIssue(message), error);
        if (error && !firstProblem) firstProblem = 'info';
        return;
      }
      const card = cards[at];
      const inBody = line - offset - joined.starts[at] + (blocks[at].header ? 0 : 1);
      note(card.issues, (inBody > 0 ? t('Line {0}:', inBody) + ' ' : '') + tIssue(message), error);
      if (error) {
        bad[at] = true;
        if (!firstProblem) firstProblem = card;
      }
    };
    loaded.errors.forEach((issue) => place(issue.line, issue.message, true));
    loaded.warnings.forEach((issue) => place(issue.line, issue.message, false));
    cards.forEach((card, i) => {
      card.root.className = 'ecard' + (bad[i] ? ' bad' : '') + (blocks[i] === activeBlock ? ' active' : '');
    });

    // What each section gets by itself: not shown, only where the first tap on − or + starts from.
    sectionCards = [];
    if (loaded.song && loaded.timeline) {
      const timeline = loaded.timeline;
      loaded.song.sections.forEach((section, s) => {
        const at = blockAt(joined.starts, section.line - offset);
        sectionCards[s] = at;
        if (at < 0) return;
        const end = s + 1 < timeline.sectionStarts.length ? timeline.sectionStarts[s + 1] : timeline.total;
        cards[at].auto = (end - timeline.sectionStarts[s]) / section.repeat;
      });
    }

    // The bar shows the section it belongs to.
    tools.style.display = activeBlock ? '' : 'none';
    if (activeBlock) {
      repeat.textContent = '×' + activeBlock.repeat;
      less.disabled = activeBlock.repeat <= 1;
      time.placeholder = t('auto');
      if (document.activeElement !== time) time.value = activeBlock.time;
    }

    const noTitle = missing('title');
    const noArtist = missing('artist');
    const noLength = fields.duration.trim() === '';
    inputs.title.className = 'title edit-in' + (noTitle ? ' bad' : '');
    inputs.artist.className = 'sub-artist edit-in' + (noArtist ? ' bad' : '');
    lengthHint.textContent = noLength
      ? t('Needed before saving.') + ' ' + durationHint()
      : estimated()
        ? t('Estimated from the number of lines, not measured. Type the real length (m:ss).')
        : durationHint();
    lengthHint.className = 'field-hint' + (noLength || estimated() ? ' warn' : '');
    if (noTitle) problems++;
    if (noArtist) problems++;
    if ((noTitle || noArtist || noLength) && (!firstProblem || noTitle || noArtist)) firstProblem = 'info';
    remove.style.display = current !== null ? '' : 'none';

    const ok = loaded.song !== null && loaded.timeline !== null && !noTitle && !noArtist;
    if (ok && loaded.timeline) {
      const runs = Math.round(loaded.timeline.total);
      const declared = loaded.song && loaded.song.duration !== null ? loaded.song.duration : runs;
      status.textContent = runs === declared ? formatTime(runs) : t('Runs {0}, song length says {1}', formatTime(runs), formatTime(declared));
      status.className = 'edit-status' + (runs === declared ? '' : ' bad');
      if (runs !== declared) firstProblem = 'info';
    } else {
      status.textContent = noTitle ? t('Title needed') : noArtist ? t('Artist needed') : noLength ? t('Song length needed') : t('{0} to fix', problems);
      status.className = 'edit-status bad';
    }
    save.disabled = !ok || text() === pristine;
  }

  /** To the first thing the song still lacks: its title, its artist, or the length at the foot. */
  function toInfo(): void {
    if (missing('title')) inputs.title.focus();
    else if (missing('artist')) inputs.artist.focus();
    else {
      list.scrollTop = Math.max(0, foot.offsetTop - 12);
      if (inputs.duration.value.trim() === '') inputs.duration.focus();
    }
  }

  status.addEventListener('click', () => {
    if (firstProblem === 'info') toInfo();
    else if (firstProblem) list.scrollTop = Math.max(0, firstProblem.root.offsetTop - 72);
  });

  /**
   * Stands the column where the reading view stood: the row being read on the
   * reading line. Read once, when the editor opens.
   */
  function stand(at: EditPlace | undefined): void {
    list.style.paddingTop = '0px';
    const first = cards[0];
    if (!first) return;
    const guide = at ? at.guide : guideLine(list.clientHeight);
    // Room above the first section, as the reading view has at the start of a song, and as much
    // again as the floating bar is high, so the column can be pulled down from under it.
    const bar = 4 * (parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16);
    list.style.paddingTop = Math.round(Math.max(0, guide - first.body.offsetTop) + bar) + 'px';
    const card = at && sectionCards[at.section] >= 0 ? cards[sectionCards[at.section]] : first;
    if (!card) return;
    const rows = card.body.value === '' ? 0 : Math.min(at ? at.row : 0, card.body.value.split('\n').length - 1);
    const pitch = parseFloat(window.getComputedStyle(card.body).lineHeight) || 0;
    list.scrollTop = Math.max(0, Math.round(card.body.offsetTop + rows * pitch - guide));
  }

  // Closing never loses work without a word: it asks, but only when something changed.
  function leave(): void {
    if (text() === pristine) {
      close(null, false);
      return;
    }
    confirmAsk(t('Close without saving?'), [t('The changes to this song are lost.')], t('Discard'), t('Keep editing'), true).then((yes) => {
      if (yes) close(null, false);
    });
  }

  function close(id: string | null, changed: boolean): void {
    if (!open) return;
    open = false;
    const active = document.activeElement as HTMLElement | null;
    if (active && active.blur) active.blur();
    view.style.display = 'none';
    root.classList.remove('editing');
    sections.textContent = '';
    cards = [];
    activeBlock = null;
    host.closed(changed ? id : null);
  }

  window.addEventListener('resize', () => {
    if (open) fit(cards.map((card) => card.body));
  });

  return {
    open(entry, at, draft): void {
      open = true;
      current = entry ? entry.id : null;
      const parts = splitSource(entry ? entry.text : draft !== undefined ? draft : newSongTemplate());
      inputs.title.value = parts.meta.title;
      inputs.artist.value = parts.meta.artist;
      inputs.duration.value = parts.meta.duration;
      const stored = parts.meta.lang.toLowerCase();
      lang = stored === 'en-gb' ? 'en-gb' : stored === 'en' || stored === 'en-us' ? 'en' : 'hu';
      otherLines = parts.meta.other;
      keptKey = parts.meta.key;
      keptCover = parts.meta.cover;
      blocks = splitFlow(parts.flow);
      activeBlock = null;
      fontEm = host.fontPx() / 16;
      root.classList.add('editing');
      view.style.display = '';
      renderCards();
      // Compared in joined form, so rewriting the same song in the editor's own layout is not a change.
      pristine = !entry && draft !== undefined ? '' : text();
      check();
      stand(entry ? at : undefined);
      if (!entry && inputs.title.value.trim() === '') inputs.title.focus();
    },
    isOpen: () => open,
  };
}
