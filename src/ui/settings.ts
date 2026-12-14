import { Library } from '../library';
import { LyricsFont, daysLeft, loadSync, saveSync } from '../store/settings';
import { githubRemote } from '../sync/github';
import { beginSync, endSync, isSyncing } from '../sync/lock';
import { runSync } from '../sync/run';
import { askConflict } from '../sync/upload';
import { el, formatStamp } from './dom';
import { icon } from './icons';
import { forceReload, isNewer, latestRelease } from '../update';
import { loadQr } from '../qr/load';
import { confirmAsk } from './dialog';
import { fit, readSetup, setupCode } from '../qr/setup';
import { t, UI_LANGS, UI_LANG_NAMES, uiLang, UiLang } from '../i18n';

export interface SettingsHost {
  library: Library;
  /** Songs on the device changed (after a sync). */
  changed(): void;
  closed(): void;
  /** Typeface of the lyric lines. */
  font(): LyricsFont;
  setFont(font: LyricsFont): void;
  /** Stores the interface language and starts the app again in it. */
  setUi(lang: UiLang): void;
}

export interface Settings {
  /** `note`: a line to show by the update button (what a reload just did). */
  open(note?: string): void;
  isOpen(): boolean;
}

/** Warn this many days before the token runs out. */
const WARN_DAYS = 30;

function field(label: string, placeholder: string, hint: string): { row: HTMLElement; input: HTMLInputElement } {
  const row = el('label', 'field');
  row.appendChild(el('span', 'field-label', label));
  const input = el('input');
  input.type = 'text';
  input.placeholder = placeholder;
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('autocorrect', 'off');
  input.setAttribute('autocapitalize', 'off');
  input.spellcheck = false;
  row.appendChild(input);
  if (hint) row.appendChild(el('span', 'field-hint', hint));
  return { row, input };
}

