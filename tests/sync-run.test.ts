import { describe, expect, it } from 'vitest';
import { memoryDb, StoredSong } from '../src/store/db';
import { SongRemote, SyncError } from '../src/sync/github';
import { pool, runSync } from '../src/sync/run';

const text = (title: string, line = 'la') => 'title: ' + title + '\nduration: 10\n---\n[A]\n' + line + '\n';

/** A repository in memory. Hashes are just counters. */
function fakeRemote(files: { [id: string]: string }) {
  let counter = 0;
  const store: { [id: string]: { text: string; sha: string } } = {};
  Object.keys(files).forEach((id) => (store[id] = { text: files[id], sha: 'r' + ++counter }));
  const log: string[] = [];
  const remote: SongRemote = {
    list: () => Promise.resolve(Object.keys(store).map((id) => ({ id, sha: store[id].sha }))),
    read: (file) => Promise.resolve(store[file.id].text),
    write: (id, body, base, message) => {
      const current = store[id] ? store[id].sha : null;
      if (current !== base) return Promise.reject(new SyncError('changed', 'conflict'));
      store[id] = { text: body, sha: 'r' + ++counter };
      log.push(message);
      return Promise.resolve(store[id].sha);
    },
    remove: (id, _base, message) => {
      delete store[id];
      log.push(message);
      return Promise.resolve();
    },
  };
  return { remote, store, log };
}

const options = (answer = true, keep: 'device' | 'repository' | 'later' = 'later') => ({
  confirmRemoval: () => Promise.resolve(answer),
  resolveConflict: () => Promise.resolve(keep),
});
const byId = (list: StoredSong[]) => {
  const map: { [id: string]: StoredSong } = {};
  list.forEach((song) => (map[song.id] = song));
  return map;
};

