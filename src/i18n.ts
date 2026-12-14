import { HU, HU_ISSUES } from './i18n-hu';

/**
 * The language of the interface. English is written in the code and is the
 * key of every other language's table; a sentence without a translation stays
 * English. The lyrics have a language of their own (`lang` in the song).
 */
export type UiLang = 'en' | 'hu';

export const UI_LANGS: UiLang[] = ['hu', 'en'];
export const UI_LANG_NAMES: { [lang: string]: string } = { hu: 'Magyar', en: 'English' };

let current: UiLang = 'en';

/** What was chosen in Settings, or else what the device speaks. Pure. */
export function pickUiLang(stored: unknown, device: string | undefined | null): UiLang {
  if (stored === 'en' || stored === 'hu') return stored;
  return /^hu/i.test(device || '') ? 'hu' : 'en';
}

export function setUiLang(lang: UiLang): void {
  current = lang;
}

export function uiLang(): UiLang {
  return current;
}

/** `text` in the interface language; `{0}`, `{1}` are filled from `values`. */
export function t(text: string, ...values: Array<string | number>): string {
  const found = current === 'hu' ? HU[text] : undefined;
  const out = found === undefined ? text : found;
  return values.length === 0 ? out : out.replace(/\{(\d)\}/g, (whole: string, index: string) => (values[+index] === undefined ? whole : String(values[+index])));
}

/**
 * A message of the song parser or the timing model. Those are pure and speak
 * English; here the sentence is recognised and said in the interface language.
 */
export function tIssue(message: string): string {
  if (current !== 'hu') return message;
  for (let i = 0; i < HU_ISSUES.length; i++) {
    const match = HU_ISSUES[i][0].exec(message);
    if (match) return HU_ISSUES[i][1].replace(/\$(\d)/g, (whole: string, index: string) => (match[+index] === undefined ? whole : match[+index]));
  }
  return message;
}
