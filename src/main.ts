import './style.css';
import { fakeSongs } from './dev/fake';
import { Library } from './library';
import { memoryDb, openSongDb } from './store/db';
import { startApp } from './ui/app';
import { rootSize } from './ui/scale';
import { preventZoom } from './ui/nozoom';
import { activity } from './ui/activity';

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
  const worker = navigator.serviceWorker;
  // A new version: the new service worker takes over while this page still runs the
  // old files. Reload once to get them, but never in the middle of a song. Song,
  // position and settings are stored, so the reload comes back to the same place.
  const hadController = !!worker.controller;
  let updated = false;
  worker.addEventListener('controllerchange', () => {
    updated = hadController;
  });
  window.setInterval(() => {
    // Nor while a sheet is open: an editor may hold unsaved text.
    const sheetOpen = [].some.call(document.querySelectorAll('.overlay'), (node: HTMLElement) => node.style.display !== 'none');
    if (updated && !activity.playing && !sheetOpen) {
      updated = false;
      window.location.reload();
    }
  }, 2000);
  window.addEventListener('load', () => {
    worker
      // Do not let the browser's cache hold back sw.js (GitHub Pages allows 10 minutes).
      .register('sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        const check = (): void => {
          registration.update().catch(() => undefined);
        };
        check();
        // This page runs: files of earlier versions are no longer needed.
        if (worker.controller) worker.controller.postMessage('cleanup');
        // The home screen app is often resumed, not started: look for a new version then too.
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) check();
        });
      })
      .catch(() => undefined);
  });
}
