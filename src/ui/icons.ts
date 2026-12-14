const PATHS = {
  // A note, not three lines: those are the app's own mark. Outline from Feather Icons (MIT).
  songs: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  prev: '<path d="M6 15l6-6 6 6"/>',
  next: '<path d="M6 9l6 6 6-6"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z" fill="currentColor" stroke="none"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  grip: '<path d="M5 9h14M5 15h14"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.4 9.2a2.7 2.7 0 1 1 3.9 2.4c-.8.4-1.3 1-1.3 1.9v.3M12 17.2v.1"/>',
  // The floppy disk that still means Save. Outline from Feather Icons (MIT).
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  // Outline from Feather Icons (MIT).
  trash: '<path d="M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  // Cog outline from Feather Icons (MIT).
  gear:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  // Phone only: opens the menu that holds what the rail has no room for there.
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sync: '<path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>',
};

export type IconName = keyof typeof PATHS;

/** Inline SVG markup; `size` is in px at 1024x768 and scales with the screen. The paths are constants from this file, never user text. */
export function icon(name: IconName, size: number): string {
  return (
    '<svg style="width:' + size / 16 + 'rem;height:' + size / 16 + 'rem" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + PATHS[name] + '</svg>'
  );
}

/** The Diafon mark (two dots over a stroke), from the alphabet's logo, in the current colour. */
export function diafonMark(size: number): string {
  return (
    '<svg style="width:' + size / 16 + 'rem;height:' + size / 16 + 'rem" viewBox="0 0 1024 1024" fill="currentColor" aria-hidden="true">' +
    '<g transform="translate(0 45.3)"><circle cx="368.64" cy="215.04" r="92.16"/><circle cx="655.36" cy="215.04" r="92.16"/>' +
    '<path d="M600.8 476.2A51.2 51.2 0 0 1 689.5 527.4C624.1 647.3 498.4 757 371.3 806.9A61.44 61.44 0 0 1 329.3 691.4C458.7 647.9 529.6 592.7 600.8 476.2Z"/></g></svg>'
  );
}

/**
 * The app's own mark: the three bars of its icon (`assets/icon.svg`), amber in the middle.
 * Sized in whole px, not rem, and drawn on that grid, so the bars come out equal and sharp on every screen.
 */
export function appMark(): string {
  return (
    '<svg class="app-mark" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">' +
    '<rect x="0" y="2" width="16" height="4" rx="2" fill="#8B929C"/><rect x="0" y="10" width="24" height="4" rx="2" fill="#F5A524"/>' +
    '<rect x="0" y="18" width="20" height="4" rx="2" fill="#8B929C"/></svg>'
  );
}
