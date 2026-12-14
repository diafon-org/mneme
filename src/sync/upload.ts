import { Library } from '../library';
import { loadSync } from '../store/settings';
import { githubRemote } from './github';
import { beginSync, endSync } from './lock';
import { runSync, SyncOptions } from './run';
import { ask } from '../ui/dialog';
import { t } from '../i18n';

/**
 * One question, three answers that say what they do: a wrong tap must not cost
 * the singer her edits. A tap beside it decides nothing.
 */
export const askConflict: SyncOptions['resolveConflict'] = (title) =>
  ask({
    title: t('“{0}” was changed in two places', title),
    text: [t('It was edited on this device and in the repository too. Only one version can stay.')],
    choices: [
      { id: 'later', label: t('Decide later') },
      { id: 'repository', label: t('Take the repository’s'), kind: 'danger' },
      { id: 'device', label: t('Keep this device’s'), kind: 'primary' },
    ],
    dismiss: 'later',
  }).then((id) => (id === 'device' ? 'device' : id === 'repository' ? 'repository' : 'later'));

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
    return Promise.resolve(t('Saved on this device. No network: upload it later from the song list.'));
  }
  if (!beginSync()) return Promise.resolve(t('Saved on this device. A sync is running: upload it from the song list when that has ended.'));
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
        if (left === 0 && tookTheirs) return report.pushed > 0 ? t('Uploaded, and the repository’s version taken where you chose it.') : t('The repository’s version was taken.');
        if (left === 0) return t('Saved and uploaded to the repository.');
        return report.notes[0] || (left === 1 ? t('1 change is still waiting to be uploaded.') : t('{0} changes are still waiting to be uploaded.', left));
      }),
    (error: Error) =>
      library.reload().then(() => t('Saved on this device. Not uploaded: {0}.', error.message || t('no connection'))),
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