export function createSettings(root: HTMLElement, host: SettingsHost): Settings {
  const overlay = el('div', 'overlay');
  overlay.style.display = 'none';
  const sheet = el('div', 'sheet');
  overlay.appendChild(sheet);
  root.appendChild(overlay);

  const head = el('div', 'sheet-head');
  head.appendChild(el('h1', 'sheet-title', t('Settings')));
  head.appendChild(el('span', 'sheet-count'));
  const done = el('button', 'pill primary', t('Done'));
  done.type = 'button';
  head.appendChild(done);

  const body = el('div', 'settings scroll');
  const repo = field(t('Song repository'), 'owner/name', t('A private GitHub repository with the songs in songs/*.txt.'));
  const token = field(t('Access token'), 'github_pat_…', t('Fine-grained token for that repository only, Contents: read and write. Stored on this device only.'));
  const expires = field(t('Token expires'), 'YYYY-MM-DD', t('Optional. Type the date GitHub showed, and the app warns before it runs out.'));
  const syncButton = el('button', 'pill primary sync-button');
  syncButton.type = 'button';
  syncButton.innerHTML = icon('sync', 20) + '<span>' + t('Sync songs') + '</span>';
  const state = el('div', 'sync-state');
  const reportBox = el('div', 'report');
  const about = el('div', 'about');
  body.appendChild(repo.row);
  body.appendChild(token.row);
  body.appendChild(expires.row);

  // Moving the setup to another device: one shows it as a QR picture, the other photographs it.
  // A home screen app on iOS 12 gets no live camera, only a photo from the camera.
  const setupRow = el('div', 'setup-row');
  const scan = el('label', 'pill setup-scan');
  scan.appendChild(el('span', '', t('Photograph setup code')));
  const photo = el('input');
  photo.type = 'file';
  photo.accept = 'image/*';
  photo.setAttribute('capture', 'environment');
  scan.appendChild(photo);
  const showCode = el('button', 'pill', t('Show setup code'));
  showCode.type = 'button';
  setupRow.appendChild(scan);
  setupRow.appendChild(showCode);
  const setupState = el('div', 'sync-state');
  const codeBox = el('div', 'setup-code');
  codeBox.style.display = 'none';
  const codeCanvas = el('canvas');
  codeBox.appendChild(codeCanvas);
  codeBox.appendChild(el('span', 'field-hint', t('On the other device: Settings, Photograph setup code. This picture holds the token: show it only while needed. Tap it to hide.')));
  body.appendChild(setupRow);
  body.appendChild(setupState);
  body.appendChild(codeBox);

  function hideCode(): void {
    codeBox.style.display = 'none';
    const context = codeCanvas.getContext('2d');
    if (context) context.clearRect(0, 0, codeCanvas.width, codeCanvas.height);
    showCode.textContent = t('Show setup code');
  }
  codeBox.addEventListener('click', hideCode);
  showCode.addEventListener('click', () => {
    if (codeBox.style.display !== 'none') {
      hideCode();
      return;
    }
    store();
    const sync = loadSync();
    if (sync.token === '') {
      setupState.textContent = t('There is no token on this device to show.');
      return;
    }
    setupState.textContent = t('Drawing…');
    loadQr().then(
      (tools) => {
        const rows = tools.matrix(setupCode(sync));
        // Whole pixels per square and a white margin of four squares, or cameras cannot read it.
        const margin = 4;
        const unit = Math.max(4, Math.floor(880 / (rows.length + margin * 2)));
        const size = (rows.length + margin * 2) * unit;
        codeCanvas.width = size;
        codeCanvas.height = size;
        const context = codeCanvas.getContext('2d');
        if (!context) return;
        context.fillStyle = '#fff';
        context.fillRect(0, 0, size, size);
        context.fillStyle = '#000';
        rows.forEach((row, r) =>
          row.forEach((dark, c) => {
            if (dark) context.fillRect((c + margin) * unit, (r + margin) * unit, unit, unit);
          }),
        );
        codeBox.style.display = '';
        showCode.textContent = t('Hide setup code');
        setupState.textContent = '';
      },
      () => {
        setupState.textContent = t('The code drawer could not be loaded. It needs a network connection the first time.');
      },
    );
  });

  photo.addEventListener('change', () => {
    const file = photo.files && photo.files[0];
    // Emptied, so that the same photo can be chosen again.
    photo.value = '';
    if (!file) return;
    setupState.textContent = t('Reading the photo…');
    const url = URL.createObjectURL(file);
    const image = new Image();
    const failed = (message: string): void => {
      URL.revokeObjectURL(url);
      setupState.textContent = message;
    };
    image.onerror = () => failed(t('The photo could not be opened.'));
    image.onload = () => {
      loadQr().then(
        (tools) => {
          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          let text: string | null = null;
          // A code that fills the photo reads small; a code far away needs the larger picture.
          const sizes = [1024, 1600, 640];
          for (let i = 0; context && text === null && i < sizes.length; i++) {
            const size = fit(image.naturalWidth || image.width, image.naturalHeight || image.height, sizes[i]);
            canvas.width = size.width;
            canvas.height = size.height;
            context.drawImage(image, 0, 0, size.width, size.height);
            text = tools.decode(context.getImageData(0, 0, size.width, size.height).data, size.width, size.height);
          }
          canvas.width = 1;
          canvas.height = 1;
          if (text === null) return failed(t('No code found in the photo. Fill the picture with the code, hold still, and try again.'));
          const setup = readSetup(text);
          if (!setup) return failed(t('The code in the photo is not a Mnẹ́mẹ́ setup code or a GitHub token.'));
          if (setup.repo !== '') repo.input.value = setup.repo;
          token.input.value = setup.token;
          if (setup.expires !== '') expires.input.value = setup.expires;
          store();
          show();
          failed(t('Setup read from the photo. Tap Sync songs.'));
        },
        () => failed(t('The code reader could not be loaded. It needs a network connection the first time.')),
      );
    };
    image.src = url;
  });

  body.appendChild(syncButton);
  body.appendChild(state);
  body.appendChild(reportBox);
  const update = el('button', 'pill update-button', t('Check for a new version'));
  update.type = 'button';
  const updateState = el('div', 'sync-state');
  // Checking only looks. The reload is a second tap, on a button that says what it will do:
  // "Update now" when the server has a newer release, "Reload the app anyway" when it has
  // not (the way out of a stuck app).
  let armed = false;
  update.addEventListener('click', () => {
    if (armed) {
      update.disabled = true;
      updateState.textContent = t('Loading the app again…');
      forceReload(__BUILD_TIME__);
      return;
    }
    update.disabled = true;
    updateState.textContent = t('Asking the server…');
    latestRelease().then((latest) => {
      update.disabled = false;
      if (latest === null) {
        updateState.textContent = t('No answer. The app can only be reloaded with a network connection.');
        return;
      }
      armed = true;
      if (isNewer(latest, __BUILD_TIME__)) {
        update.textContent = t('Update now');
        updateState.textContent = t('A newer version is out, released {0}. Songs and settings stay.', formatStamp(latest));
      } else {
        update.textContent = t('Reload the app anyway');
        updateState.textContent = t('This is the latest version. Songs and settings stay if you reload.');
      }
    });
  });
  const fontField = el('div', 'field script-field');
  fontField.appendChild(el('span', 'field-label', t('Lyrics font')));
  const fontTabs = el('div', 'tabs');
  const fontChoices: LyricsFont[] = ['serif', 'sans'];
  const fontButtons = fontChoices.map((choice) => {
    const node = el('button', 'tab', choice === 'serif' ? 'Serif' : 'Sans');
    node.type = 'button';
    node.addEventListener('click', () => {
      host.setFont(choice);
      show();
    });
    fontTabs.appendChild(node);
    return node;
  });
  fontField.appendChild(fontTabs);
  body.appendChild(fontField);
  // The interface language. A new song starts in it too; each song can say otherwise.
  const uiField = el('div', 'field script-field');
  uiField.appendChild(el('span', 'field-label', t('Interface language')));
  const uiTabs = el('div', 'tabs');
  UI_LANGS.forEach((choice) => {
    const node = el('button', 'tab' + (choice === uiLang() ? ' on' : ''), UI_LANG_NAMES[choice]);
    node.type = 'button';
    node.addEventListener('click', () => {
      if (choice !== uiLang()) host.setUi(choice);
    });
    uiTabs.appendChild(node);
  });
  uiField.appendChild(uiTabs);
  uiField.appendChild(el('span', 'field-hint', t('Also the language a new song starts in, and of the guide song.')));
  body.appendChild(uiField);
  // The device's copies only: the repository keeps its songs, and a sync brings them back.
  const forget = el('button', 'pill delete forget-button', t('Remove all songs from this device'));
  forget.type = 'button';
  forget.addEventListener('click', () => {
    const count = host.library.records().length;
    if (count === 0) return;
    const pending = host.library.pending();
    const lines = [t('The song repository is not touched: Sync songs brings them back.')];
    if (pending === 1) lines.push(t('1 change on this device was never uploaded and will be lost.'));
    else if (pending > 1) lines.push(t('{0} changes on this device were never uploaded and will be lost.', pending));
    confirmAsk(count === 1 ? t('Remove 1 song from this device?') : t('Remove {0} songs from this device?', count), lines, t('Remove'), t('Keep'), true).then((yes) => {
      if (!yes) return;
      host.library.forgetAll().then(() => {
        host.changed();
        show();
      });
    });
  });
  body.appendChild(forget);
  body.appendChild(el('span', 'field-hint forget-hint', t('Only the copies on this device. Nothing is deleted from the song repository.')));
  body.appendChild(about);
  body.appendChild(update);
  body.appendChild(updateState);
  sheet.appendChild(head);
  sheet.appendChild(body);

  let open = false;
  let busy = false;
  // A sync that ended while Settings was closed: its report waits for the next look.
  let unseen = false;

  function store(): void {
    const sync = loadSync();
    sync.repo = repo.input.value.trim() || sync.repo;
    sync.token = token.input.value.trim();
    sync.expires = expires.input.value.trim();
    saveSync(sync);
  }

  function show(): void {
    const sync = loadSync();
    const pending = host.library.pending();
    const real = host.library.all().filter((entry) => !entry.demo).length;
    const parts: string[] = [];
    if (sync.token === '') parts.push(t('Paste a token to sync.'));
    else if (sync.lastSync === 0) parts.push(t('Not synced yet.'));
    else parts.push(t('Last sync: {0}.', new Date(sync.lastSync).toLocaleString()));
    if (pending > 0) parts.push(pending === 1 ? t('1 change on this device waiting to be synced.') : t('{0} changes on this device waiting to be synced.', pending));
    const left = daysLeft(sync.expires, Date.now());
    if (left !== null && left < 0) parts.push(t('The token has expired. Create a new one on GitHub.'));
    else if (left !== null && left <= WARN_DAYS) parts.push(left === 1 ? t('The token expires in 1 day.') : t('The token expires in {0} days.', left));
    fontButtons.forEach((node, i) => (node.className = 'tab' + (fontChoices[i] === host.font() ? ' on' : '')));
    state.textContent = parts.join(' ');
    state.className = 'sync-state' + (left !== null && left <= WARN_DAYS ? ' warn' : '');
    syncButton.disabled = busy || isSyncing() || sync.token === '';
    forget.disabled = busy || isSyncing() || host.library.records().length === 0;
    about.textContent =
      'Mnẹ́mẹ́ ' + __APP_VERSION__ + ' · ' + t('released {0}', formatStamp(__BUILD_TIME__)) + ' · ' + __BUILD_COMMIT__ + ' · ' + (real > 0 ? (real === 1 ? t('1 song on this device') : t('{0} songs on this device', real)) : t('demo songs only')) +
      // For finding out why things look too small or too large on a device.
      ' · ' + t('screen {0}, scale {1}', window.innerWidth + '×' + window.innerHeight, (parseFloat(document.documentElement.style.fontSize) / 16).toFixed(2));
  }

  function report(lines: string[], bad: boolean): void {
    reportBox.textContent = '';
    lines.forEach((line) => reportBox.appendChild(el('div', 'report-line' + (bad ? ' error' : ''), line)));
  }

  [repo.input, token.input, expires.input].forEach((input) =>
    input.addEventListener('input', () => {
      store();
      show();
    }),
  );

  syncButton.addEventListener('click', () => {
    if (busy || !beginSync()) return;
    store();
    const sync = loadSync();
    busy = true;
    report([t('Syncing…')], false);
    show();
    runSync(host.library.db, githubRemote(sync.repo, sync.token), {
      resolveConflict: askConflict,
      confirmRemoval: (titles) =>
        confirmAsk(
          titles.length === 1 ? t('1 song is no longer in the repository') : t('{0} songs are no longer in the repository', titles.length),
          [titles.slice(0, 12).join(', ') + (titles.length > 12 ? '…' : ''), t('Remove from this device too?')],
          t('Remove'),
          t('Keep'),
          true,
        ),
      progress: (count, total) => report([t('Syncing…') + ' ' + count + ' / ' + total], false),
    })
      .then(
        (result) => {
          const latest = loadSync();
          latest.lastSync = Date.now();
          saveSync(latest);
          const summary =
            result.pulled + result.pushed + result.deleted === 0 && result.notes.length === 0
              ? t('Everything is up to date: {0} songs checked in the repository.', result.checked)
              : t('Done: {0} songs checked in the repository, {1} received, {2} sent, {3} removed.', result.checked, result.pulled, result.pushed, result.deleted);
          return { lines: [summary].concat(result.notes), bad: false };
        },
        (error: Error) => ({ lines: [t('Sync failed: {0}', error.message || t('unknown error'))], bad: true }),
      )
      // A failed sync may still have stored some songs: always look at the database again.
      .then((outcome) =>
        host.library.reload().then(() => {
          busy = false;
          endSync();
          unseen = !open;
          report(outcome.lines, outcome.bad);
          show();
          host.changed();
        }),
      );
  });

  done.addEventListener('click', () => {
    if (!open) return;
    open = false;
    store();
    hideCode();
    const focused = document.activeElement as HTMLElement | null;
    if (focused && focused.blur) focused.blur();
    overlay.style.display = 'none';
    host.closed();
  });

  return {
    open(note?: string): void {
      open = true;
      updateState.textContent = note || '';
      armed = false;
      update.disabled = false;
      update.textContent = t('Check for a new version');
      const sync = loadSync();
      repo.input.value = sync.repo;
      token.input.value = sync.token;
      expires.input.value = sync.expires;
      // A running sync keeps its progress line, and one that ended meanwhile shows how it went.
      if (!busy && !unseen) reportBox.textContent = '';
      unseen = false;
      setupState.textContent = '';
      hideCode();
      overlay.style.display = '';
      show();
    },
    isOpen: () => open,
  };
}
