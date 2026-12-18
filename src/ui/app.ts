import { Library, LibrarySong } from '../library';
import {
  AppState,
  loadPosition,
  loadState,
  prefsFor,
  savePosition,
  saveState,
  SIZES,
  SIZE_PERCENT,
  SPEED_MAX,
  SPEED_MIN,
  SPEED_STEP,
} from '../store/settings';
import { pruneList } from '../store/tonight';
import { el, formatTime, formatStamp, toast } from './dom';
import { appMark, diafonMark, icon } from './icons';
import { locate } from '../song';
import { LyricsView } from './lyrics';
import { createPicker } from './picker';
import { createEditor, LANG_LABELS } from './editor';
import { createPaste } from './paste';
import { createSettings } from './settings';
import { uploadChanges, waiting } from '../sync/upload';
import { reloadMessage, takeReloadNote } from '../update';
import { sizeLabel } from './scale';
import { activity } from './activity';
import { Converter } from '../diafon/convert';
import { hasBritish, loadBritish, loadDiafon } from '../diafon/load';
import { t } from '../i18n';

/** Finger travel in px before a touch counts as a drag instead of a tap. */
const DRAG_SLOP = 8;
/** A hidden or stalled page must not make the song jump ahead. */
const MAX_FRAME_SECONDS = 0.25;
const SAVE_EVERY_MS = 1000;

