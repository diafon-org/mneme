import { defineConfig } from 'vitest/config';

// Safari 12 (iOS 12.5) is the only real target. See PLAN.md, "Target device".
export default defineConfig({
  build: {
    target: ['es2017', 'safari12'],
    cssTarget: 'safari12',
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
