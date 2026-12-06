const PATHS = {
  songs: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  prev: '<path d="M6 15l6-6 6 6"/>',
  next: '<path d="M6 9l6 6 6-6"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z" fill="currentColor" stroke="none"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  grip: '<path d="M5 9h14M5 15h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
};

export type IconName = keyof typeof PATHS;

/** Inline SVG markup. The paths are constants from this file, never user text. */
export function icon(name: IconName, size: number): string {
  return (
    '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + PATHS[name] + '</svg>'
  );
}
