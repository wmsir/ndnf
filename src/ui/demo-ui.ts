/**
 * Steam Next Fest / Free-to-Paid Demo Completion & Conversion Modal.
 *
 * Shown after conquering the Act 1 Boss in Demo mode (`?demo=1` or `VITE_DEMO_BUILD=1`).
 * Combines a celebratory run recap, clear Full Version value proposition, a 100% Save
 * Carry-Over trust badge, and a high-contrast Wishlist / Full Version CTA wired to telemetry.
 */
import type { ClassId } from '../types.ts';
import { getLocale, t, type Locale } from '../platform/i18n.ts';
import { trackTelemetry } from '../platform/telemetry.ts';
import { enhanceModalA11y } from './a11y-modal.ts';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRunTime(sec: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function resolveDemoStoreUrl(overrideUrl?: string): string {
  const env = (import.meta as unknown as { env?: { VITE_STORE_URL?: string } }).env;
  const candidate = (overrideUrl ?? env?.VITE_STORE_URL ?? '').trim();
  if (!candidate) return '';
  try {
    const u = new URL(candidate);
    return u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1'
      ? u.toString()
      : '';
  } catch {
    return '';
  }
}

export interface DemoCompleteOptions {
  classId: ClassId;
  className?: string;
  durationSec: number;
  maxCombo: number;
  goldEarned: number;
  crystalsEarned: number;
  itemsCount?: number;
  kills?: number;
  highestRank?: string;
  locale?: Locale;
  /** Optional Steam / Store URL override (defaults to `VITE_STORE_URL`). */
  storeUrl?: string;
  /** Set false if caller already logged `demo_complete` telemetry prior to mounting. */
  recordCompletion?: boolean;
  /** Optional platform-safe external link opener (e.g. `platform.openExternal`). */
  openExternal?: (url: string) => void;
  /** Optional callback triggered alongside `demo_cta_click` telemetry when primary CTA is clicked. */
  onWishlistCta?: (resolvedStoreUrl: string) => void;
  /** Secondary button: replay Act 1 / return to Dawn Camp. */
  onReplayAct1: () => void;
}

export function mountDemoCompleteModal(
  container: HTMLElement,
  opts: DemoCompleteOptions,
): void {
  const loc = opts.locale ?? getLocale();
  const resolvedUrl = resolveDemoStoreUrl(opts.storeUrl);
  const itemsCount = opts.itemsCount ?? 0;
  const classLabel = opts.className || t(`class.${opts.classId}`, undefined, loc);

  if (opts.recordCompletion !== false) {
    trackTelemetry('demo_complete', {
      classId: opts.classId,
      act: 1,
      durationSec: Math.round(opts.durationSec),
      maxCombo: opts.maxCombo,
      kills: opts.kills,
      demoMode: true,
      locale: loc,
    });
  }

  const features: Array<{ icon: string; key: string }> = [
    { icon: '⚔️', key: 'demo.feat.classes' },
    { icon: '🗺️', key: 'demo.feat.acts' },
    { icon: '🚀', key: 'demo.feat.assault' },
    { icon: '⚡', key: 'demo.feat.boons' },
    { icon: '🎖️', key: 'demo.feat.pass' },
    { icon: '🏆', key: 'demo.feat.steam' },
  ];

  container.innerHTML = `
    <div class="modal-overlay" data-modal="demo-complete">
      <div
        class="gothic-panel demo-complete-panel"
        style="width:580px;max-width:calc(100vw - 24px);max-height:92vh;overflow-y:auto;padding:20px;display:flex;flex-direction:column;gap:12px;box-sizing:border-box;text-align:left"
      >
        <div style="text-align:center;display:flex;flex-direction:column;gap:4px">
          <div style="display:inline-flex;align-self:center;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:0.06em;background:rgba(255,204,92,0.16);border:1px solid #ffd35c;color:#ffe6ab">
            ${esc(t('demo.eyebrow', undefined, loc))}
          </div>
          <div style="font-size:20px;font-weight:900;color:#fff2cc;font-family:var(--font-display);line-height:1.25">
            ${esc(t('demo.title', undefined, loc))}
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:8px">
          <div style="background:rgba(16,13,26,0.86);border:1px solid #44385c;border-radius:8px;padding:8px 10px">
            <div style="font-size:10px;color:#b8aecb">${esc(t('demo.recapClass', undefined, loc))}</div>
            <div style="font-size:13px;font-weight:800;color:#ffe6ab;margin-top:2px">${esc(classLabel)}</div>
          </div>
          <div style="background:rgba(16,13,26,0.86);border:1px solid #44385c;border-radius:8px;padding:8px 10px">
            <div style="font-size:10px;color:#b8aecb">${esc(t('demo.recapTime', undefined, loc))}</div>
            <div style="font-size:13px;font-weight:800;color:#8ee7ff;margin-top:2px">${esc(formatRunTime(opts.durationSec))}${opts.highestRank ? ` · ${esc(opts.highestRank)}` : ''}</div>
          </div>
          <div style="background:rgba(16,13,26,0.86);border:1px solid #44385c;border-radius:8px;padding:8px 10px">
            <div style="font-size:10px;color:#b8aecb">${esc(t('demo.recapCombo', undefined, loc))}</div>
            <div style="font-size:13px;font-weight:800;color:#ff9d5c;margin-top:2px">${opts.maxCombo} HIT</div>
          </div>
          <div style="background:rgba(16,13,26,0.86);border:1px solid #44385c;border-radius:8px;padding:8px 10px">
            <div style="font-size:10px;color:#b8aecb">${esc(t('demo.recapLoot', undefined, loc))}</div>
            <div style="font-size:11px;font-weight:700;color:#9df5b6;margin-top:2px;line-height:1.35">
              ${esc(t('demo.recapLootVal', { gold: opts.goldEarned, crystals: opts.crystalsEarned, items: itemsCount }, loc))}
            </div>
          </div>
        </div>

        <div style="background:linear-gradient(135deg,rgba(46,32,16,0.72),rgba(20,16,34,0.92));border:1px solid rgba(255,211,92,0.45);border-radius:8px;padding:11px 13px;display:flex;flex-direction:column;gap:6px">
          <div style="font-size:13px;font-weight:800;color:#ffe6ab">${esc(t('demo.fullHeader', undefined, loc))}</div>
          <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:5px;font-size:12px;color:#ebe3f7;line-height:1.45">
            ${features
              .map(
                (f) =>
                  `<li style="display:flex;align-items:flex-start;gap:7px"><span>${f.icon}</span><span>${esc(t(f.key, undefined, loc))}</span></li>`,
              )
              .join('')}
          </ul>
        </div>

        <div style="background:rgba(20,56,42,0.62);border:1px solid #48d68c;border-radius:8px;padding:9px 12px;display:flex;flex-direction:column;gap:2px">
          <div style="font-size:12px;font-weight:800;color:#9bffc8">${esc(t('demo.saveCarryBadge', undefined, loc))}</div>
          <div style="font-size:11px;color:#d6f7e4;line-height:1.4">${esc(t('demo.saveCarrySub', undefined, loc))}</div>
        </div>

        <div id="demo-cta-feedback" class="ui-hidden" style="font-size:11px;color:#ffe6ab;text-align:center;background:rgba(255,211,92,0.12);border:1px solid rgba(255,211,92,0.35);border-radius:6px;padding:6px 10px"></div>

        <div style="display:flex;flex-direction:column;gap:8px;margin-top:2px">
          <button
            class="bronze-btn primary"
            id="demo-wishlist-cta"
            type="button"
            style="width:100%;padding:12px 16px;font-size:14px"
          >${esc(t('demo.ctaPrimary', undefined, loc))}</button>
          <button
            class="iron-btn"
            id="demo-replay-cta"
            type="button"
            data-back="1"
            style="width:100%;padding:9px 14px;font-size:12px"
          >${esc(t('demo.ctaSecondary', undefined, loc))}</button>
        </div>
      </div>
    </div>
  `;

  const wishlistBtn = container.querySelector<HTMLButtonElement>('#demo-wishlist-cta');
  const feedbackEl = container.querySelector<HTMLElement>('#demo-cta-feedback');
  wishlistBtn?.addEventListener('click', () => {
    trackTelemetry('demo_cta_click', {
      classId: opts.classId,
      ctaTarget: resolvedUrl ? 'store_url' : 'in_app_wishlist',
      demoMode: true,
      locale: loc,
    });
    if (resolvedUrl) {
      if (opts.openExternal) {
        opts.openExternal(resolvedUrl);
      } else if (typeof window !== 'undefined') {
        try {
          window.open(resolvedUrl, '_blank', 'noopener');
        } catch {
          /* popup blocked */
        }
      }
    }
    opts.onWishlistCta?.(resolvedUrl);
    if (feedbackEl) {
      feedbackEl.textContent = t('demo.ctaRecorded', undefined, loc);
      feedbackEl.classList.remove('ui-hidden');
    }
  });

  container.querySelector('#demo-replay-cta')?.addEventListener('click', () => {
    opts.onReplayAct1();
  });
  enhanceModalA11y(container, { onEscape: opts.onReplayAct1 });
}
