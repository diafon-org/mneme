import { Converter, makeConverter } from './convert';
import loadCore from './vendor/core.js';
import { DiafonCore } from './vendor/core';
import spec from './vendor/spec.json';

/** src/diafon/vendor/en.json, copied next to the page by the build. */
const DICTIONARY = 'diafon-en.json';

let pending: Promise<Converter> | null = null;
let core: DiafonCore | null = null;

/** Safari 12 has no String.prototype.matchAll, which the alphabet's core uses. */
function polyfillMatchAll(): void {
  const proto = String.prototype as unknown as { matchAll?: (pattern: RegExp) => RegExpExecArray[] };
  if (proto.matchAll) return;
  proto.matchAll = function (this: string, pattern: RegExp): RegExpExecArray[] {
    const flags = pattern.flags.indexOf('g') < 0 ? pattern.flags + 'g' : pattern.flags;
    const copy = new RegExp(pattern.source, flags);
    const found: RegExpExecArray[] = [];
    let match = copy.exec(this);
    while (match) {
      found.push(match);
      if (match[0] === '') copy.lastIndex++;
      match = copy.exec(this);
    }
    return found;
  };
}

/**
 * The converter, made on first use. The alphabet's core and spec are part of
 * the app; the English dictionary (about 1 MB) is a separate file fetched
 * here and kept by the service worker. A plain file and fetch, not import()
 * or an asset import: both make the build emit import.meta, which the
 * Safari 12 syntax check refuses. A failed load can
 * be tried again.
 */
export function loadDiafon(): Promise<Converter> {
  if (!pending) {
    polyfillMatchAll();
    pending = fetch(DICTIONARY)
      .then((response) => {
        if (!response.ok) throw new Error('dictionary: ' + response.status);
        return response.json();
      })
      .then((dictionary) => {
        core = loadCore().create(spec);
        core.addLexicon('en', dictionary);
        return makeConverter(core);
      });
    pending.catch(() => {
      pending = null;
    });
  }
  return pending;
}

/** src/diafon/vendor/en-gb.json, copied next to the page by the build. */
const BRITISH = 'diafon-en-gb.json';
let british: Promise<void> | null = null;

/** True once British songs can be read. */
export function hasBritish(): boolean {
  return core !== null && core.hasLexicon('en-gb');
}

/**
 * The British dictionary (about 300 KB), fetched when a British song is first shown
 * in Diafon script. Needs the converter loaded. A failed load can be tried again.
 */
export function loadBritish(): Promise<void> {
  if (!british) {
    british = loadDiafon()
      .then(() => fetch(BRITISH))
      .then((response) => {
        if (!response.ok) throw new Error('dictionary: ' + response.status);
        return response.json();
      })
      .then((dictionary) => {
        if (core) core.addLexicon('en-gb', dictionary);
      });
    british.catch(() => {
      british = null;
    });
  }
  return british;
}
