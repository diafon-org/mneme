import './style.css';
import { fakeSongs } from './dev/fake';
import { Library } from './library';
import { memoryDb, openSongDb } from './store/db';
import { startApp } from './ui/app';
import { rootSize } from './ui/scale';
import { preventZoom } from './ui/nozoom';
import { activity } from './ui/activity';
import { forceReload, isNewer, latestRelease } from './update';

preventZoom();

// Everything is sized in rem: fit the design to this screen. Registered before the
// app, so its own resize handler measures the new sizes.
function fit(): void {
  document.documentElement.style.fontSize = rootSize(window.innerWidth, window.innerHeight) + 'px';
}
fit();
window.addEventListener('resize', fit);
window.addEventListener('orientationchange', fit);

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
  // the singer can tap, shown only while nothing plays and no sheet is open.
  let note: HTMLElement | null = null;
  const idle = (): boolean =>
    !activity.playing && ![].some.call(document.querySelectorAll('.overlay'), (node: HTMLElement) => node.style.display !== 'none');
  const lookForRelease = (): void => {
    latestRelease().then((latest) => {
      if (note || latest === null || !isNewer(latest, __BUILD_TIME__)) return;
      note = document.createElement('button');
      note.className = 'update-note';
      note.textContent = 'New version · tap to update';
      note.style.display = idle() ? '' : 'none';
      note.addEventListener('click', () => forceReload());
      document.body.appendChild(note);
    });
  };
  window.setInterval(() => {
    if (note) note.style.display = idle() ? '' : 'none';
  }, 1000);
  lookForRelease();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) lookForRelease();
  });
}
