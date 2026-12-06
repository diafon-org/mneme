import './style.css';
import { fakeSongs } from './dev/fake';
import { Library } from './library';
import { memoryDb, openSongDb } from './store/db';
import { startApp } from './ui/app';
import { rootSize } from './ui/scale';
import { preventZoom } from './ui/nozoom';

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
    navigator.serviceWorker.register('sw.js').catch(() => undefined);
  });
}
