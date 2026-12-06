import { StoredSong } from '../store/db';

/** One song file in the repository: its id (file name without .txt) and git hash. */
export interface RemoteFile {
  id: string;
  sha: string;
}

export interface SyncPlan {
  /** Repository is newer, device untouched (or does not have it): fetch. */
  pull: RemoteFile[];
  /** Device is newer and the repository still has the version it started from: write. */
  push: StoredSong[];
  /** Both changed. Keep the device's text as a copy, take the repository's. */
  conflict: { local: StoredSong; remote: RemoteFile }[];
  /** Deleted on the device, unchanged in the repository: delete there. */
  pushDelete: StoredSong[];
  /** Deleted on the device but changed in the repository meanwhile: the repository wins, fetch it back. */
  restore: RemoteFile[];
  /** Gone from the repository, untouched on the device: delete here, after asking. */
  removedRemotely: StoredSong[];
  /** Deletions that both sides already agree on: just forget them. */
  forget: StoredSong[];
}

/** Decides what a sync has to do. Pure: no network, no storage. */
export function planSync(local: StoredSong[], remote: RemoteFile[]): SyncPlan {
  const plan: SyncPlan = { pull: [], push: [], conflict: [], pushDelete: [], restore: [], removedRemotely: [], forget: [] };
  const remoteById: { [id: string]: RemoteFile } = {};
  remote.forEach((file) => (remoteById[file.id] = file));
  const seen: { [id: string]: boolean } = {};

  local.forEach((song) => {
    seen[song.id] = true;
    const file = remoteById[song.id];
    const deleted = song.text === null;
    if (!file) {
      if (deleted) plan.forget.push(song);
      // Edited here after it vanished there, or never uploaded: it goes up as a new file.
      else if (song.dirty || song.base === null) plan.push.push(song);
      else plan.removedRemotely.push(song);
      return;
    }
    const unchangedThere = file.sha === song.base;
    if (deleted) {
      if (unchangedThere) plan.pushDelete.push(song);
      else plan.restore.push(file);
    } else if (!song.dirty) {
      if (!unchangedThere) plan.pull.push(file);
    } else if (unchangedThere) {
      plan.push.push(song);
    } else {
      plan.conflict.push({ local: song, remote: file });
    }
  });
  remote.forEach((file) => {
    if (!seen[file.id]) plan.pull.push(file);
  });
  return plan;
}
