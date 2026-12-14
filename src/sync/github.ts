import { RemoteFile } from './plan';
import { t } from '../i18n';

/** The few repository operations sync needs. An interface, so tests can run without a network. */
export interface SongRemote {
  list(): Promise<RemoteFile[]>;
  read(file: RemoteFile): Promise<string>;
  /** Creates or updates. `base` is the hash being replaced, null for a new file. Returns the new hash. */
  write(id: string, text: string, base: string | null, message: string): Promise<string>;
  remove(id: string, base: string, message: string): Promise<void>;
}

export class SyncError extends Error {
  /** `conflict`: the file changed in the repository between listing and writing. */
  constructor(message: string, readonly kind: 'auth' | 'missing' | 'conflict' | 'network' | 'other') {
    super(message);
  }
}

const API = 'https://api.github.com';
const FOLDER = 'songs/';
const BRANCH = 'main';

/** UTF-8 text to base64, as the contents API wants it. */
export function toBase64(text: string): string {
  return window.btoa(unescape(encodeURIComponent(text)));
}

function fail(status: number): SyncError {
  if (status === 401) return new SyncError(t('GitHub rejected the token. It may have expired.'), 'auth');
  if (status === 403) return new SyncError(t('The token is not allowed to do this. It needs Contents: read and write.'), 'auth');
  if (status === 404) return new SyncError(t('Repository not found, or the token has no access to it.'), 'missing');
  if (status === 409 || status === 422) return new SyncError(t('The song changed in the repository meanwhile.'), 'conflict');
  return new SyncError(t('GitHub answered with an error ({0}).', status), 'other');
}

/** Songs in `songs/*.txt` of a GitHub repository, through the REST API. */
export function githubRemote(repo: string, token: string): SongRemote {
  const call = (path: string, init: RequestInit, accept: string): Promise<Response> =>
    fetch(API + '/repos/' + repo + path, {
      method: init.method || 'GET',
      body: init.body,
      cache: 'no-store',
      headers: { Accept: accept, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    }).then(
      (response) => {
        if (!response.ok) throw fail(response.status);
        return response;
      },
      (error) => {
        if (error instanceof SyncError) throw error;
        throw new SyncError(t('No connection to GitHub.'), 'network');
      },
    );
  const json = 'application/vnd.github+json';
  const file = (id: string): string => '/contents/' + FOLDER + encodeURIComponent(id) + '.txt';

  return {
    list: () =>
      call('/git/trees/' + BRANCH + '?recursive=1', {}, json)
        .then((response) => response.json())
        .then((body: { tree: { path: string; type: string; sha: string }[] }) => {
          const files: RemoteFile[] = [];
          body.tree.forEach((entry) => {
            const path = entry.path;
            if (entry.type !== 'blob' || path.indexOf(FOLDER) !== 0 || !/\.txt$/.test(path)) return;
            const id = path.slice(FOLDER.length, -4);
            if (id !== '' && id.indexOf('/') < 0) files.push({ id, sha: entry.sha });
          });
          return files;
        }),
    read: (target) => call('/git/blobs/' + target.sha, {}, 'application/vnd.github.raw+json').then((response) => response.text()),
    write: (id, text, base, message) => {
      const body: { [key: string]: string } = { message, content: toBase64(text), branch: BRANCH };
      if (base !== null) body.sha = base;
      return call(file(id), { method: 'PUT', body: JSON.stringify(body) }, json)
        .then((response) => response.json())
        .then((result: { content: { sha: string } }) => result.content.sha);
    },
    remove: (id, base, message) =>
      call(file(id), { method: 'DELETE', body: JSON.stringify({ message, sha: base, branch: BRANCH }) }, json).then(() => undefined),
  };
}
