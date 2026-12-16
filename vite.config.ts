import fs from 'node:fs';
import { defineConfig } from 'vite';

const pkg = JSON.parse(
  fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version?: string };

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version ?? '1.2.0'),
  },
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
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/src/data/')) return 'game-data';
          if (id.includes('/src/engine/') || id.includes('/src/render/')) return 'game-engine';
          if (id.includes('/src/ui/')) return 'game-ui';
          if (id.includes('/src/systems/') || id.includes('/src/platform/') || id.includes('/src/services/') || id.includes('/src/monetization/')) {
            return 'game-systems';
          }
          return undefined;
        },
      },
    },
  },
});
