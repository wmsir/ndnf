import type { AssetMeta } from '../types.ts';

export interface LoadedAsset {
  key: string;
  meta: AssetMeta;
  img: HTMLImageElement;
  ready: boolean;
  url: string;
}

function resolvePublicUrl(relPath: string): string {
  const clean = relPath.replace(/^\.?\//, '');
  return `./${clean}`;
}

let webpSupport: Promise<boolean> | null = null;

/** Detects lossy+alpha WebP decoding once (iOS < 14 and some old WebViews lack it). */
export function supportsWebp(): Promise<boolean> {
  if (webpSupport) return webpSupport;
  webpSupport = new Promise<boolean>((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(false);
      return;
    }
    const probe = new Image();
    const timer = setTimeout(() => resolve(false), 1500);
    probe.onload = () => {
      clearTimeout(timer);
      resolve(probe.width > 0 && probe.height > 0);
    };
    probe.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    probe.src =
      'data:image/webp;base64,UklGRkoAAABXRUJQVlA4WAoAAAAQAAAAAAAAAAAAQUxQSAwAAAARBxAR/Q9ERP8DAABWUDggGAAAABQBAJ0BKgEAAQAAAP4AAA3AAP7mtQAAAA==';
  });
  return webpSupport;
}

export class AssetRegistry {
  private manifest: Record<string, AssetMeta> = {};
  private assets = new Map<string, LoadedAsset>();
  private failedKeys: string[] = [];
  private loadedCount = 0;

  /**
   * Loads every image in the manifest. WebP variants are preferred (≈10× smaller than the
   * PNG originals); if the browser cannot decode WebP, the PNG is requested instead.
   * `onProgress` receives (settled, total) so the boot screen can show a progress bar.
   */
  async loadAll(
    manifestPath = 'assets/manifest.json',
    onProgress?: (settled: number, total: number) => void,
  ): Promise<void> {
    const res = await fetch(resolvePublicUrl(manifestPath));
    if (!res.ok) {
      throw new Error(`Failed to fetch asset manifest: ${res.status}`);
    }
    this.manifest = (await res.json()) as Record<string, AssetMeta>;
    const entries = Object.entries(this.manifest);
    const total = entries.length;
    let settled = 0;
    const useWebp = await supportsWebp();
    onProgress?.(0, total);

    await Promise.all(
      entries.map(
        ([key, meta]) =>
          new Promise<void>((resolve) => {
            const pngUrl = resolvePublicUrl(meta.path);
            const firstUrl = useWebp && meta.webp ? resolvePublicUrl(meta.webp) : pngUrl;
            const img = new Image();
            img.decoding = 'async';
            const entry: LoadedAsset = {
              key,
              meta,
              img,
              ready: false,
              url: firstUrl,
            };
            this.assets.set(key, entry);

            const finish = (): void => {
              settled += 1;
              onProgress?.(settled, total);
              resolve();
            };
            img.onload = () => {
              entry.ready = true;
              this.loadedCount++;
              finish();
            };
            img.onerror = () => {
              if (entry.url !== pngUrl) {
                // WebP failed (old WebView / corrupted cache): retry with the PNG original
                entry.url = pngUrl;
                img.src = pngUrl;
                return;
              }
              this.failedKeys.push(key);
              finish();
            };
            img.src = firstUrl;
          })
      )
    );
  }

  has(key: string): boolean {
    const item = this.assets.get(key);
    return Boolean(item && item.ready);
  }

  get(key: string): LoadedAsset | undefined {
    const direct = this.assets.get(key);
    if (direct && direct.ready) return direct;

    // Graceful fallback chain for optional animation frames / sprites
    if (key.endsWith('-walk1') || key.endsWith('-walk2') || key.endsWith('-walk')) {
      const idleKey = key.replace(/-walk\d?$/, '-idle');
      const idle = this.assets.get(idleKey);
      if (idle && idle.ready) return idle;
    }
    if (key.endsWith('-attack') || key.endsWith('-skill')) {
      const idleKey = key.replace(/-(attack|skill)$/, '-idle');
      const idle = this.assets.get(idleKey);
      if (idle && idle.ready) return idle;
    }
    if (key === 'hero-elementalist-walk2') {
      const walk1 = this.assets.get('hero-elementalist-walk1');
      if (walk1 && walk1.ready) return walk1;
    }
    if (key === 'enemy-treasure-goblin') {
      const gob = this.assets.get('enemy-goblin-idle');
      if (gob && gob.ready) return gob;
    }
    return undefined;
  }

  getUrl(key: string): string {
    const item = this.assets.get(key);
    if (item) return item.url;
    const meta = this.manifest[key];
    return meta ? resolvePublicUrl(meta.webp || meta.path) : '';
  }

  getManifest(): Record<string, AssetMeta> {
    return this.manifest;
  }

  getStats(): { total: number; loaded: number; failed: string[] } {
    return {
      total: this.assets.size,
      loaded: this.loadedCount,
      failed: [...this.failedKeys],
    };
  }
}

export const assets = new AssetRegistry();
