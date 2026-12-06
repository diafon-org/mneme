import { uniqueId } from '../library';
import { loadSong } from '../song';
import { SongDb, StoredSong } from '../store/db';
import { SongRemote, SyncError } from './github';
import { planSync, RemoteFile } from './plan';

export interface SyncReport {
  pulled: number;
  pushed: number;
  deleted: number;
  /** Things the singer should know about, in plain words. Empty when all went smoothly. */
  notes: string[];
}

export interface SyncOptions {
  /** Songs that are gone from the repository. Resolve true to remove them from the device too. */
  confirmRemoval(titles: string[]): Promise<boolean>;
  progress?(done: number, total: number): void;
}

/** How many songs are fetched at the same time. */
const PARALLEL = 4;

function titleOf(song: { id: string; text: string | null }): string {
  const loaded = song.text === null ? null : loadSong(song.text, song.id).song;
  return loaded ? loaded.title : song.id;
}

/** Runs `job` over `items`, a few at a time, in order of arrival. */
function pool<T>(items: T[], job: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = (): Promise<void> => {
    if (next >= items.length) return Promise.resolve();
    return job(items[next++]).then(worker);
  };
  const workers: Promise<void>[] = [];
  for (let i = 0; i < PARALLEL; i++) workers.push(worker());
  return Promise.all(workers).then(() => undefined);
}

/**
 * Brings the device and the repository to the same state without ever
 * overwriting an edit: see PLAN.md, "Content". Safe to interrupt and run again.
 */
export function runSync(db: SongDb, remote: SongRemote, options: SyncOptions): Promise<SyncReport> {
  const report: SyncReport = { pulled: 0, pushed: 0, deleted: 0, notes: [] };

  return Promise.all([db.all(), remote.list()]).then(([local, files]) => {
    const plan = planSync(local, files);
    const taken = local.map((song) => song.id).concat(files.map((file) => file.id));
    const total = plan.pull.length + plan.restore.length + plan.conflict.length + plan.push.length + plan.pushDelete.length;
    let done = 0;
    const tick = (): void => {
      done++;
      if (options.progress) options.progress(done, total);
    };

    /** Stores the repository's version, unless it is broken. */
    const fetchInto = (file: RemoteFile, hadGoodVersion: boolean): Promise<void> =>
      remote.read(file).then((raw) => {
        const text = raw.replace(/^﻿/, '');
        const loaded = loadSong(text, file.id);
        if (!loaded.song) {
          const first = loaded.errors[0];
          report.notes.push(
            '"' + file.id + '" has an error in the repository (line ' + first.line + ': ' + first.message + ')' +
              (hadGoodVersion ? '. The version on this device was kept.' : '. It was not added.'),
          );
          return;
        }
        report.pulled++;
        return db.put({ id: file.id, text, base: file.sha, dirty: false });
      });

    const upload = (song: StoredSong): Promise<void> => {
      const text = song.text as string;
      const verb = song.base === null ? 'Add ' : 'Update ';
      return remote.write(song.id, text, song.base, verb + titleOf(song)).then(
        (sha) => {
          report.pushed++;
          return db.put({ id: song.id, text, base: sha, dirty: false });
        },
        (error) => {
          if (!(error instanceof SyncError) || error.kind !== 'conflict') throw error;
          report.notes.push('"' + titleOf(song) + '" changed in the repository during the sync. Sync again.');
        },
      );
    };

    return pool(plan.pull, (file) => fetchInto(file, local.some((song) => song.id === file.id)).then(tick))
      .then(() => pool(plan.restore, (file) => {
        report.notes.push('"' + file.id + '" was deleted here but changed in the repository, so it is back.');
        return fetchInto(file, false).then(tick);
      }))
      .then(() =>
        // One at a time: each of these is a commit, and GitHub rejects commits that race each other.
        plan.conflict.reduce(
          (chain, pair) =>
            chain.then(() => {
              const copyId = uniqueId(pair.local.id + '-copy', taken);
              taken.push(copyId);
              report.notes.push(
                '"' + titleOf(pair.local) + '" was edited both here and in the repository. Your version is kept as "' + copyId + '".',
              );
              const copy: StoredSong = { id: copyId, text: pair.local.text, base: null, dirty: true };
              // The original now counts as synced at the repository's hash, so a broken
              // repository version cannot make every later sync produce another copy.
              return db
                .put(copy)
                .then(() => db.put({ id: pair.local.id, text: pair.local.text, base: pair.remote.sha, dirty: false }))
                .then(() => fetchInto(pair.remote, true))
                .then(() => upload(copy))
                .then(tick);
            }),
          Promise.resolve(),
        ),
      )
      .then(() => plan.push.reduce((chain, song) => chain.then(() => upload(song)).then(tick), Promise.resolve()))
      .then(() =>
        plan.pushDelete.reduce(
          (chain, song) =>
            chain
              .then(() => remote.remove(song.id, song.base as string, 'Delete ' + song.id))
              .then(() => db.remove(song.id))
              .then(() => {
                report.deleted++;
                tick();
              }),
          Promise.resolve(),
        ),
      )
      .then(() => Promise.all(plan.forget.map((song) => db.remove(song.id))))
      .then(() => {
        if (plan.removedRemotely.length === 0) return;
        return options.confirmRemoval(plan.removedRemotely.map(titleOf)).then((yes) =>
          Promise.all(
            plan.removedRemotely.map((song) => {
              if (yes) {
                report.deleted++;
                return db.remove(song.id);
              }
              // Kept on purpose: next sync uploads it again as a new file.
              return db.put({ id: song.id, text: song.text, base: null, dirty: true });
            }),
          ).then(() => {
            if (!yes) report.notes.push(plan.removedRemotely.length + ' song(s) missing from the repository were kept and will be uploaded again.');
          }),
        );
      })
      .then(() => report);
  });
}
