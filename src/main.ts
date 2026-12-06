import { loadSong } from './song';
import demo from '../songs/igy-mukodik.txt?raw';

// Placeholder until the lyrics view (build step 2): proves the pipeline end to end.
const loaded = loadSong(demo);
const app = document.getElementById('app');
if (app && loaded.song && loaded.timeline) {
  app.textContent = loaded.song.title + ' / ' + loaded.timeline.total + ' s';
}
