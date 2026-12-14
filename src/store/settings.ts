/**
 * Text sizes in px at 1024x768: 50, 60, 70, 85, 100, 120, 140, 160, 180 and 200 %
 * of the default (42).
 */
export const SIZES = [21, 25, 29, 36, 42, 50, 59, 67, 76, 84];
/** The same steps as the rail names them. */
export const SIZE_PERCENT = [50, 60, 70, 85, 100, 120, 140, 160, 180, 200];
export const SPEED_MIN = 0;
export const SPEED_MAX = 200;
export const SPEED_STEP = 5;

export interface Prefs {
  /** Index into SIZES. */
  size: number;
  /** Percent of nominal speed. */
  speed: number;
}

export interface AppState {
  songId: string | null;
  defaults: Prefs;
  /** Per-song overrides of the defaults. */
  songs: { [id: string]: Partial<Prefs> };
  /** Tonight's list as song ids, in order. Null until it is first set. */
  tonight: string[] | null;
  /** Lyrics shown in Diafon script. */
  diafon: boolean;
  /** Typeface of the lyric lines. */
  font: LyricsFont;
  /** Interface language chosen in Settings; null follows the device. */
  ui: 'en' | 'hu' | null;
}

export type LyricsFont = 'serif' | 'sans';

export interface SavedPosition {
  songId: string;
  time: number;
}

export const DEFAULT_PREFS: Prefs = { size: 4, speed: 100 };

const STATE_KEY = 'mneme.state.v2';
/** Sizes there index the old six steps (28 to 64 px). */
const OLD_STATE_KEY = 'mneme.state.v1';
const OLD_SIZE_SHIFT = 2;
const POSITION_KEY = 'mneme.position.v1';

function isObject(value: unknown): value is { [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function clampSize(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !isFinite(value)) return fallback;
  return Math.min(SIZES.length - 1, Math.max(0, Math.round(value)));
}

export function clampSpeed(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !isFinite(value)) return fallback;
  const stepped = Math.round(value / SPEED_STEP) * SPEED_STEP;
  return Math.min(SPEED_MAX, Math.max(SPEED_MIN, stepped));
}

/** Turns whatever was stored (older version, hand-edited, damaged) into a valid state. Pure. */
export function sanitizeState(raw: unknown): AppState {
  const state: AppState = { songId: null, defaults: { size: DEFAULT_PREFS.size, speed: DEFAULT_PREFS.speed }, songs: {}, tonight: null, diafon: false, font: 'serif', ui: null };
  if (!isObject(raw)) return state;
  state.diafon = raw.diafon === true;
  // Serif unless Sans was chosen.
  state.font = raw.font === 'sans' ? 'sans' : 'serif';
  state.ui = raw.ui === 'en' || raw.ui === 'hu' ? raw.ui : null;
  if (typeof raw.songId === 'string') state.songId = raw.songId;
  if (isObject(raw.defaults)) {
    state.defaults.size = clampSize(raw.defaults.size, DEFAULT_PREFS.size);
    state.defaults.speed = clampSpeed(raw.defaults.speed, DEFAULT_PREFS.speed);
  }
  if (isObject(raw.songs)) {
    for (const id of Object.keys(raw.songs)) {
      const entry = raw.songs[id];
      if (!isObject(entry)) continue;
      const prefs: Partial<Prefs> = {};
      if (entry.size !== undefined) prefs.size = clampSize(entry.size, state.defaults.size);
      if (entry.speed !== undefined) prefs.speed = clampSpeed(entry.speed, state.defaults.speed);
      state.songs[id] = prefs;
    }
  }
  if (Array.isArray(raw.tonight)) {
    state.tonight = raw.tonight.filter((id, i, all) => typeof id === 'string' && all.indexOf(id) === i);
  }
  return state;
}

export function sanitizePosition(raw: unknown): SavedPosition | null {
  if (!isObject(raw) || typeof raw.songId !== 'string') return null;
  if (typeof raw.time !== 'number' || !isFinite(raw.time) || raw.time < 0) return null;
  return { songId: raw.songId, time: raw.time };
}

/** Size and speed for a song: its own values where set, the defaults otherwise. Pure. */
export function prefsFor(state: AppState, songId: string): Prefs {
  const own = state.songs[songId] || {};
  return {
    size: own.size !== undefined ? own.size : state.defaults.size,
    speed: own.speed !== undefined ? own.speed : state.defaults.speed,
  };
}

function read(key: string): unknown {
  try {
    const text = window.localStorage.getItem(key);
    return text === null ? null : JSON.parse(text);
  } catch (error) {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    // Storage full or blocked (private browsing): the app still works, it just forgets.
  }
}

/**
 * A state stored before the size steps were widened: every old step exists
 * among the new ones two places up (28 px became 29, 56 became 59). Pure.
 */
export function migrateOldState(raw: unknown): unknown {
  if (!isObject(raw)) return raw;
  const shift = (prefs: unknown): unknown =>
    isObject(prefs) && typeof prefs.size === 'number' ? Object.assign({}, prefs, { size: prefs.size + OLD_SIZE_SHIFT }) : prefs;
  const songs: { [id: string]: unknown } = {};
  if (isObject(raw.songs)) for (const id of Object.keys(raw.songs)) songs[id] = shift(raw.songs[id]);
  return Object.assign({}, raw, { defaults: shift(raw.defaults), songs });
}

export function loadState(): AppState {
  const current = read(STATE_KEY);
  if (current !== null) return sanitizeState(current);
  const state = sanitizeState(migrateOldState(read(OLD_STATE_KEY)));
  write(STATE_KEY, state);
  return state;
}

export function saveState(state: AppState): void {
  write(STATE_KEY, state);
}

export function loadPosition(): SavedPosition | null {
  return sanitizePosition(read(POSITION_KEY));
}

/** Small and separate from the state: this one is written every second while playing. */
export function savePosition(position: SavedPosition): void {
  write(POSITION_KEY, position);
}

/** How to reach the song repository. Lives on the device only, never in the build. */
export interface SyncSettings {
  /** `owner/name` on GitHub. */
  repo: string;
  token: string;
  /** Token expiry as YYYY-MM-DD, typed in by hand: GitHub does not tell a browser. Empty if unknown. */
  expires: string;
  /** Time of the last successful sync, ms since 1970. 0 if never. */
  lastSync: number;
}

export const DEFAULT_REPO = 'diafon-org/mneme-songs';
const SYNC_KEY = 'mneme.sync.v1';

export function sanitizeSync(raw: unknown): SyncSettings {
  const sync: SyncSettings = { repo: DEFAULT_REPO, token: '', expires: '', lastSync: 0 };
  if (!isObject(raw)) return sync;
  if (typeof raw.repo === 'string' && /^[\w.-]+\/[\w.-]+$/.test(raw.repo)) sync.repo = raw.repo;
  if (typeof raw.token === 'string') sync.token = raw.token.trim();
  if (typeof raw.expires === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.expires)) sync.expires = raw.expires;
  if (typeof raw.lastSync === 'number' && isFinite(raw.lastSync) && raw.lastSync > 0) sync.lastSync = raw.lastSync;
  return sync;
}

/** Whole days until the token expires; negative once it has. Null if no date is set. Pure. */
export function daysLeft(expires: string, now: number): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expires);
  if (!match) return null;
  const end = Date.UTC(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
  return Math.floor((end - now) / 86400000);
}

export function loadSync(): SyncSettings {
  return sanitizeSync(read(SYNC_KEY));
}

export function saveSync(sync: SyncSettings): void {
  write(SYNC_KEY, sync);
}
