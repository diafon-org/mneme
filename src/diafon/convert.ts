import { Lang } from '../song/types';
import { DiafonCore } from './vendor/core';

/** A piece of a lyric line. `plain` pieces could not be read and stay in their usual spelling. */
export interface Part {
  text: string;
  plain: boolean;
}

export interface Converter {
  /** One lyric line in Diafon script. Never throws: on any failure the line comes back plain. */
  line(text: string, lang: Lang): Part[];
}

// The alphabet's own idea of a word: letters and combining marks, apostrophes inside, digits after.
// Built from a string: the build must not rewrite the Unicode classes.
const LETTER = '(?:[\\p{L}\\p{Nl}\\p{No}]|[\\u0300-\\u036f])';
const WORD = LETTER + "+(?:'" + LETTER + '+)*\\p{Nd}*';

/**
 * Hungarian is read by its letters, English by the dictionary of its accent
 * (American or British). A word neither can read (a foreign word in a Hungarian
 * song, and a word missing from the British dictionary, is first tried as
 * American English) is left as it is and marked. Pure apart from the core it is given.
 */
export function makeConverter(core: DiafonCore): Converter {
  const word = new RegExp(WORD, 'gu');
  const english = (): boolean => core.hasLexicon('en');

  /** '' when the word reads in its own language, its script form when read as English, null when unreadable. */
  function readWord(text: string, lang: Lang): string | null {
    const first = core.readWord(text, lang);
    if (first.how !== 'fallback') return '';
    // A foreign word in a Hungarian song, or a word the smaller British dictionary lacks: the American reading.
    if (lang !== 'en' && english()) {
      const second = core.readWord(text, 'en');
      if (second.how === 'lexicon') return core.write(second.tokens);
    }
    return null;
  }

  function convertLine(source: string, lang: Lang): Part[] {
    // Typographic apostrophes are the same letter to the dictionary.
    const text = source.replace(/[’‘ʼ]/g, "'");
    const parts: Part[] = [];
    let run = '';
    const flush = (): void => {
      if (run !== '') parts.push({ text: core.convert(run, 'stage:' + lang, 'script'), plain: false });
      run = '';
    };
    let at = 0;
    word.lastIndex = 0;
    let match = word.exec(text);
    while (match) {
      run += text.slice(at, match.index);
      const result = readWord(match[0], lang);
      if (result === '') {
        // Readable in its own language: stays in the run, so words can affect their neighbours.
        run += match[0];
      } else if (result === null) {
        flush();
        parts.push({ text: match[0], plain: true });
      } else {
        flush();
        parts.push({ text: result, plain: false });
      }
      at = match.index + match[0].length;
      match = word.exec(text);
    }
    run += text.slice(at);
    flush();
    return parts;
  }

  return {
    line(text, lang) {
      try {
        if (lang === 'en' && !english()) return [{ text, plain: true }];
        if (lang === 'en-gb' && !core.hasLexicon('en-gb')) return [{ text, plain: true }];
        return convertLine(text, lang);
      } catch (error) {
        return [{ text, plain: true }];
      }
    },
  };
}
