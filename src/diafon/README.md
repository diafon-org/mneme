# Diafon reading mode

`convert.ts` turns lyric lines into Diafon script with the alphabet's own
reference code; `load.ts` builds the converter on first use.

`vendor/` is copied from `diafon-org/diafon` by `node scripts/vendor-diafon.mjs`
(the alphabet repo checked out at `../diafon`). Do not edit it by hand.
`vendor/VERSION.json` records the commit and the hashes of the sources.

| File | From | Licence |
|---|---|---|
| `core.js` | `docs/assets/diafon-core.js`, wrapped as a module | MIT |
| `spec.json` | `docs/alphabet-spec.json`: script, points, Hungarian and English stages; no test vectors | CC BY 4.0 |
| `en.json` | `data/lexicon/en.json`: readings of the common words and contractions only | CC BY-SA 4.0 (CMU Pronouncing Dictionary, BSD 2-Clause; ranked with FrequencyWords, CC BY-SA 4.0) |

Limits of the cut, chosen for the old iPad:

- Hungarian is read by its letters only. The Hungarian dictionary and the loan
  dictionary (3 MB together, and a pattern Safari 12 cannot run) are left out,
  so a foreign word spelled with Hungarian letters is read as Hungarian.
- English words outside the 44 000 kept stay in their usual spelling, marked.
- British English (`lang: en-gb`) has its own dictionary, `vendor/en-gb.json`; a word it lacks is read by the American one.
