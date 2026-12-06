import { LibrarySong } from '../songs';
import {
  AppState,
  loadPosition,
  loadState,
  prefsFor,
  savePosition,
  saveState,
  SIZES,
  SPEED_MAX,
  SPEED_MIN,
  SPEED_STEP,
} from '../store/settings';
import { el, formatTime } from './dom';
import { LyricsView } from './lyrics';

const ICONS = {
  songs: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  prev: '<path d="M6 15l6-6 6 6"/>',
  next: '<path d="M6 9l6 6 6-6"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z" fill="currentColor" stroke="none"/>',
};

function icon(name: keyof typeof ICONS, size: number): string {
  return (
    '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>'
  );
}

/** Finger travel in px before a touch counts as a drag instead of a tap. */
const DRAG_SLOP = 8;
/** A hidden or stalled page must not make the song jump ahead. */
const MAX_FRAME_SECONDS = 0.25;
const SAVE_EVERY_MS = 1000;

export function startApp(root: HTMLElement, library: LibrarySong[]): void {
  const state: AppState = loadState();
  // Until the picker exists, tonight's list is the whole library.
  const list = library;
  let current = 0;
  let time = 0;
  let playing = false;
  let size = 0;
  let speed = 100;
  let lastFrame = 0;
  let lastSave = 0;
  let shownSecond = -1;
  let frame = 0;

  // Structure
  const main = el('div', 'main');
  const header = el('div', 'header');
  const position = el('span', 'position');
  const title = el('h1', 'title');
  const clock = el('span', 'clock');
  header.appendChild(position);
  header.appendChild(title);
  header.appendChild(clock);
  const progress = el('div', 'progress');
  const progressFill = el('div', 'progress-fill');
  const ticks = el('div', 'ticks');
  progress.appendChild(progressFill);
  progress.appendChild(ticks);
  const view = new LyricsView();
  main.appendChild(header);
  main.appendChild(progress);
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
  const songsButton = button('', 'Song list', icon('songs', 24) + '<small>Songs</small>', () => undefined);
  songsButton.disabled = true; // build step 3
  const prevButton = button('', 'Previous song', icon('prev', 24) + '<small>Prev</small>', () => go(current - 1));
  const nextButton = button('', 'Next song', icon('next', 24) + '<small>Next</small>', () => go(current + 1));
  rail.appendChild(el('div', 'sep'));
  const largerButton = button('big', 'Larger text', 'A+', () => setSize(size + 1));
  const sizeReadout = el('span', 'readout');
  rail.appendChild(sizeReadout);
  const smallerButton = button('', 'Smaller text', 'A−', () => setSize(size - 1));
  rail.appendChild(el('div', 'sep'));
  const fasterButton = button('big', 'Faster', '+', () => setSpeed(speed + SPEED_STEP));
  const speedReadout = el('span', 'readout strong');
  rail.appendChild(speedReadout);
  const slowerButton = button('big', 'Slower', '−', () => setSpeed(speed - SPEED_STEP));
  const playButton = button('play', 'Play', icon('play', 30), () => toggle());

  root.appendChild(main);
  root.appendChild(rail);

  // State
  const song = (): LibrarySong => list[current];
  const total = (): number => song().timeline.total;

  function remember(): void {
    state.songId = song().id;
    saveState(state);
  }

  function rememberPosition(): void {
    savePosition({ songId: song().id, time });
    lastSave = Date.now();
  }

  function showChrome(): void {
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
    sizeReadout.textContent = SIZES[size] + ' px';
    speedReadout.textContent = speed + '%';
    largerButton.disabled = size >= SIZES.length - 1;
    smallerButton.disabled = size <= 0;
    fasterButton.disabled = speed >= SPEED_MAX;
    slowerButton.disabled = speed <= SPEED_MIN;
    prevButton.disabled = current <= 0;
    nextButton.disabled = current >= list.length - 1;
    playButton.innerHTML = icon(playing ? 'pause' : 'play', 30);
    playButton.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }

  function setPlaying(next: boolean): void {
    if (next === playing) return;
    playing = next;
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
    seek(time + (elapsed * speed) / 100);
    if (time >= total()) {
      setPlaying(false);
      return;
    }
    if (Date.now() - lastSave >= SAVE_EVERY_MS) rememberPosition();
    frame = window.requestAnimationFrame(tick);
  }

  function setSize(next: number): void {
    next = Math.min(SIZES.length - 1, Math.max(0, next));
    if (next === size) return;
    size = next;
    (state.songs[song().id] = state.songs[song().id] || {}).size = size;
    remember();
    view.setFontSize(SIZES[size]);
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

  function open(index: number, at: number): void {
    setPlaying(false);
    current = index;
    const entry = song();
    const prefs = prefsFor(state, entry.id);
    size = prefs.size;
    speed = prefs.speed;
    position.textContent = current + 1 + ' / ' + list.length;
    title.textContent = entry.song.title;
    ticks.textContent = '';
    entry.timeline.sectionStarts.forEach((start) => {
      if (start <= 0 || start >= entry.timeline.total) return;
      const tick = el('div', 'tick');
      tick.style.left = (start / entry.timeline.total) * 100 + '%';
      ticks.appendChild(tick);
    });
    view.render(entry.song, entry.timeline);
    view.setFontSize(SIZES[size]);
    shownSecond = -1;
    time = Math.min(entry.timeline.total, Math.max(0, at));
    view.setTime(time);
    view.layout();
    showChrome();
    showControls();
    remember();
    rememberPosition();
  }

  function go(index: number): void {
    if (index < 0 || index >= list.length || index === current) return;
    open(index, 0);
  }

  // Drag and tap on the lyrics. Touch events, because iOS 12 has no Pointer Events.
  let pressY = 0;
  let pressTime = 0;
  let pressed = false;
  let dragging = false;

  function press(y: number): void {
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
      setPlaying(false);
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
    if (dragging) rememberPosition();
    else toggle();
    dragging = false;
  }

  view.root.addEventListener('touchstart', (event) => {
    if (event.touches.length === 1) press(event.touches[0].clientY);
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
    if (event.button === 0) press(event.clientY);
  });
  window.addEventListener('mousemove', (event) => move(event.clientY));
  window.addEventListener('mouseup', () => release());
  view.root.addEventListener('wheel', (event) => {
    setPlaying(false);
    seek(view.timeAfterDrag(time, -event.deltaY));
    rememberPosition();
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === ' ') toggle();
    else if (event.key === 'ArrowRight') go(current + 1);
    else if (event.key === 'ArrowLeft') go(current - 1);
    else return;
    event.preventDefault();
  });

  // No page scrolling, rubber band or pinch zoom anywhere in the app.
  document.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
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
  let start = 0;
  for (let i = 0; i < list.length; i++) if (list[i].id === state.songId) start = i;
  open(start, saved && saved.songId === list[start].id ? saved.time : 0);
}
