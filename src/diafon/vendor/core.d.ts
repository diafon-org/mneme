export interface DiafonCore {
  version: string;
  addLexicon(code: string, lexicon: unknown): void;
  hasLexicon(code: string): boolean;
  convert(text: string, source: string, target: string): string;
  readWord(word: string, code: string): { tokens: unknown[]; how: string };
  write(tokens: unknown[]): string;
}
declare const api: { create(spec: unknown): DiafonCore };
export default api;
