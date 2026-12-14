import './style.css';
import { fakeSongs } from './dev/fake';
import { Library } from './library';
import { memoryDb, openSongDb } from './store/db';
import { startApp } from './ui/app';
import { isCompact, rootSize } from './ui/scale';
import { preventZoom } from './ui/nozoom';
import { activity } from './ui/activity';
import { forceReload, isNewer, latestRelease } from './update';
import { pickUiLang, setUiLang, t, uiLang } from './i18n';
import { loadState } from './store/settings';

// Before anything is drawn: the language chosen in Settings, or else the device's.
setUiLang(pickUiLang(loadState().ui, navigator.language));
document.documentElement.lang = uiLang();

preventZoom();

// Everything is sized in rem: fit the design to this screen. Registered before the
// app, so its own resize handler measures the new sizes.
let fitted = '';
function fit(): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const size = rootSize(width, height);
  // The style sheet lays a phone out differently (compact), and differently again held upright.
  const layout = (isCompact(width, height) ? 'compact' : '') + (height > width ? ' upright' : '');
  const key = size + layout;
  if (key === fitted) return;
  const first = fitted === '';
  fitted = key;
  document.documentElement.style.fontSize = size + 'px';
  document.documentElement.className = layout;
  // A size found late (see below) arrives without a resize event: tell the views to measure again.
  if (!first) window.dispatchEvent(new Event('resize'));
}
// A home screen app on iOS 12 can report the screen of a moment ago: the old orientation
// right after a turn, or a wrong size as it starts or comes back to the front. Look again
// a few times, or one wrong reading leaves everything too small until the next turn.
function fitSoon(): void {
  fit();
  [100, 300, 700, 1500].forEach((delay) => window.setTimeout(fit, delay));
}
fitSoon();
window.addEventListener('resize', fit);
window.addEventListener('orientationchange', fitSoon);
window.addEventListener('pageshow', fitSoon);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) fitSoon();
});

const root = document.getElementById('app');
if (root) {
  // Development server only: `?fake=60` runs on placeholder songs in memory to try long lists.
  const fake = import.meta.env.DEV ? /[?&]fake=(\d+)/.exec(window.location.search) : null;
  const db = fake ? Promise.resolve(memoryDb(fakeSongs(parseInt(fake[1], 10)))) : openSongDb();
  db.then((songs) => {
    const library = new Library(songs);
    return library.reload().then(() => {
      startApp(root, library);
      // Line positions are measured; measure again once the web font has replaced the fallback.
      const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
      if (fonts) fonts.ready.then(() => window.dispatchEvent(new Event('resize')));
    });
  });
}

// Offline start. Needs HTTPS (or localhost), so it is skipped on the LAN preview.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Do not let the browser's cache hold back sw.js (GitHub Pages allows 10 minutes).
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => undefined);
  });

  // A running app never reloads by itself. It asks the server which release is out
  // (which also proves there is a network) and, if that is newer, offers it: a note
  // at the foot of the screen, shown only while nothing plays and no sheet is open.
  // It can be tapped to update or closed; closed, it stays away until a still newer release.
  let note: HTMLElement | null = null;
  let declined = __BUILD_TIME__;
  const idle = (): boolean =>
    !activity.playing && ![].some.call(document.querySelectorAll('.overlay'), (node: HTMLElement) => node.style.display !== 'none');
  const lookForRelease = (): void => {
    latestRelease().then((latest) => {
      if (note || latest === null || !isNewer(latest, declined)) return;
      const box = document.createElement('div');
      box.className = 'update-note';
      const take = document.createElement('button');
      take.type = 'button';
      take.className = 'update-take';
      take.textContent = t('New version · tap to update');
      take.addEventListener('click', () => forceReload());
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.className = 'update-dismiss';
      dismiss.setAttribute('aria-label', t('Not now'));
      dismiss.textContent = '×';
      dismiss.addEventListener('click', () => {
        declined = latest;
        if (box.parentNode) box.parentNode.removeChild(box);
        note = null;
      });
      box.appendChild(take);
      box.appendChild(dismiss);
      box.style.display = idle() ? '' : 'none';
      document.body.appendChild(box);
      note = box;
    });
  };
  window.setInterval(() => {
    if (note) note.style.display = idle() ? '' : 'none';
  }, 1000);
  lookForRelease();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) lookForRelease();
  });
  // An app left open on the stand never comes "back to the front": ask every few minutes too.
  window.setInterval(() => {
    if (!document.hidden && !activity.playing) lookForRelease();
  }, 5 * 60 * 1000);
}
