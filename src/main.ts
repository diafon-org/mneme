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
  const worker = navigator.serviceWorker;
  // A new version: the new service worker takes over while this page still runs the
  // old files. Reload once to get them, but never in the middle of a song. Song,
  // position and settings are stored, so the reload comes back to the same place.
  const hadController = !!worker.controller;
  let updated = false;
  worker.addEventListener('controllerchange', () => {
    updated = hadController;
  });
  // Nor while a sheet is open: an editor may hold unsaved text.
  const idle = (): boolean =>
    !activity.playing && ![].some.call(document.querySelectorAll('.overlay'), (node: HTMLElement) => node.style.display !== 'none');
  window.setInterval(() => {
    if (updated && idle()) {
      updated = false;
      window.location.reload();
    }
  }, 2000);

  // The safety net for a service worker that does not switch (seen on iOS 12): ask the
  // server which release is out. If this page is still an older one a while later, load
  // the new one by force, once per release; after that a note stays up to do it by hand.
  const GRACE_MS = 15000;
  const TRIED_KEY = 'mneme.forced';
  let note: HTMLElement | null = null;
  const lookForRelease = (): void => {
    latestRelease().then((latest) => {
      if (latest === null || !isNewer(latest, __BUILD_TIME__)) return;
      window.setTimeout(function wait() {
        if (!idle()) {
          window.setTimeout(wait, 2000);
          return;
        }
        let tried: string | null = null;
        try {
          tried = window.localStorage.getItem(TRIED_KEY);
          window.localStorage.setItem(TRIED_KEY, latest);
        } catch (error) {
          tried = latest;
        }
        if (tried !== latest) {
          forceReload();
          return;
        }
        if (note) return;
        note = document.createElement('button');
        note.className = 'update-note';
        note.textContent = 'New version · tap to update';
        note.addEventListener('click', () => forceReload());
        document.body.appendChild(note);
      }, GRACE_MS);
    });
  };
  lookForRelease();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) lookForRelease();
  });
  window.addEventListener('load', () => {
    worker
      // Do not let the browser's cache hold back sw.js (GitHub Pages allows 10 minutes).
      .register('sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        const check = (): void => {
          registration.update().catch(() => undefined);
        };
        check();
        // The home screen app is often resumed, not started: look for a new version then too.
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) check();
        });
      })
      .catch(() => undefined);
  });
}
