// Fails the build if any shipped script uses syntax newer than ES2017.
// Safari 12 on the target iPad cannot parse it, and the app would not start.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'acorn';

const root = 'dist';
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.m?js$/.test(name)) files.push(path);
  }
})(root);

let failed = false;
for (const file of files) {
  const code = readFileSync(file, 'utf8');
  let ok = false;
  let lastError;
  // Safari 12 has no lookbehind; a pattern may also be built from a string, so the text is searched.
  if (/\(\?<[=!]/.test(code)) {
    failed = true;
    console.error('FAIL ' + file + ': regular expression lookbehind');
    continue;
  }
  for (const sourceType of ['module', 'script']) {
    try {
      parse(code, { ecmaVersion: 2017, sourceType });
      ok = true;
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (ok) console.log('ok   ' + file);
  else {
    failed = true;
    console.error('FAIL ' + file + ': ' + lastError.message);
  }
}
if (files.length === 0) {
  console.error('No scripts found in ' + root);
  failed = true;
}
process.exit(failed ? 1 : 0);
