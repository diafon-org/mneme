import { t, uiLang } from '../i18n';
import { ImportResult, importSong } from '../song/import';
import { el } from './dom';

export interface PasteHost {
  /** The pasted text became a song: `text` in the stored format, `note` says what was done to it. */
  imported(text: string, note: string): void;
}

export interface Paste {
  open(): void;
  isOpen(): boolean;
}

/** One line on what the import did, for the singer to read once. */
export function importNote(result: ImportResult): string {
  const parts: string[] = [];
  parts.push(result.sections === 1 ? t('1 section') : t('{0} sections', result.sections));
  parts.push(result.lines === 1 ? t('1 line') : t('{0} lines', result.lines));
  if (result.reused > 0) parts.push(result.reused === 1 ? t('1 repeat found') : t('{0} repeats found', result.reused));
  if (result.chords > 0) parts.push(result.chords === 1 ? t('1 chord line removed') : t('{0} chord lines removed', result.chords));
  if (result.dropped > 0) parts.push(result.dropped === 1 ? t('1 other line left out') : t('{0} other lines left out', result.dropped));
  if (result.estimated) parts.push(t('length guessed'));
  return parts.join(' · ');
}

/**
 * A sheet with one large box to paste lyrics into. Nothing is stored here:
 * the result opens in the editor as a new song, and only Save keeps it.
 * iOS 12 gives a page no way to read the clipboard, so the singer pastes by hand.
 */
export function createPaste(root: HTMLElement, host: PasteHost): Paste {
  const overlay = el('div', 'overlay');
  overlay.style.display = 'none';
  const sheet = el('div', 'sheet');
  overlay.appendChild(sheet);
  root.appendChild(overlay);

  const head = el('div', 'sheet-head');
  head.appendChild(el('h1', 'sheet-title', t('New song from text')));
  const state = el('span', 'sheet-count');
  head.appendChild(state);
  const cancel = el('button', 'pill', t('Cancel'));
  cancel.type = 'button';
  const go = el('button', 'pill primary', t('Import'));
  go.type = 'button';
  head.appendChild(cancel);
  head.appendChild(go);

  const body = el('div', 'paste-body');
  const box = el('textarea', 'paste-box scroll');
  box.placeholder = t('Paste the lyrics here.') + '\n\n' + t('A title line like “Artist - Title”, marks like “Refr:” or “[Chorus]”, “2x” and chords are understood. You check the result before it is saved.');
  box.setAttribute('aria-label', t('Paste the lyrics here.'));
  box.setAttribute('autocomplete', 'off');
  box.setAttribute('autocorrect', 'off');
  box.setAttribute('autocapitalize', 'off');
  box.spellcheck = false;
  body.appendChild(box);
  sheet.appendChild(head);
  sheet.appendChild(body);

  let open = false;

  const refresh = (): void => {
    go.disabled = box.value.trim() === '';
    state.textContent = '';
    state.className = 'sheet-count';
  };
  box.addEventListener('input', refresh);

  function close(): void {
    if (!open) return;
    open = false;
    box.blur();
    overlay.style.display = 'none';
    box.value = '';
  }

  cancel.addEventListener('click', close);
  go.addEventListener('click', () => {
    const result = importSong(box.value, uiLang());
    if (result.text === '') {
      state.textContent = t('No lyrics found in this text.');
      state.className = 'sheet-count bad';
      return;
    }
    close();
    host.imported(result.text, result.native ? '' : importNote(result));
  });

  return {
    open(): void {
      if (open) return;
      open = true;
      box.value = '';
      refresh();
      overlay.style.display = '';
      box.focus();
    },
    isOpen: () => open,
  };
}
