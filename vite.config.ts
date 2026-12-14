import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 4174,
    host: '127.0.0.1',
  },
  preview: {
    port: 4174,
    host: '127.0.0.1',
  },
  build: {
    // Lower the syntax target so older phones and in-app WebViews (WeChat/QQ/UC on
    // Android 7+, iOS 13+) can parse the bundle. CSS is lowered to the same targets.
    target: ['es2019', 'chrome70', 'safari13', 'firefox78', 'edge79'],
    cssTarget: ['chrome70', 'safari13', 'firefox78', 'edge79'],
    outDir: 'dist',
    sourcemap: false,
  },
});
