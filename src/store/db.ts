/** A song as kept on the device. */
export interface StoredSong {
  /** File name in the song repository without `.txt`. Never changes, even if the title does. */
  id: string;
  /** Song source. Null only for a deletion that still has to reach the repository. */
  text: string | null;
  /** Git hash of the repository version this text is based on. Null if it never came from there. */
  base: string | null;
  /** Changed on this device since `base`. */
  dirty: boolean;
}

export interface SongDb {
  all(): Promise<StoredSong[]>;
  put(song: StoredSong): Promise<void>;
  remove(id: string): Promise<void>;
}

const NAME = 'mneme';
const STORE = 'songs';

/** Songs in a plain object: for tests, and for browsers where IndexedDB is blocked. */
export function memoryDb(initial?: StoredSong[]): SongDb {
  const map: { [id: string]: StoredSong } = {};
  (initial || []).forEach((song) => (map[song.id] = song));
  return {
    all: () => Promise.resolve(Object.keys(map).map((id) => map[id])),
    put: (song) => {
      map[song.id] = song;
      return Promise.resolve();
    },
    remove: (id) => {
      delete map[id];
      return Promise.resolve();
    },
  };
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Opens the on-device song store. Falls back to memory if IndexedDB cannot be used. */
export function openSongDb(): Promise<SongDb> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('no IndexedDB'));
      return;
    }
    const open = window.indexedDB.open(NAME, 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error('IndexedDB blocked'));
  }).then(
    (db): SongDb => {
      const store = (mode: IDBTransactionMode): IDBObjectStore => db.transaction(STORE, mode).objectStore(STORE);
      return {
        all: () => request(store('readonly').getAll() as IDBRequest<StoredSong[]>),
        put: (song) => request(store('readwrite').put(song)).then(() => undefined),
        remove: (id) => request(store('readwrite').delete(id)).then(() => undefined),
      };
    },
    () => memoryDb(),
  );
}
