// Writes dist/sw.js from src/sw-template.js with the list of built files and a hash of
// their contents. A changed hash is what makes installed apps pick up a new version.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = 'dist';
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else files.push(path);
  }
})(root);

const hash = createHash('sha256');
const list = ['./'];
for (const file of files) {
  const name = relative(root, file).split(sep).join('/');
  // version.json is always asked from the network: it is how a running app sees a new release.
  if (name === 'sw.js' || name === 'CNAME' || name === 'version.json' || name === 'index.html') {
    if (name === 'index.html') hash.update(readFileSync(file));
    continue;
  }
  hash.update(name);
  hash.update(readFileSync(file));
  list.push(name);
}
const version = hash.digest('hex').slice(0, 12);
const source = readFileSync('src/sw-template.js', 'utf8')
  .replace('__VERSION__', version)
  .replace('__FILES__', JSON.stringify(list));
writeFileSync(join(root, 'sw.js'), source);
console.log('sw.js: version ' + version + ', ' + list.length + ' files');
