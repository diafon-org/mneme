// Copies what the Diafon reading mode needs from the alphabet repo (../diafon)
// into src/diafon/vendor/. Run by hand after the alphabet changes:
//   node scripts/vendor-diafon.mjs
// The alphabet repo is only read. What is copied, and from which commit, is
// recorded in src/diafon/vendor/VERSION.json.
//
// Kept small for the old iPad:
// - the spec without its test vectors and with the Hungarian and the two English stages only;
// - the English reading dictionary cut to its common words and contractions (about 43 000);
// - the British dictionary (the second accent of English) whole, it is small: its words only,
//   fetched when a British song is first shown; what it lacks is read from the American one;
// - no Hungarian dictionary and no loan dictionary: Hungarian is read by its letters.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const source = resolve(process.argv[2] || '../diafon');
const out = 'src/diafon/vendor';
mkdirSync(out, { recursive: true });
const sha = (text) => createHash('sha256').update(text).digest('hex');

const coreText = readFileSync(join(source, 'docs/assets/diafon-core.js'), 'utf8');
const spec = JSON.parse(readFileSync(join(source, 'docs/alphabet-spec.json'), 'utf8'));
const en = JSON.parse(readFileSync(join(source, 'data/lexicon/en.json'), 'utf8'));
const gb = JSON.parse(readFileSync(join(source, 'data/lexicon/en-gb.json'), 'utf8'));

// The core is a classic script; this wrapper makes it an ES module, unchanged inside.
writeFileSync(
  join(out, 'core.js'),
  '/* Vendored from diafon-org/diafon, docs/assets/diafon-core.js (MIT). Do not edit; see scripts/vendor-diafon.mjs. */\n' +
    '/* Wrapped in a function: nothing of it runs until the Diafon mode is first used, so a browser that\n' +
    '   cannot run it still starts the app. */\n' +
    'export default function loadCore() {\nvar module = { exports: {} };\n' + coreText + '\nreturn module.exports;\n}\n',
);

const smallSpec = {
  name: spec.name,
  version: spec.version,
  script: spec.script,
  points: spec.points,
  compositions: spec.compositions,
  stages: { hu: spec.stages.hu, en: spec.stages.en, 'en-gb': spec.stages['en-gb'] },
  lexicons: { en: spec.lexicons.en, 'en-gb': spec.lexicons['en-gb'] },
};
writeFileSync(join(out, 'spec.json'), JSON.stringify(smallSpec));

const read = {};
for (const word of en.common) if (Object.prototype.hasOwnProperty.call(en.read, word)) read[word] = en.read[word];
// The common list has few contractions, and songs are full of them: keep every
// n't, 'll, 're, 've, 'd, 'm, in' and leading-apostrophe form, and 's on a common word.
const common = new Set(en.common);
for (const word of Object.keys(en.read)) {
  if (word.indexOf("'") < 0 || read[word] !== undefined) continue;
  const possessive = /^(.+)'s$/.exec(word);
  if (/(n't|'ll|'re|'ve|'d|'m|in')$/.test(word) || word.charAt(0) === "'" || (possessive && common.has(possessive[1]))) read[word] = en.read[word];
}
const smallEn = { code: en.code, name: en.name, kind: en.kind, match: en.match, read, write: {}, before_vowel: en.before_vowel };
// The build copies it to dist/diafon-en.json; it is fetched on first use (see src/diafon/load.ts).
writeFileSync(join(out, 'en.json'), JSON.stringify(smallEn));

const smallGb = { code: gb.code, name: gb.name, kind: gb.kind, match: gb.match, read: gb.read, write: {}, before_vowel: gb.before_vowel };
// The build copies it to dist/diafon-en-gb.json; fetched when a British song is first shown.
writeFileSync(join(out, 'en-gb.json'), JSON.stringify(smallGb));

// Check the cut against the alphabet's own vectors, and keep the ones it reproduces as test fixtures.
const require = createRequire(import.meta.url);
const core = require(join(source, 'docs/assets/diafon-core.js')).create(smallSpec);
core.addLexicon('en', smallEn);
core.addLexicon('en-gb', smallGb);
const kept = [];
let differ = 0;
for (const [text, from, to, want] of spec.vectors.convert) {
  if ((from !== 'stage:hu' && from !== 'stage:en' && from !== 'stage:en-gb') || to !== 'script') continue;
  let got;
  try {
    got = core.convert(text, from, to);
  } catch (error) {
    got = null;
  }
  if (got === want) kept.push([text, from, want]);
  else differ++;
}
writeFileSync('tests/fixtures/diafon-vectors.json', JSON.stringify(kept, null, 1));

let commit = 'unknown';
try {
  commit = execSync('git rev-parse --short=7 HEAD', { cwd: source, encoding: 'utf8' }).trim();
} catch (error) {
  // not a git checkout
}
writeFileSync(
  join(out, 'VERSION.json'),
  JSON.stringify(
    {
      repository: 'diafon-org/diafon',
      commit,
      alphabet: spec.version,
      sha256: {
        'docs/assets/diafon-core.js': sha(coreText),
        'docs/alphabet-spec.json': sha(readFileSync(join(source, 'docs/alphabet-spec.json'))),
        'data/lexicon/en.json': sha(readFileSync(join(source, 'data/lexicon/en.json'))),
        'data/lexicon/en-gb.json': sha(readFileSync(join(source, 'data/lexicon/en-gb.json'))),
      },
      englishWords: Object.keys(read).length,
      britishWords: Object.keys(gb.read).length,
    },
    null,
    2,
  ) + '\n',
);
console.log('vendored at ' + commit + ': ' + Object.keys(read).length + ' English words, ' + kept.length + ' vectors reproduced, ' + differ + ' differ (they need the full dictionaries)');
