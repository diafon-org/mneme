import './style.css';
import { fakeLibrary } from './dev/fake';
import { demoLibrary } from './songs';
import { startApp } from './ui/app';

const root = document.getElementById('app');
if (root) {
  let library = demoLibrary();
  // Development server only: `?fake=60` adds placeholder songs to try long lists.
  if (import.meta.env.DEV) {
    const fake = /[?&]fake=(\d+)/.exec(window.location.search);
    if (fake) library = library.concat(fakeLibrary(parseInt(fake[1], 10)));
  }
  startApp(root, library);
}
