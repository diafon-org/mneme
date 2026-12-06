import { loadSong } from '../song';
import { LibrarySong } from '../songs';

/** Placeholder songs for trying the picker with a long list. Development server only. */
export function fakeLibrary(count: number): LibrarySong[] {
  const first = ['Amber', 'Blue', 'Cold', 'Distant', 'Early', 'Faint', 'Grey', 'Hollow', 'Iron', 'Late', 'Őszi', 'Új', 'Zöld'];
  const second = ['River', 'Window', 'Coffee', 'Fires', 'Train', 'Signal', 'Harbour', 'Kites', 'Lights', 'Morning', 'Night'];
  const library: LibrarySong[] = [];
  for (let i = 0; i < count; i++) {
    const title = (i % 17 === 5 ? (i + 1) * 4 + ' ' : '') + first[(i * 7) % first.length] + ' ' + second[(i * 5) % second.length] + ' ' + (i + 1);
    const text =
      'title: ' + title + '\nduration: ' + (150 + ((i * 37) % 180)) +
      '\n---\n[Intro] {0:10}\n[Verse 1]\nla la la\nla la la la\n[Chorus] x2\nna na na\nna na\n[Verse 2]\nla la\nla\n[Chorus] x2\n';
    const loaded = loadSong(text);
    if (loaded.song && loaded.timeline) library.push({ id: 'fake/' + i, song: loaded.song, timeline: loaded.timeline });
  }
  return library;
}
