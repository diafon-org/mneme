import { defineConfig } from 'vitest/config';
import pkg from './package.json';

import { execSync } from 'node:child_process';

// The release shown in Settings: when it was built and from which commit.
function commit(): string {
  const fromCi = process.env.GITHUB_SHA;
  if (fromCi) return fromCi.slice(0, 7);
  try {
    const dirty = execSync('git status --porcelain', { encoding: 'utf8' }).trim() !== '';
    return execSync('git rev-parse --short=7 HEAD', { encoding: 'utf8' }).trim() + (dirty ? '+' : '');
  } catch (error) {
    return 'unknown';
  }
}

const builtAt = new Date().toISOString();
const builtFrom = commit();

// Safari 12 (iOS 12.5) is the only real target. See PLAN.md, "Target device".
export default defineConfig({
  // Relative, so the same build runs at mneme.diafon.io and under /mneme/ on github.io.
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(builtAt),
    __BUILD_COMMIT__: JSON.stringify(builtFrom),
  },
  plugins: [
    {
      // What the running app compares itself with to learn that a newer release is out.
      name: 'mneme-version',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ time: builtAt, commit: builtFrom }) });
      },
    },
  ],
  build: {
    target: ['es2017', 'safari12'],
    cssTarget: 'safari12',
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
