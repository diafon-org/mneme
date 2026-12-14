import { t } from './i18n';
/**
 * Finding and forcing a new version. The service worker normally switches versions
 * on its own; this is the way out when it does not (seen on iOS 12).
 */

/** Release times are ISO strings in UTC, so text order is time order. Pure. */
export function isNewer(latest: string | null, current: string): boolean {
  return typeof latest === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(latest) && latest > current;
}

/** The release time of the version on the server. Null with no network or no answer. */
export function latestRelease(): Promise<string | null> {
  // The address changes every time, so neither the browser nor the service worker answers from a cache.
  return fetch('version.json?t=' + Date.now(), { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => (data && typeof data.time === 'string' ? (data.time as string) : null))
    .catch(() => null);
}

/**
 * Drops the service worker and the stored app files, then loads the app from the
 * network. Songs, tonight's list and settings live elsewhere and stay. Only call
 * this when the network was just seen working: until the load is done the app
 * cannot start offline.
 */
const RETURN_KEY = 'mneme.reloaded';

/**
 * The release that asked for a reload from Settings, if this start follows one.
 * Read once: the next start is an ordinary one again.
 */
export function takeReloadNote(): string | null {
  try {
    const previous = window.localStorage.getItem(RETURN_KEY);
    if (previous !== null) window.localStorage.removeItem(RETURN_KEY);
    return previous;
  } catch (error) {
    return null;
  }
}

/** What to tell the user after that reload. `stamp` formats a release time. Pure. */
export function reloadMessage(previous: string, current: string, stamp: (iso: string) => string): string {
  return isNewer(current, previous)
    ? t('Updated. This is now the release of {0} (it was {1}).', stamp(current), stamp(previous))
    : t('Reloaded. Nothing newer was out: still the release of {0}.', stamp(current));
}

/** `returnFrom`: the running release, when the user asked from Settings and should land there again. */
export function forceReload(returnFrom?: string): Promise<void> {
  if (returnFrom) {
    try {
      window.localStorage.setItem(RETURN_KEY, returnFrom);
    } catch (error) {
      // No storage: the reload still happens, only the note afterwards is lost.
    }
  }
  const quiet = (): void => undefined;
  const worker = navigator.serviceWorker;
  const unregister =
    worker && worker.getRegistrations
      ? worker.getRegistrations().then((all) => Promise.all(all.map((registration) => registration.unregister())))
      : Promise.resolve([]);
  const wipe = window.caches
    ? window.caches
        .keys()
        .then((keys) => Promise.all(keys.filter((key) => key.indexOf('mneme-') === 0).map((key) => window.caches.delete(key))))
    : Promise.resolve([]);
  return Promise.all([unregister.catch(quiet), wipe.catch(quiet)]).then(() => {
    // A new address, so the page itself does not come from the browser's cache either.
    window.location.replace(window.location.pathname + '?u=' + Date.now());
  });
}
