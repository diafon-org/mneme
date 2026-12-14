import { loadSong } from '../song';
import { SongDb, StoredSong } from '../store/db';
import { SongRemote, SyncError } from './github';
import { planSync, RemoteFile } from './plan';
import { t, tIssue } from '../i18n';

export interface SyncReport {
  pulled: number;
  pushed: number;
  deleted: number;
  /** Songs found in the repository and compared with this device. */
  checked: number;
  /** Things the singer should know about, in plain words. Empty when all went smoothly. */
  notes: string[];
}

export interface SyncOptions {
  /**
   * A song changed both here and in the repository. `device`: this device's text
   * replaces the repository's. `repository`: the other way round. `later`: touch nothing.
   */
  resolveConflict(title: string): Promise<'device' | 'repository' | 'later'>;
  /** Only carry this device's changes up; fetch nothing new. For the upload right after an edit. */
  pushOnly?: boolean;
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

/**
 * Runs `job` over `items`, a few at a time, in order of arrival. After a failure no new
 * item is started, and the promise settles only when every job already under way has
 * ended: nothing of a failed sync keeps running behind its error message.
 */
export function pool<T>(items: T[], job: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  let failed = false;
  let failure: unknown = null;
  const worker = (): Promise<void> => {
    if (failed || next >= items.length) return Promise.resolve();
    return job(items[next++]).then(worker, (error) => {
      if (!failed) {
        failed = true;
        failure = error;
      }
    });
  };
  const workers: Promise<void>[] = [];
  for (let i = 0; i < PARALLEL; i++) workers.push(worker());
  return Promise.all(workers).then(() => {
    if (failed) throw failure;
  });
}

/**
 * Brings the device and the repository to the same state. An edit is never
 * overwritten without asking: see PLAN.md, "Content". Safe to interrupt and run again.
 */
export function runSync(db: SongDb, remote: SongRemote, options: SyncOptions): Promise<SyncReport> {
  const report: SyncReport = { pulled: 0, pushed: 0, deleted: 0, checked: 0, notes: [] };

  return Promise.all([db.all(), remote.list()]).then(([local, files]) => {
    const plan = planSync(local, files);
    report.checked = files.length;
    if (options.pushOnly) {
      plan.pull = [];
      plan.restore = [];
      plan.removedRemotely = [];
    }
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
            t('“{0}” has an error in the repository (line {1}: {2}).', file.id, first.line, tIssue(first.message)) +
              ' ' +
              (hadGoodVersion ? t('The version on this device was kept.') : t('It was not added.')),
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
          report.notes.push(t('“{0}” changed in the repository during the sync. Sync again.', titleOf(song)));
        },
      );
    };

    return pool(plan.pull, (file) => fetchInto(file, local.some((song) => song.id === file.id)).then(tick))
      .then(() => pool(plan.restore, (file) => {
        report.notes.push(t('“{0}” was deleted here but changed in the repository, so it is back.', file.id));
        return fetchInto(file, false).then(tick);
      }))
      .then(() =>
        // One at a time: each of these is a commit, and GitHub rejects commits that race each other.
        plan.conflict.reduce(
          (chain, pair) =>
            chain.then(() =>
              // Both sides changed: one of them has to go, and only the singer can say which.
              options.resolveConflict(titleOf(pair.local)).then((keep) => {
                if (keep === 'device') return upload({ id: pair.local.id, text: pair.local.text, base: pair.remote.sha, dirty: true }).then(tick);
                if (keep === 'repository') return fetchInto(pair.remote, true).then(tick);
                report.notes.push(t('“{0}” differs here and in the repository. Left as it is; sync again to decide.', titleOf(pair.local)));
                tick();
              }),
            ),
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
            if (!yes) report.notes.push(t('{0} song(s) missing from the repository were kept and will be uploaded again.', plan.removedRemotely.length));
          }),
        );
      })
      .then(() => report);
  });
}