describe('runSync', () => {
  it('first sync brings every song to the device', async () => {
    const db = memoryDb();
    const { remote } = fakeRemote({ a: text('A'), b: '﻿' + text('B') });
    const report = await runSync(db, remote, options());
    expect(report).toEqual({ pulled: 2, pushed: 0, deleted: 0, checked: expect.any(Number), notes: [] });
    const songs = byId(await db.all());
    expect(songs.a).toEqual({ id: 'a', text: text('A'), base: 'r1', dirty: false });
    expect(songs.b.text).toBe(text('B'));
  });

  it('uploads edits and new songs, then a second sync has nothing to do', async () => {
    const { remote, store, log } = fakeRemote({ a: text('A') });
    const db = memoryDb([
      { id: 'a', text: text('A', 'edited'), base: 'r1', dirty: true },
      { id: 'new', text: text('New'), base: null, dirty: true },
    ]);
    const report = await runSync(db, remote, options());
    expect(report.pushed).toBe(2);
    expect(store.a.text).toBe(text('A', 'edited'));
    expect(store.new.text).toBe(text('New'));
    expect(log).toEqual(['Update A', 'Add New']);
    expect((await db.all()).every((song) => !song.dirty && song.base !== null)).toBe(true);
    expect(await runSync(db, remote, options())).toEqual({ pulled: 0, pushed: 0, deleted: 0, checked: expect.any(Number), notes: [] });
  });

  it('on a conflict asks, and the device wins if told so', async () => {
    const { remote, store } = fakeRemote({ a: text('A', 'from the repository') });
    const db = memoryDb([{ id: 'a', text: text('A', 'from the device'), base: 'old', dirty: true }]);
    const report = await runSync(db, remote, options(true, 'device'));
    const songs = byId(await db.all());
    expect(store.a.text).toBe(text('A', 'from the device'));
    expect(songs.a).toEqual({ id: 'a', text: text('A', 'from the device'), base: store.a.sha, dirty: false });
    expect(report.pushed).toBe(1);
    expect(Object.keys(songs)).toEqual(['a']);
  });

  it('on a conflict the repository wins if told so', async () => {
    const { remote, store } = fakeRemote({ a: text('A', 'from the repository') });
    const db = memoryDb([{ id: 'a', text: text('A', 'from the device'), base: 'old', dirty: true }]);
    await runSync(db, remote, options(true, 'repository'));
    const songs = byId(await db.all());
    expect(store.a.text).toBe(text('A', 'from the repository'));
    expect(songs.a).toEqual({ id: 'a', text: text('A', 'from the repository'), base: 'r1', dirty: false });
  });

  it('on a conflict left for later nothing changes', async () => {
    const { remote, store } = fakeRemote({ a: text('A', 'from the repository') });
    const db = memoryDb([{ id: 'a', text: text('A', 'from the device'), base: 'old', dirty: true }]);
    const report = await runSync(db, remote, options(true, 'later'));
    expect(store.a.text).toBe(text('A', 'from the repository'));
    expect(byId(await db.all()).a.dirty).toBe(true);
    expect(report.notes.length).toBe(1);
  });

  it('push only uploads edits and fetches nothing', async () => {
    const { remote, store } = fakeRemote({ a: text('A'), other: text('Other') });
    const db = memoryDb([{ id: 'a', text: text('A', 'edited'), base: 'r1', dirty: true }]);
    const report = await runSync(db, remote, { confirmRemoval: () => Promise.resolve(true), resolveConflict: () => Promise.resolve('later' as const), pushOnly: true });
    expect(report).toEqual({ pulled: 0, pushed: 1, deleted: 0, checked: expect.any(Number), notes: [] });
    expect(store.a.text).toBe(text('A', 'edited'));
    expect(Object.keys(byId(await db.all()))).toEqual(['a']);
  });

  it('keeps the stored version when the repository has a broken song', async () => {
    const { remote } = fakeRemote({ a: 'title: A\n---\n[A {oops\n', fresh: 'no separator' });
    const db = memoryDb([{ id: 'a', text: text('A'), base: 'old', dirty: false }]);
    const report = await runSync(db, remote, options());
    const songs = byId(await db.all());
    expect(songs.a).toEqual({ id: 'a', text: text('A'), base: 'old', dirty: false });
    expect(songs.fresh).toBeUndefined();
    expect(report.pulled).toBe(0);
    expect(report.notes.length).toBe(2);
    expect(report.notes.join(' ')).toContain('line 3');
  });

  it('carries deletions to the repository', async () => {
    const { remote, store, log } = fakeRemote({ a: text('A'), b: text('B') });
    const db = memoryDb([
      { id: 'a', text: null, base: 'r1', dirty: true },
      { id: 'b', text: text('B'), base: 'r2', dirty: false },
    ]);
    const report = await runSync(db, remote, options());
    expect(report.deleted).toBe(1);
    expect(store.a).toBeUndefined();
    expect(log).toEqual(['Delete a']);
    expect((await db.all()).map((song) => song.id)).toEqual(['b']);
  });

  it('brings back a song deleted here but changed there', async () => {
    const { remote } = fakeRemote({ a: text('A', 'newer') });
    const db = memoryDb([{ id: 'a', text: null, base: 'old', dirty: true }]);
    const report = await runSync(db, remote, options());
    expect(byId(await db.all()).a.text).toBe(text('A', 'newer'));
    expect(report.notes.length).toBe(1);
  });

  it('removes songs that vanished from the repository only when confirmed', async () => {
    const stored: StoredSong[] = [{ id: 'gone', text: text('Gone'), base: 'r9', dirty: false }];
    const no = memoryDb(stored.slice());
    const kept = await runSync(no, fakeRemote({}).remote, options(false));
    expect(byId(await no.all()).gone).toEqual({ id: 'gone', text: text('Gone'), base: null, dirty: true });
    expect(kept.deleted).toBe(0);
    expect(kept.notes.length).toBe(1);

    const yes = memoryDb(stored.slice());
    const removed = await runSync(yes, fakeRemote({}).remote, options(true));
    expect(await yes.all()).toEqual([]);
    expect(removed.deleted).toBe(1);
  });

  it('stops with a clear error when the token is rejected', async () => {
    const remote: SongRemote = {
      list: () => Promise.reject(new SyncError('GitHub rejected the token.', 'auth')),
      read: () => Promise.reject(new Error('unused')),
      write: () => Promise.reject(new Error('unused')),
      remove: () => Promise.reject(new Error('unused')),
    };
    await expect(runSync(memoryDb(), remote, options())).rejects.toMatchObject({ kind: 'auth' });
  });
});

describe('pool', () => {
  it('starts nothing new after a failure and settles only when the running jobs have ended', async () => {
    const started: number[] = [];
    const ended: number[] = [];
    const release: { [n: number]: () => void } = {};
    const job = (n: number): Promise<void> => {
      started.push(n);
      if (n === 1) return Promise.reject(new Error('boom'));
      return new Promise<void>((resolve) => {
        release[n] = () => {
          ended.push(n);
          resolve();
        };
      });
    };
    let settled = '';
    const run = pool([0, 1, 2, 3, 4, 5, 6, 7], job).then(
      () => (settled = 'ok'),
      (error: Error) => (settled = error.message),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Four at a time; the failure of item 1 must not hand out item 4.
    expect(started).toEqual([0, 1, 2, 3]);
    expect(settled).toBe('');
    [0, 2, 3].forEach((n) => release[n]());
    await run;
    expect(settled).toBe('boom');
    expect(started).toEqual([0, 1, 2, 3]);
    expect(ended).toEqual([0, 2, 3]);
  });
  it('runs every item when nothing fails', async () => {
    const seen: number[] = [];
    await pool([1, 2, 3, 4, 5, 6], (n) => Promise.resolve().then(() => void seen.push(n)));
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
