import type { RunRecord, SaveStats } from '../types.ts';
import { getClassDef } from '../data/classes.ts';
import { DIFFICULTIES } from '../data/constants.ts';
import { MODE_LABEL, RESULT_LABEL, summarizeHistory, HISTORY_LIMIT } from '../systems/run-history.ts';
import { formatSeconds } from '../systems/challenge.ts';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function formatWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  const pad = (n: number) => String(n).padStart(2, '0');
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return `今天 ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `昨天 ${time}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${time}`;
}

function formatDuration(sec: number): string {
  if (sec >= 3600) return `${Math.floor(sec / 3600)} 小时 ${Math.round((sec % 3600) / 60)} 分`;
  return `${Math.round(sec / 60)} 分钟`;
}

function progressText(r: RunRecord): string {
  if (r.mode === 'boss_rush' || r.mode === 'time_trial') return r.result === 'clear' ? formatSeconds(r.seconds) : '-';
  if (r.endlessDepth > 0) return `无尽 ${r.endlessDepth} 层`;
  return `第 ${r.act} 幕`;
}

const RESULT_COLOR: Record<RunRecord['result'], string> = {
  clear: '#7dffb0',
  extract: '#8fd3ff',
  fail: '#ff8ea0',
  abandon: '#b9b0c9',
};

export function mountHistoryModal(
  container: HTMLElement,
  data: { history: readonly RunRecord[]; stats: SaveStats },
  handlers: { onClose: () => void },
): void {
  const sum = summarizeHistory(data.history);
  const fav = sum.favoriteClass ? getClassDef(sum.favoriteClass).name : '-';
  const classRows = (Object.keys(sum.perClass) as Array<keyof typeof sum.perClass>)
    .filter((c) => sum.perClass[c].runs > 0)
    .map((c) => {
      const pc = sum.perClass[c];
      const pct = Math.round((pc.clears / pc.runs) * 100);
      return `<div class="history-class-row">
        <span>${esc(getClassDef(c).name)}</span>
        <div class="history-bar"><div style="width:${pct}%"></div></div>
        <span>${pc.clears}/${pc.runs} 胜</span>
      </div>`;
    })
    .join('');

  const rows = data.history
    .map(
      (r) => `<tr>
        <td>${esc(formatWhen(r.at))}</td>
        <td>${esc(getClassDef(r.classId).name)}</td>
        <td>${esc(MODE_LABEL[r.mode])}${r.mode === 'normal' || r.mode === 'daily' ? ` · ${esc(DIFFICULTIES[r.difficultyId].name)}` : ''}${r.heat > 0 ? ` · 🔥${r.heat}` : ''}</td>
        <td style="color:${RESULT_COLOR[r.result]};font-weight:800">${RESULT_LABEL[r.result]}</td>
        <td>${esc(progressText(r))}</td>
        <td>${r.kills}</td>
        <td>${r.maxCombo}</td>
        <td>${esc(formatSeconds(r.seconds))}</td>
      </tr>`,
    )
    .join('');

  container.innerHTML = `
    <div class="modal-overlay" data-modal="history">
      <div class="gothic-panel history-panel">
        <div class="settings-head">
          <div style="font-size:20px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">📊 战绩</div>
          <button class="iron-btn" id="history-close" type="button" data-back="1">关闭</button>
        </div>
        <div class="history-cards">
          <div><b>${data.stats.runsStarted}</b><span>累计出征</span></div>
          <div><b>${data.stats.runsCleared}</b><span>累计通关</span></div>
          <div><b>${data.stats.endlessBestDepth}</b><span>无尽最深</span></div>
          <div><b>${data.stats.highestCombo}</b><span>最高连击</span></div>
          <div><b>${data.stats.totalKills}</b><span>总击杀</span></div>
          <div><b>${data.stats.bossesKilled}</b><span>首领击破</span></div>
        </div>
        ${
          data.history.length
            ? `<div class="settings-hint">最近 ${sum.runs} 局：胜率 ${Math.round(sum.clearRate * 100)}% · 战斗 ${esc(formatDuration(sum.totalSeconds))} · 最常用 ${esc(fav)}</div>
        <div class="history-classes">${classRows}</div>
        <div class="history-table-wrap">
          <table class="history-table">
            <thead><tr><th>时间</th><th>职业</th><th>模式</th><th>结果</th><th>进度</th><th>击杀</th><th>连击</th><th>战斗用时</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <div class="settings-hint">只保留最近 ${HISTORY_LIMIT} 局，上面的累计数据不受影响。</div>`
            : '<div class="settings-hint" style="text-align:center;padding:24px 0">还没有记录。打完一局（通关、撤离、倒下或放弃）后会出现在这里。</div>'
        }
      </div>
    </div>
  `;
  container.querySelector('#history-close')?.addEventListener('click', handlers.onClose);
}
