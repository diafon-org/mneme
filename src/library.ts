import { loadSong, Song, Timeline } from './song';
import { SongDb, StoredSong } from './store/db';
import { fold, sortByTitle } from './store/tonight';
import hu from '../songs/igy-mukodik.txt?raw';
import en from '../songs/how-it-works.txt?raw';
import { t, uiLang } from './i18n';

export interface LibrarySong {
  id: string;
  song: Song;
  timeline: Timeline;
  /** Source text, as edited. */
  text: string;
  /** One of the songs that ship with the app. Not editable, never synced. */
  demo: boolean;
  /** Changed on this device and not yet in the repository. */
  dirty: boolean;
}

/** A file name for a new song: lower case ASCII and hyphens. Pure. */
export function slugify(title: string): string {
  return fold(title).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'song';
}

/** `base`, or `base-2`, `base-3`... if taken. Pure. */
export function uniqueId(base: string, taken: string[]): string {
  if (taken.indexOf(base) < 0) return base;
  let n = 2;
  while (taken.indexOf(base + '-' + n) >= 0) n++;
  return base + '-' + n;
}

/** What a new song starts as: section names and lyrics language follow the interface. */
export function newSongTemplate(): string {
  return 'title: \nlang: ' + uiLang() + '\n---\n[' + t('Intro') + '] {0:10}\n\n[' + t('Verse 1') + ']\n\n\n[' + t('Chorus') + ']\n\n';
}

function build(id: string, text: string, demo: boolean, dirty: boolean): LibrarySong | null {
  const loaded = loadSong(text, id);
  if (!loaded.song || !loaded.timeline) return null;
  return { id, song: loaded.song, timeline: loaded.timeline, text, demo, dirty };
}

const DEMOS: LibrarySong[] = [
  build('demo/igy-mukodik', hu, true, false),
  build('demo/how-it-works', en, true, false),
].filter((entry): entry is LibrarySong => entry !== null);

/**
 * The songs the app works with: what is stored on the device, or the demo
 * songs while nothing is. Keeps a parsed copy in memory; the database is the truth.
 */
export class Library {
  private list: LibrarySong[] = DEMOS;
  private stored: StoredSong[] = [];

  constructor(readonly db: SongDb) {}

  /** Reads everything from the database again. Call after anything else wrote to it. */
  reload(): Promise<void> {
    return this.db.all().then((stored) => {
      this.stored = stored;
      const songs: LibrarySong[] = [];
      stored.forEach((record) => {
        if (record.text === null) return;
        const entry = build(record.id, record.text, false, record.dirty);
        if (entry) songs.push(entry);
      });
      const source = songs.length > 0 ? songs : DEMOS;
      this.list = sortByTitle(source.map((entry) => ({ id: entry.id, title: entry.song.title, entry }))).map(
        (item) => item.entry,
      );
    });
  }

  /** Sorted A to Z. */
  all(): LibrarySong[] {
    return this.list;
  }

  /** A song of the library, or one of the guide songs: those stay reachable when the library has real songs. */
  find(id: string | null): LibrarySong | null {
    for (let i = 0; i < this.list.length; i++) if (this.list[i].id === id) return this.list[i];
    for (let i = 0; i < DEMOS.length; i++) if (DEMOS[i].id === id) return DEMOS[i];
    return null;
  }

  /** The song that explains the app. Always there, also when it is not in the list. */
  guide(): LibrarySong {
    // In the language of the interface.
    return uiLang() === 'hu' || DEMOS.length < 2 ? DEMOS[0] : DEMOS[1];
  }

  /** Everything in the database, deletions waiting for sync included. */
  records(): StoredSong[] {
    return this.stored;
  }

  /** Stores a new song (`id` null) or a new text for an existing one. The text must parse. */
  save(id: string | null, text: string): Promise<string> {
    const loaded = loadSong(text);
    if (!loaded.song) return Promise.reject(new Error(t('The song has errors.')));
    const existing = id === null ? null : this.record(id);
    const target =
      id !== null
        ? id
        : uniqueId(
            slugify(loaded.song.title),
            this.stored.map((record) => record.id),
          );
    const record: StoredSong = { id: target, text, base: existing ? existing.base : null, dirty: true };
    return this.db
      .put(record)
      .then(() => this.reload())
      .then(() => target);
  }

  /** Removes a song. If the repository has it, the deletion is kept until the next sync carries it there. */
  remove(id: string): Promise<void> {
    const existing = this.record(id);
    if (!existing) return Promise.resolve();
    const done =
      existing.base === null ? this.db.remove(id) : this.db.put({ id, text: null, base: existing.base, dirty: true });
    return done.then(() => this.reload());
  }

  /** The repository has (or had) this song: taking it off the device does not delete it there. */
  inRepository(id: string): boolean {
    const existing = this.record(id);
    return existing !== null && existing.base !== null;
  }

  /**
   * Takes the device's copy away and tells the repository nothing: a song that
   * is there comes back with the next sync. Changes not yet uploaded are lost.
   */
  forget(id: string): Promise<void> {
    return this.db.remove(id).then(() => this.reload());
  }

  /** The same for every song on the device, waiting deletions included. */
  forgetAll(): Promise<void> {
    return this.stored
      .reduce((chain, record) => chain.then(() => this.db.remove(record.id)), Promise.resolve())
      .then(() => this.reload());
  }

  /** Songs changed here and not yet in the repository, deletions included. */
  pending(): number {
    return this.stored.filter((record) => record.dirty).length;
  }

  private record(id: string): StoredSong | null {
    for (let i = 0; i < this.stored.length; i++) if (this.stored[i].id === id) return this.stored[i];
    return null;
  }
}
