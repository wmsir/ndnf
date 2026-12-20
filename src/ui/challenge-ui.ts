import {
  TRIAL_MEDALS,
  formatSeconds,
  type ChallengeDef,
  type ChallengeResult,
} from '../systems/challenge.ts';
import { ICON_CRYSTAL, ICON_GOLD } from './icons.ts';
import { enhanceModalA11y } from './a11y-modal.ts';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const MEDAL_ICON: Record<string, string> = { platinum: '💎', gold: '🥇', silver: '🥈', bronze: '🥉' };

export function mountChallengeResultModal(
  container: HTMLElement,
  opts: {
    result: ChallengeResult;
    def: ChallengeDef;
    className: string;
    onDone: () => void;
    onRetry: () => void;
  },
): void {
  const r = opts.result;
  const medal = r.medal ? TRIAL_MEDALS.find((m) => m.id === r.medal) : null;
  const bestLine = r.isNewBest
    ? r.previousBest !== null
      ? `新纪录！比之前快 ${formatSeconds(Math.max(0, r.previousBest - r.seconds))}`
      : '首次通关，纪录已保存'
    : r.previousBest !== null
      ? `个人最佳 ${formatSeconds(r.previousBest)}`
      : '';
  const lines = r.rewardLines.map((l) => `<div>${esc(l)}</div>`).join('');

  container.innerHTML = `
    <div class="modal-overlay" data-modal="challenge-result">
      <div class="gothic-panel" style="width:520px;max-width:100%;padding:26px;display:flex;flex-direction:column;gap:14px;text-align:center;">
        <div style="font-size:38px">${medal ? MEDAL_ICON[medal.id] : opts.def.icon}</div>
        <div style="font-size:24px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">${esc(opts.def.name)} · 通关</div>
        <div style="font-size:13px;color:var(--text-secondary)">${esc(opts.className)}${medal ? ` · ${esc(medal.name)}` : ''}</div>
        <div class="result-stat-big">${formatSeconds(r.seconds)}</div>
        ${bestLine ? `<div style="font-size:13px;color:${r.isNewBest ? '#7dffb0' : 'var(--text-secondary)'}">${esc(bestLine)}</div>` : ''}
        <div class="result-lines">
          <div style="font-weight:700;color:#ffe6ab">共获得 +${r.goldReward} ${ICON_GOLD} / +${r.crystalReward} ${ICON_CRYSTAL}</div>
          ${lines}
        </div>
        <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
          <button class="bronze-btn primary" id="btn-challenge-retry" type="button">再来一次</button>
          <button class="iron-btn" id="btn-challenge-done" type="button" data-back="1">返回营地</button>
        </div>
      </div>
    </div>
  `;
  container.querySelector('#btn-challenge-retry')?.addEventListener('click', opts.onRetry);
  container.querySelector('#btn-challenge-done')?.addEventListener('click', opts.onDone);
  enhanceModalA11y(container, { onEscape: opts.onDone });
}