export function startApp(root: HTMLElement, library: Library): void {
  const state: AppState = loadState();
  const ids = (): string[] => library.all().map((entry) => entry.id);
  // First run: the demo songs are tonight's list, so Prev and Next have something to do.
  const tonight = (): string[] => state.tonight || [];
  state.tonight = pruneList(state.tonight || ids(), ids());
  let current: LibrarySong = library.all()[0];
  let time = 0;
  let playing = false;
  let converter: Converter | null = null;
  let size = 0;
  let speed = 100;
  let lastFrame = 0;
  let lastSave = 0;
  let shownSecond = -1;
  let frame = 0;

  // Structure
  const main = el('div', 'main');
  const header = el('div', 'header');
  const title = el('h1', 'title');
  const clock = el('span', 'clock');
  // Two rows that never scroll: the title with the time, then the artist with the language.
  // Once the song is under way the progress bar takes the place of the second row.
  header.appendChild(title);
  header.appendChild(clock);
  const sub = el('div', 'sub');
  const subInfo = el('div', 'sub-info');
  const artistLabel = el('span', 'sub-artist');
  const langLabel = el('span', 'sub-lang');
  subInfo.appendChild(artistLabel);
  subInfo.appendChild(langLabel);
  const progress = el('div', 'progress');
  const progressFill = el('div', 'progress-fill');
  const ticks = el('div', 'ticks');
  progress.appendChild(progressFill);
  progress.appendChild(ticks);
  const view = new LyricsView();
  sub.appendChild(subInfo);
  sub.appendChild(progress);
  main.appendChild(header);
  main.appendChild(sub);
  main.appendChild(view.root);

  const rail = el('div', 'rail');
  const button = (className: string, label: string, html: string, onPress: () => void): HTMLButtonElement => {
    const node = el('button', 'rb ' + className);
    node.type = 'button';
    node.setAttribute('aria-label', label);
    node.innerHTML = html;
    node.addEventListener('click', onPress);
    rail.appendChild(node);
    return node;
  };
  // Phone only (hidden elsewhere): the rail keeps Prev, Next and Play there, the rest is behind this.
  const menuButton = button('menu', t('Menu'), icon('menu', 26), () => setMenu(!menuOpen));
  const openSongs = (): void => {
    setMenu(false);
    setPlaying(false);
    picker.open();
  };
  // `more`: not in the rail on a phone, where the menu has it.
  button('more', t('Song list'), icon('songs', 24) + '<small>' + t('Songs') + '</small>', openSongs);
  // How many songs the device holds.
  const songsReadout = el('span', 'readout more');
  rail.appendChild(songsReadout);
  rail.appendChild(el('div', 'sep'));
  const prevButton = button('', t('Previous song'), icon('prev', 24) + '<small>' + t('Prev') + '</small>', () => step(-1));
  // Where the song stands in tonight's list, between the two buttons that move in it.
  const placeReadout = el('span', 'readout');
  rail.appendChild(placeReadout);
  const nextButton = button('', t('Next song'), icon('next', 24) + '<small>' + t('Next') + '</small>', () => step(1));
  rail.appendChild(el('div', 'sep'));
  const largerButton = button('big more', t('Larger text'), 'A+', () => setSize(size + 1));
  const sizeReadout = el('span', 'readout more');
  rail.appendChild(sizeReadout);
  const smallerButton = button('more', t('Smaller text'), 'A−', () => setSize(size - 1));
  rail.appendChild(el('div', 'sep'));
  const fasterButton = button('big more', t('Faster'), '+', () => setSpeed(speed + SPEED_STEP));
  const speedReadout = el('span', 'readout strong more');
  rail.appendChild(speedReadout);
  const slowerButton = button('big more', t('Slower'), '−', () => setSpeed(speed - SPEED_STEP));
  rail.appendChild(el('div', 'sep'));
  // The Diafon mark: this is a Diafon product, and the switch to its script belongs in sight.
  const diafonButton = button('more', t('Diafon script'), diafonMark(34), () => setDiafon(!state.diafon));
  rail.appendChild(el('div', 'sep'));
  const playButton = button('play', t('Play'), icon('play', 30), () => toggle());

  // The phone's menu: the same controls as the rail's `more` ones, as rows with their names.
  // A tap beside it closes it. The style sheet shows it on a phone only.
  let menuOpen = false;
  const menu = el('div', 'menu-panel');
  const menuBack = el('div', 'menu-back');
  const menuRow = (label: string): HTMLElement => {
    const row = el('div', 'menu-row');
    row.appendChild(el('span', 'menu-label', label));
    menu.appendChild(row);
    return row;
  };
  const menuStep = (row: HTMLElement, label: string, text: string, onPress: () => void): HTMLButtonElement => {
    const node = el('button', 'mb', text);
    node.type = 'button';
    node.setAttribute('aria-label', label);
    node.addEventListener('click', onPress);
    row.appendChild(node);
    return node;
  };
  // The phone's menu begins with the app's mark and name, which open the guide song.
  const menuBrand = el('button', 'menu-row brand');
  menuBrand.type = 'button';
  menuBrand.setAttribute('aria-label', t('How it works'));
  menuBrand.innerHTML = appMark();
  menuBrand.appendChild(el('span', 'menu-label brand-name', 'Mnẹ́mẹ́'));
  const menuInfo = el('span', 'menu-value brand-info');
  menuInfo.innerHTML = icon('help', 22);
  menuBrand.appendChild(menuInfo);
  menuBrand.addEventListener('click', () => {
    setMenu(false);
    const guide = library.guide();
    if (guide !== current) open(guide, 0);
  });
  menu.appendChild(menuBrand);
  const menuSongs = el('button', 'menu-row');
  menuSongs.type = 'button';
  menuSongs.innerHTML = icon('songs', 24);
  menuSongs.appendChild(el('span', 'menu-label', t('Songs')));
  const menuCount = el('span', 'menu-value');
  menuSongs.appendChild(menuCount);
  menuSongs.addEventListener('click', openSongs);
  menu.appendChild(menuSongs);
  const sizeRow = menuRow(t('Text size'));
  const menuSmaller = menuStep(sizeRow, t('Smaller text'), 'A−', () => setSize(size - 1));
  const menuSize = el('span', 'menu-value');
  sizeRow.appendChild(menuSize);
  const menuLarger = menuStep(sizeRow, t('Larger text'), 'A+', () => setSize(size + 1));
  const speedRow = menuRow(t('Speed'));
  const menuSlower = menuStep(speedRow, t('Slower'), '−', () => setSpeed(speed - SPEED_STEP));
  const menuSpeed = el('span', 'menu-value');
  speedRow.appendChild(menuSpeed);
  const menuFaster = menuStep(speedRow, t('Faster'), '+', () => setSpeed(speed + SPEED_STEP));
  const menuDiafon = el('button', 'menu-row');
  menuDiafon.type = 'button';
  menuDiafon.innerHTML = diafonMark(30);
  menuDiafon.appendChild(el('span', 'menu-label', t('Diafon script')));
  const menuDiafonState = el('span', 'menu-value');
  menuDiafon.appendChild(menuDiafonState);
  menuDiafon.addEventListener('click', () => setDiafon(!state.diafon));
  menu.appendChild(menuDiafon);
  menuBack.addEventListener('click', () => setMenu(false));

  function setMenu(open: boolean): void {
    menuOpen = open;
    root.className = open ? 'menu-open' : '';
    menuButton.className = 'rb menu' + (open ? ' on' : '');
    menuButton.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  root.appendChild(main);
  root.appendChild(rail);
  root.appendChild(menuBack);
  root.appendChild(menu);

  // State
  const song = (): LibrarySong => current;
  const place = (): number => tonight().indexOf(current.id);
  const total = (): number => song().timeline.total;

  function remember(): void {
    state.songId = song().id;
    saveState(state);
  }

  function rememberPosition(): void {
    savePosition({ songId: song().id, time });
    lastSave = Date.now();
  }

  /** Artist and language until the song is under way, the progress bar from then on. */
  let under = false;
  function showSub(): void {
    const now = playing || time > 0;
    if (now === under) return;
    under = now;
    sub.className = now ? 'sub under' : 'sub';
    view.setUnder(now);
  }

  function showChrome(): void {
    showSub();
    const second = Math.floor(time);
    if (second !== shownSecond) {
      shownSecond = second;
      clock.textContent = formatTime(time) + ' / ' + formatTime(total());
    }
    const scale = 'scaleX(' + (total() > 0 ? Math.min(1, time / total()) : 0) + ')';
    progressFill.style.webkitTransform = scale;
    progressFill.style.transform = scale;
  }

  function seek(t: number): void {
    time = Math.min(total(), Math.max(0, t));
    view.setTime(time);
    showChrome();
  }

  function showControls(): void {
    sizeReadout.textContent = sizeLabel(SIZE_PERCENT[size], 100);
    speedReadout.textContent = speed + '%';
    diafonButton.className = 'rb more' + (state.diafon ? ' on' : '');
    diafonButton.setAttribute('aria-pressed', state.diafon ? 'true' : 'false');
    songsReadout.textContent = String(library.all().length);
    largerButton.disabled = size >= SIZES.length - 1;
    smallerButton.disabled = size <= 0;
    fasterButton.disabled = speed >= SPEED_MAX;
    slowerButton.disabled = speed <= SPEED_MIN;
    // The phone's menu shows the same.
    menuCount.textContent = songsReadout.textContent;
    menuSize.textContent = sizeReadout.textContent;
    menuSpeed.textContent = speedReadout.textContent;
    menuLarger.disabled = largerButton.disabled;
    menuSmaller.disabled = smallerButton.disabled;
    menuFaster.disabled = fasterButton.disabled;
    menuSlower.disabled = slowerButton.disabled;
    menuDiafon.className = 'menu-row' + (state.diafon ? ' on' : '');
    menuDiafon.setAttribute('aria-pressed', state.diafon ? 'true' : 'false');
    menuDiafonState.textContent = state.diafon ? t('On') : t('Off');
    const at = place();
    const count = tonight().length;
    // A song picked from outside tonight's list has no number; Next then leads into the list.
    placeReadout.textContent = (at >= 0 ? at + 1 : '–') + ' / ' + count;
    placeReadout.className = 'readout' + (at >= 0 ? ' strong' : ' dim');
    prevButton.disabled = at <= 0;
    nextButton.disabled = at < 0 ? count === 0 : at >= count - 1;
    playButton.innerHTML = icon(playing ? 'pause' : 'play', 30);
    playButton.setAttribute('aria-label', playing ? t('Pause') : t('Play'));
  }

  function setPlaying(next: boolean): void {
    if (next === playing) return;
    playing = next;
    activity.playing = next;
    showSub();
    if (playing) {
      if (time >= total()) seek(0);
      lastFrame = 0;
      frame = window.requestAnimationFrame(tick);
    } else {
      window.cancelAnimationFrame(frame);
      rememberPosition();
    }
    showControls();
  }

  function toggle(): void {
    setPlaying(!playing);
  }

  function tick(now: number): void {
    if (!playing) return;
    const elapsed = lastFrame === 0 ? 0 : Math.min(MAX_FRAME_SECONDS, (now - lastFrame) / 1000);
    lastFrame = now;
    // A finger on the lyrics holds them; the song goes on from where it lets go.
    if (!dragging) seek(time + (elapsed * speed) / 100);
    if (time >= total()) {
      setPlaying(false);
      return;
    }
    if (Date.now() - lastSave >= SAVE_EVERY_MS) rememberPosition();
    frame = window.requestAnimationFrame(tick);
  }

  /** Sets the lyrics in the chosen typeface. Lines wrap differently in it, so they are measured again, also once its file has arrived. */
  function showFont(): void {
    view.root.className = 'lyrics' + (state.font === 'sans' ? ' sans' : '');
    view.layout();
    const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
    if (fonts) fonts.ready.then(() => view.layout());
    window.setTimeout(() => view.layout(), 1500);
  }

  /** Draws the current song again (script changed) without losing the place. */
  function redraw(): void {
    view.render(current.song, current.timeline, state.diafon ? converter : null);
    applySize();
    view.setTime(time);
    view.layout();
    shownSecond = -1;
    showChrome();
  }

  /**
   * Diafon reading mode. The converter is fetched on first use; until it is
   * there, and if it cannot be loaded, the lyrics stay in their usual spelling.
   */
  function setDiafon(on: boolean): void {
    state.diafon = on;
    saveState(state);
    showControls();
    if (!on || converter) {
      redraw();
      return;
    }
    diafonButton.className = 'rb more busy';
    menuDiafonState.textContent = '…';
    loadDiafon().then(
      (loaded) => {
        converter = loaded;
        showControls();
        if (state.diafon) redraw();
        needBritish();
      },
      () => {
        state.diafon = false;
        saveState(state);
        showControls();
      },
    );
  }

  /** A British song in Diafon script needs its own dictionary: fetch it, then draw the song again. */
  function needBritish(): void {
    if (!state.diafon || !converter || current.song.lang !== 'en-gb' || hasBritish()) return;
    const asked = current;
    loadBritish().then(
      () => {
        if (state.diafon && current === asked) redraw();
      },
      () => undefined,
    );
  }

  /**
   * The lyric lines take the chosen size in full; what stands around them (title, artist,
   * time, section labels, countdowns) follows by about a third of the change.
   */
  function applySize(): void {
    view.setFontSize(SIZES[size]);
    root.style.setProperty('--minor', String(Math.round((1 + (SIZE_PERCENT[size] / 100 - 1) * 0.35) * 1000) / 1000));
  }

  function setSize(next: number): void {
    next = Math.min(SIZES.length - 1, Math.max(0, next));
    if (next === size) return;
    size = next;
    (state.songs[song().id] = state.songs[song().id] || {}).size = size;
    remember();
    applySize();
    view.layout();
    showControls();
  }

  function setSpeed(next: number): void {
    next = Math.min(SPEED_MAX, Math.max(SPEED_MIN, next));
    if (next === speed) return;
    speed = next;
    (state.songs[song().id] = state.songs[song().id] || {}).speed = speed;
    remember();
    showControls();
  }

  function open(entry: LibrarySong, at: number): void {
    setPlaying(false);
    current = entry;
    const prefs = prefsFor(state, entry.id);
    size = prefs.size;
    speed = prefs.speed;
    title.textContent = entry.song.title;
    artistLabel.textContent = entry.song.extra.artist || '';
    langLabel.textContent = LANG_LABELS[entry.song.lang] || entry.song.lang;
    ticks.textContent = '';
    entry.timeline.sectionStarts.forEach((start) => {
      if (start <= 0 || start >= entry.timeline.total) return;
      const tick = el('div', 'tick');
      tick.style.left = (start / entry.timeline.total) * 100 + '%';
      ticks.appendChild(tick);
    });
    // The demo songs are part of the app and cannot be edited.
    view.render(entry.song, entry.timeline, state.diafon ? converter : null, entry.demo ? undefined : t('Edit this song'));
    applySize();
    shownSecond = -1;
    time = Math.min(entry.timeline.total, Math.max(0, at));
    view.setTime(time);
    view.layout();
    showChrome();
    needBritish();
    showControls();
    remember();
    rememberPosition();
  }

  const find = (id: string | null): LibrarySong | null => library.find(id);

  /** Uploads what this device changed, says how it went, and shows what the answer changed. */
  let sending = false;
  function sendChanges(): void {
    if (sending) return;
    sending = true;
    uploadChanges(library).then((line) => {
      sending = false;
      if (line === null) return;
      toast(line);
      libraryChanged(null);
    });
  }

  /** The songs on the device changed (edit, delete, sync): catch up without losing the place. */
  function libraryChanged(show: string | null): void {
    state.tonight = pruneList(tonight(), ids());
    saveState(state);
    const wanted = find(show) || find(current.id);
    if (wanted && wanted.id === current.id) {
      // Same song, possibly with a new text: stay where the singer was.
      if (wanted !== current) open(wanted, time);
      else showControls();
    } else {
      open(wanted || find(tonight()[0] || null) || library.all()[0], 0);
    }
  }

  function step(delta: number): void {
    const at = place();
    const target = find(tonight()[at < 0 ? (delta > 0 ? 0 : -1) : at + delta] || null);
    if (!target || target === current) return;
    // Prev and Next keep the show running; only the song list pauses.
    const wasPlaying = playing;
    open(target, 0);
    if (wasPlaying) setPlaying(true);
  }

  const picker = createPicker(root, {
    library: () => library.all(),
    tonight,
    setTonight: (next) => {
      state.tonight = pruneList(next, ids());
      saveState(state);
      showControls();
    },
    currentId: () => current.id,
    choose: (id) => {
      const target = find(id);
      if (target && target !== current) open(target, 0);
    },
    newSong: () => {
      setPlaying(false);
      setMenu(false);
      editor.open(null);
    },
    pasteSong: () => {
      setPlaying(false);
      setMenu(false);
      paste.open();
    },
    openGuide: () => {
      const guide = library.guide();
      if (guide !== current) open(guide, 0);
    },
    openSettings: () => settings.open(),
    waiting: () => waiting(library),
    upload: () => sendChanges(),
  });

  const editor = createEditor(root, {
    save: (id, text) => library.save(id, text),
    remove: (id) => library.remove(id),
    forget: (id) => library.forget(id),
    inRepository: (id) => library.inRepository(id),
    fontPx: () => SIZES[size],
    closed: (id) => {
      libraryChanged(id);
      // The lyrics were out of sight while the song was edited: measure them again.
      view.layout();
      // A saved or deleted song goes to the repository at once when there is a network.
      if (id !== null || library.pending() > 0) sendChanges();
    },
  });
  const paste = createPaste(root, {
    imported: (text, note) => {
      editor.open(null, undefined, text);
      if (note !== '') toast(note);
    },
  });
  const settings = createSettings(root, {
    library,
    changed: () => libraryChanged(null),
    closed: () => undefined,
    font: () => state.font,
    setFont: (font) => {
      state.font = font;
      saveState(state);
      showFont();
    },
    setUi: (lang) => {
      state.ui = lang;
      saveState(state);
      rememberPosition();
      window.location.reload();
    },
  });
  function edit(): void {
    if (current.demo) return;
    setPlaying(false);
    setMenu(false);
    // The editor opens where the song is being read.
    const at = locate(current.timeline, time).index;
    const segment = at >= 0 ? current.timeline.segments[at] : null;
    editor.open(current, segment ? { section: segment.section, row: Math.max(0, segment.item), guide: view.guideAt() } : undefined);
  }

  // Drag and tap on the lyrics. Touch events, because iOS 12 has no Pointer Events.
  let pressY = 0;
  let pressTime = 0;
  let pressed = false;
  let dragging = false;
  /** The press began on Edit under the last line: a tap there opens the editor instead of starting the song. */
  let onEdit = false;
  function press(y: number, target: EventTarget | null): void {
    onEdit = target instanceof Node && (view.edit.contains(target) || view.editTop.contains(target));
    pressed = true;
    dragging = false;
    pressY = y;
    pressTime = time;
  }

  function move(y: number): void {
    if (!pressed) return;
    const dy = y - pressY;
    if (!dragging) {
      if (Math.abs(dy) < DRAG_SLOP) return;
      dragging = true;
      // Start from where the finger is now, so the text does not jump by the slop.
      pressY = y;
      pressTime = time;
      return;
    }
    seek(view.timeAfterDrag(pressTime, dy));
  }

  function release(): void {
    if (!pressed) return;
    pressed = false;
    if (dragging) {
      rememberPosition();
      // Dragged to the very end while playing: nothing is left to play.
      if (playing && time >= total()) setPlaying(false);
    } else if (onEdit) edit();
    else toggle();
    dragging = false;
  }

  view.root.addEventListener('touchstart', (event) => {
    if (event.touches.length === 1) press(event.touches[0].clientY, event.target);
    else pressed = false;
  });
  view.root.addEventListener('touchmove', (event) => {
    if (event.touches.length === 1) move(event.touches[0].clientY);
  });
  view.root.addEventListener('touchend', (event) => {
    // Stops the browser from sending the same tap again as mouse events.
    event.preventDefault();
    release();
  });
  view.root.addEventListener('touchcancel', () => {
    pressed = false;
    dragging = false;
  });

  // Mouse, wheel and keys: for trying the app on a desktop browser.
  view.root.addEventListener('mousedown', (event) => {
    if (event.button === 0) press(event.clientY, event.target);
  });
  window.addEventListener('mousemove', (event) => move(event.clientY));
  window.addEventListener('mouseup', () => release());
  view.root.addEventListener('wheel', (event) => {
    seek(view.timeAfterDrag(time, -event.deltaY));
    rememberPosition();
  });
  window.addEventListener('keydown', (event) => {
    if (editor.isOpen() || settings.isOpen() || paste.isOpen()) return;
    if (picker.isOpen()) {
      if (event.key === 'Escape') picker.close();
      return;
    }
    if (event.key === ' ') toggle();
    else if (event.key === 'e' || event.key === 'E') edit();
    else if (event.key === 'ArrowRight') step(1);
    else if (event.key === 'ArrowLeft') step(-1);
    else return;
    event.preventDefault();
  });

  // No page scrolling, rubber band or pinch zoom anywhere in the app.
  // The lists in the picker are the exception: they scroll natively, except while a row is dragged.
  document.addEventListener(
    'touchmove',
    (event) => {
      const target = event.target as Element | null;
      const list = target && target.closest ? target.closest('.scroll') : null;
      if (list && list.className.indexOf('sorting') < 0) return;
      event.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener('gesturestart', (event) => event.preventDefault());

  // iOS 12 reloads a home-screen app when it is switched away: save on the way out.
  window.addEventListener('pagehide', rememberPosition);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setPlaying(false);
    rememberPosition();
  });

  let resizeFrame = 0;
  const relayout = (): void => {
    window.cancelAnimationFrame(resizeFrame);
    resizeFrame = window.requestAnimationFrame(() => view.layout());
  };
  window.addEventListener('resize', relayout);
  window.addEventListener('orientationchange', relayout);

  // Restore where the singer left off, paused.
  const saved = loadPosition();
  const start = find(state.songId) || find(tonight()[0] || null) || library.all()[0];
  open(start, saved && saved.songId === start.id ? saved.time : 0);
  showFont();
  if (state.diafon) setDiafon(true);

  // Back from a reload asked for in Settings: return there and say what it did.
  const before = takeReloadNote();
  if (before !== null) settings.open(reloadMessage(before, __BUILD_TIME__, formatStamp));
}
