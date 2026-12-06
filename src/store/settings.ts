/** Text sizes in px. PLAN.md: 6 steps, roughly 28 to 64. */
export const SIZES = [28, 34, 42, 50, 56, 64];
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
}

export interface SavedPosition {
  songId: string;
  time: number;
}

export const DEFAULT_PREFS: Prefs = { size: 2, speed: 100 };

const STATE_KEY = 'mneme.state.v1';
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
  const state: AppState = { songId: null, defaults: { size: DEFAULT_PREFS.size, speed: DEFAULT_PREFS.speed }, songs: {}, tonight: null };
  if (!isObject(raw)) return state;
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

export function loadState(): AppState {
  return sanitizeState(read(STATE_KEY));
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
