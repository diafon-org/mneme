import { defineConfig } from 'vite';

// The QR reader and writer as one plain script, loaded on demand. See src/qr/load.ts.
export default defineConfig({
  build: {
    target: ['es2017', 'safari12'],
    emptyOutDir: false,
    copyPublicDir: false,
    lib: { entry: 'src/qr/entry.ts', formats: ['iife'], name: 'MnemeQrBundle', fileName: () => 'qr.js' },
  },
});
