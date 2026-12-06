export interface DiafonCore {
  version: string;
  addLexicon(code: string, lexicon: unknown): void;
  hasLexicon(code: string): boolean;
  convert(text: string, source: string, target: string): string;
  readWord(word: string, code: string): { tokens: unknown[]; how: string };
  write(tokens: unknown[]): string;
}
/** Evaluates the core. May throw on a browser that cannot run it. */
export default function loadCore(): { create(spec: unknown): DiafonCore };
