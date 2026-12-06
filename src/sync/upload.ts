import { Library } from '../library';
import { loadSync } from '../store/settings';
import { githubRemote } from './github';
import { beginSync, endSync } from './lock';
import { runSync, SyncOptions } from './run';

/**
 * Two plain questions instead of one with unclear buttons: a wrong tap must not
 * cost the singer her edits.
 */
export const askConflict: SyncOptions['resolveConflict'] = (title) => {
  const name = '“' + title + '”';
  if (window.confirm(name + ' was changed here and in the repository too.\n\nKeep the version on this device? The one in the repository is overwritten.')) {
    return Promise.resolve('device');
  }
  if (window.confirm('Take the version of ' + name + ' from the repository then? The changes made on this device are lost.')) {
    return Promise.resolve('repository');
  }
  return Promise.resolve('later');
};

/** Changes that could go up now: 0 without a token. */
export function waiting(library: Library): number {
  return loadSync().token === '' ? 0 : library.pending();
}

/**
 * Carries this device's changes to the repository and fetches nothing else.
 * Resolves with a line to show the singer, or null when there was nothing to say.
 */
export function uploadChanges(library: Library): Promise<string | null> {
  const sync = loadSync();
  const count = library.pending();
  if (sync.token === '' || count === 0) return Promise.resolve(null);
  if (navigator.onLine === false) {
    return Promise.resolve('Saved on this device. No network: upload it later from the song list.');
  }
  if (!beginSync()) return Promise.resolve('Saved on this device. A sync is running: upload it from the song list when that has ended.');
  let tookTheirs = false;
  return runSync(library.db, githubRemote(sync.repo, sync.token), {
    pushOnly: true,
    resolveConflict: (title) =>
      askConflict(title).then((keep) => {
        if (keep === 'repository') tookTheirs = true;
        return keep;
      }),
    confirmRemoval: () => Promise.resolve(false),
  }).then(
    (report) =>
      library.reload().then(() => {
        const left = library.pending();
        if (left === 0 && tookTheirs) return report.pushed > 0 ? 'Uploaded, and the repository\'s version taken where you chose it.' : 'The repository\'s version was taken.';
        if (left === 0) return 'Saved and uploaded to the repository.';
        return report.notes[0] || left + (left === 1 ? ' change is' : ' changes are') + ' still waiting to be uploaded.';
      }),
    (error: Error) =>
      library.reload().then(() => 'Saved on this device. Not uploaded: ' + (error.message || 'no connection') + '.'),
  ).then(
    (line) => {
      endSync();
      return line;
    },
    (error) => {
      endSync();
      throw error;
    },
  );
}
