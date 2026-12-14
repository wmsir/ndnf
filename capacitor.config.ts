import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Mobile app (Android / iOS) wrapper. The game bundle from `npm run build` (dist/) is copied
 * into the native projects by `npx cap sync`, so the app works fully offline.
 *
 * appId is the package name / bundle id stores use to identify the app. It cannot change after
 * the first store release, so change it here (and in android/ + ios/) before publishing if needed.
 */
const config: CapacitorConfig = {
  appId: 'cn.fwpt.abyss',
  appName: '深渊契约',
  webDir: 'dist',
  backgroundColor: '#09080e',
  loggingBehavior: 'production',
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: 'never',
    scrollEnabled: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    // Immersive fullscreen: hide status bar and navigation bar; the game keeps clear of
    // notches itself with env(safe-area-inset-*).
    SystemBars: {
      hidden: true,
      style: 'DARK',
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
