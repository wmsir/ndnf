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

export class AssetRegistry {
  private manifest: Record<string, AssetMeta> = {};
  private assets = new Map<string, LoadedAsset>();
  private failedKeys: string[] = [];
  private loadedCount = 0;

  async loadAll(manifestPath = 'assets/manifest.json'): Promise<void> {
    const res = await fetch(resolvePublicUrl(manifestPath));
    if (!res.ok) {
      throw new Error(`Failed to fetch asset manifest: ${res.status}`);
    }
    this.manifest = (await res.json()) as Record<string, AssetMeta>;
    const entries = Object.entries(this.manifest);

    await Promise.all(
      entries.map(
        ([key, meta]) =>
          new Promise<void>((resolve) => {
            const url = resolvePublicUrl(meta.path);
            const img = new Image();
            img.decoding = 'async';
            const entry: LoadedAsset = {
              key,
              meta,
              img,
              ready: false,
              url,
            };
            this.assets.set(key, entry);

            img.onload = () => {
              entry.ready = true;
              this.loadedCount++;
              resolve();
            };
            img.onerror = () => {
              this.failedKeys.push(key);
              resolve();
            };
            img.src = url;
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
    return meta ? resolvePublicUrl(meta.path) : '';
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
