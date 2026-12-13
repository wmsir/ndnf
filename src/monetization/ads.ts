/**
 * 激励视频广告适配层。默认不接任何广告（NoAds），所以正式环境不会出现看广告入口；
 * 以后接入微信 / 穿山甲 / 优量汇等 SDK 时，实现 AdProvider 并在 createAdProvider 中返回即可。
 * 开发环境可用 `?ads=mock` 或 VITE_ADS_PROVIDER=mock 体验流程（3 秒演示遮罩，不是真广告）。
 */
import { monetizationConfig } from './config.ts';

export type RewardedPlacement = 'second_wind' | 'daily_supply';
export type AdResult = 'rewarded' | 'skipped' | 'error';

export interface AdProvider {
  id: string;
  isReady(): boolean;
  showRewarded(placement: RewardedPlacement): Promise<AdResult>;
}

class NoAdProvider implements AdProvider {
  id = 'none';
  isReady(): boolean {
    return false;
  }
  async showRewarded(): Promise<AdResult> {
    return 'error';
  }
}

/** Development-only stand-in that shows a 3-second overlay labelled as a demo. */
class MockAdProvider implements AdProvider {
  id = 'mock';
  isReady(): boolean {
    return typeof document !== 'undefined';
  }
  showRewarded(): Promise<AdResult> {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.className = 'mock-ad-overlay';
      el.innerHTML = `
        <div class="mock-ad-box">
          <div class="mock-ad-tag">广告演示（开发测试用，非真实广告）</div>
          <div class="mock-ad-count">3</div>
          <button type="button" class="iron-btn mock-ad-skip">跳过（不领取奖励）</button>
        </div>`;
      document.body.appendChild(el);
      let left = 3;
      const countEl = el.querySelector('.mock-ad-count');
      const timer = window.setInterval(() => {
        left -= 1;
        if (countEl) countEl.textContent = String(left);
        if (left <= 0) {
          window.clearInterval(timer);
          el.remove();
          resolve('rewarded');
        }
      }, 1000);
      el.querySelector('.mock-ad-skip')?.addEventListener('click', () => {
        window.clearInterval(timer);
        el.remove();
        resolve('skipped');
      });
    });
  }
}

export function createAdProvider(id = monetizationConfig.adsProvider): AdProvider {
  if (id === 'mock') return new MockAdProvider();
  return new NoAdProvider();
}
