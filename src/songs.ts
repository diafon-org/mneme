import { loadSong, Song, Timeline } from './song';
import hu from '../songs/igy-mukodik.txt?raw';
import en from '../songs/how-it-works.txt?raw';

export interface LibrarySong {
  id: string;
  song: Song;
  timeline: Timeline;
}

/**
 * The demo songs that ship with the app. Until Drive sync and the picker exist
 * (build steps 3 and 5) they are also the whole library and tonight's list.
 */
export function demoLibrary(): LibrarySong[] {
  const sources: [string, string][] = [
    ['demo/igy-mukodik', hu],
    ['demo/how-it-works', en],
  ];
  const library: LibrarySong[] = [];
  for (const [id, text] of sources) {
    const loaded = loadSong(text, id);
    if (loaded.song && loaded.timeline) library.push({ id, song: loaded.song, timeline: loaded.timeline });
  }
  return library;
}
