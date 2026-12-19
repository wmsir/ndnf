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
  private fallbackCache = new Map<string, LoadedAsset | null>();
  private failedKeys: string[] = [];
  private loadedCount = 0;
  private loadedManifestPath: string | null = null;
  private activeLoadPromise: Promise<void> | null = null;

  /**
   * Loads every image in the manifest. WebP variants are preferred (≈10× smaller than the
   * PNG originals); if the browser cannot decode WebP, the PNG is requested instead.
   * Deduplicates repeat/concurrent calls and pre-warms GPU decoding asynchronously.
   */
  async loadAll(
    manifestPath = 'assets/manifest.json',
    onProgress?: (settled: number, total: number) => void,
  ): Promise<void> {
    if (this.loadedManifestPath === manifestPath && this.activeLoadPromise) {
      await this.activeLoadPromise;
      const total = this.assets.size;
      onProgress?.(total, total);
      return;
    }

    this.loadedManifestPath = manifestPath;
    this.fallbackCache.clear();
    const run = async (): Promise<void> => {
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
              const existing = this.assets.get(key);
              if (existing && existing.ready) {
                settled += 1;
                onProgress?.(settled, total);
                resolve();
                return;
              }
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
                // Kick off non-blocking GPU texture decode while still in title/hub
                if (typeof img.decode === 'function') {
                  void img.decode().catch(() => undefined);
                }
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
            }),
        ),
      );
      this.fallbackCache.clear();
    };

    this.activeLoadPromise = run().catch((err) => {
      this.loadedManifestPath = null;
      this.activeLoadPromise = null;
      throw err;
    });
    await this.activeLoadPromise;
  }

  has(key: string): boolean {
    const item = this.assets.get(key);
    return Boolean(item && item.ready);
  }

  get(key: string): LoadedAsset | undefined {
    const direct = this.assets.get(key);
    if (direct && direct.ready) return direct;

    const cached = this.fallbackCache.get(key);
    if (cached !== undefined) return cached ?? undefined;

    let resolved: LoadedAsset | undefined;
    // Graceful fallback chain for optional animation frames / sprites
    if (key.endsWith('-walk1') || key.endsWith('-walk2') || key.endsWith('-walk')) {
      const idleKey = key.replace(/-walk\d?$/, '-idle');
      const idle = this.assets.get(idleKey);
      if (idle && idle.ready) resolved = idle;
    }
    if (!resolved && (key.endsWith('-attack') || key.endsWith('-skill'))) {
      const idleKey = key.replace(/-(attack|skill)$/, '-idle');
      const idle = this.assets.get(idleKey);
      if (idle && idle.ready) resolved = idle;
    }
    if (!resolved && key === 'hero-elementalist-walk2') {
      const walk1 = this.assets.get('hero-elementalist-walk1');
      if (walk1 && walk1.ready) resolved = walk1;
    }
    if (!resolved && key === 'enemy-treasure-goblin') {
      const gob = this.assets.get('enemy-goblin-idle');
      if (gob && gob.ready) resolved = gob;
    }
    if (this.loadedCount > 0) {
      this.fallbackCache.set(key, resolved ?? null);
    }
    return resolved;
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
