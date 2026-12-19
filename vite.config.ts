import fs from 'node:fs';
import { defineConfig } from 'vite';

const pkg = JSON.parse(
  fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version?: string };

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version ?? '1.4.0'),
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
        // Acyclic, cache-friendly chunk DAG (max JS chunk ~155 kB, zero circular warnings):
        // index -> game-ui-hub -> game-ui-combat -> game-render -> game-engine -> game-systems -> game-data
        // plus lazy `vendor-capacitor` (only downloaded on native Android/iOS).
        manualChunks(id) {
          const p = id.replace(/\\/g, '/');
          if (p.includes('/node_modules/@capacitor/')) return 'vendor-capacitor';
          if (p.includes('/src/data/')) return 'game-data';
          if (p.includes('/src/engine/')) return 'game-engine';
          if (p.includes('/src/render/')) return 'game-render';
          if (
            p.includes('/src/ui/hub-ui.') ||
            p.includes('/src/ui/abyss-ui.') ||
            p.includes('/src/ui/store-ui.') ||
            p.includes('/src/ui/battlepass-ui.') ||
            p.includes('/src/ui/settings-ui.') ||
            p.includes('/src/ui/demo-ui.')
          ) {
            return 'game-ui-hub';
          }
          if (p.includes('/src/ui/')) return 'game-ui-combat';
          if (
            p.includes('/src/systems/') ||
            p.includes('/src/platform/') ||
            p.includes('/src/services/') ||
            p.includes('/src/monetization/')
          ) {
            return 'game-systems';
          }
          return undefined;
        },
      },
    },
  },
});
