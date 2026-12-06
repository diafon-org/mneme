/**
 * One sync at a time. Settings, the upload after a save and the upload button in the
 * picker all write to the same database and the same repository; two runs at once
 * would upload the same change twice or ask the same question twice.
 */
let running = false;

export function isSyncing(): boolean {
  return running;
}

/** Takes the turn. False when a sync is already running: the caller must not start one. */
export function beginSync(): boolean {
  if (running) return false;
  running = true;
  return true;
}

export function endSync(): void {
  running = false;
}
