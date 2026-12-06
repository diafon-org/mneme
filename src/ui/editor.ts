import { LibrarySong, NEW_SONG_TEMPLATE } from '../library';
import { loadSong } from '../song';
import { el, formatTime } from './dom';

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

/** The song source in a text field, checked by the parser on every change. */
export function createEditor(root: HTMLElement, host: EditorHost): Editor {
  const overlay = el('div', 'overlay');
  overlay.style.display = 'none';
  const sheet = el('div', 'sheet');
  overlay.appendChild(sheet);
  root.appendChild(overlay);

  const head = el('div', 'sheet-head');
  const title = el('h1', 'sheet-title');
  const status = el('span', 'sheet-count');
  let armed = 0;
  const disarm = (): void => {
    window.clearTimeout(armed);
    armed = 0;
    remove.className = 'pill';
    remove.textContent = 'Delete';
  };
  const remove = pill('', 'Delete', () => {
    if (current === null) return;
    if (!armed) {
      remove.className = 'pill danger';
      remove.textContent = 'Tap again to delete';
      armed = window.setTimeout(disarm, 3000);
      return;
    }
    disarm();
    host.remove(current).then(() => close(null, true));
  });
  const cancel = pill('', 'Cancel', () => close(null, false));
  const save = pill('primary', 'Save', () => {
    if (save.disabled) return;
    save.disabled = true;
    host.save(current, area.value).then(
      (id) => close(id, true),
      () => check(),
    );
  });
  head.appendChild(title);
  head.appendChild(status);
  head.appendChild(remove);
  head.appendChild(cancel);
  head.appendChild(save);

  const area = el('textarea', 'source scroll');
  area.setAttribute('autocomplete', 'off');
  area.setAttribute('autocorrect', 'off');
  area.setAttribute('autocapitalize', 'sentences');
  area.spellcheck = false;
  const issues = el('div', 'issues scroll');
  const body = el('div', 'sheet-body editor-body');
  body.appendChild(area);
  body.appendChild(issues);
  sheet.appendChild(head);
  sheet.appendChild(body);

  let open = false;
  let current: string | null = null;
  let original = '';

  function check(): void {
    const loaded = loadSong(area.value);
    issues.textContent = '';
    loaded.errors.forEach((issue) => issues.appendChild(el('div', 'issue error', 'Line ' + issue.line + ': ' + issue.message)));
    loaded.warnings.forEach((issue) => issues.appendChild(el('div', 'issue', 'Line ' + issue.line + ': ' + issue.message)));
    // The file name of a new song is made from its title, so it needs one.
    const untitled = current === null && loaded.song !== null && !/^title[ \t]*:[ \t]*\S/im.test(area.value.split(/^-{3,}\s*$/m)[0]);
    if (untitled) issues.insertBefore(el('div', 'issue error', 'Line 1: Give the song a title.'), issues.firstChild);
    const ok = loaded.song !== null && loaded.timeline !== null && !untitled;
    if (ok && loaded.song && loaded.timeline) {
      const lines = loaded.song.sections.reduce((sum, section) => sum + section.items.filter((item) => item.kind === 'line').length, 0);
      status.textContent = loaded.song.sections.length + ' sections · ' + lines + ' lines · ' + formatTime(loaded.timeline.total);
      status.className = 'sheet-count';
    } else {
      const count = loaded.errors.length + (untitled ? 1 : 0);
      status.textContent = count + (count === 1 ? ' error' : ' errors') + ', cannot be saved yet';
      status.className = 'sheet-count bad';
    }
    save.disabled = !ok || area.value === original;
  }
  area.addEventListener('input', check);

  function close(id: string | null, changed: boolean): void {
    if (!open) return;
    open = false;
    disarm();
    area.blur();
    overlay.style.display = 'none';
    host.closed(changed ? id : null);
  }

  return {
    open(entry): void {
      open = true;
      current = entry ? entry.id : null;
      original = entry ? entry.text : NEW_SONG_TEMPLATE;
      title.textContent = entry ? 'Edit song' : 'New song';
      remove.style.display = entry ? '' : 'none';
      area.value = original;
      overlay.style.display = '';
      area.scrollTop = 0;
      check();
      // A new song must be saveable as soon as it is valid, even though it equals the template at first.
      if (!entry) original = '';
    },
    isOpen: () => open,
  };
}
