/**
 * The setup code: what one device shows as a QR picture and another reads from a photo,
 * so the access token never has to be typed or pass through a web address.
 */
export interface Setup {
  repo: string;
  token: string;
  expires: string;
}

const MARK = 'mneme-setup';
const TOKEN = /^(github_pat_|gh[a-z]_)[A-Za-z0-9_]+$/;

/** The text the QR picture carries. Pure. */
export function setupCode(setup: Setup): string {
  return [MARK, setup.repo.trim(), setup.token.trim(), setup.expires.trim()].join('|');
}

/** Reads a setup code, or a bare GitHub token. Null when the text is neither. Pure. */
export function readSetup(text: string): Setup | null {
  const trimmed = text.trim();
  if (TOKEN.test(trimmed)) return { repo: '', token: trimmed, expires: '' };
  const parts = trimmed.split('|');
  if (parts.length !== 4 || parts[0] !== MARK || !TOKEN.test(parts[2])) return null;
  return { repo: parts[1], token: parts[2], expires: parts[3] };
}

/** Width and height to draw a picture at so that its longer side is `longest` pixels. Never enlarges. Pure. */
export function fit(width: number, height: number, longest: number): { width: number; height: number } {
  const scale = Math.min(1, longest / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
