import type { QualitySetting } from '../types.ts';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface SettingsView {
  quality: QualitySetting;
  /** What "auto" currently resolves to, shown as a hint. */
  effectiveLow: boolean;
  bgmVolume: number;
  sfxVolume: number;
  audioMode: 'flow' | 'synth';
  storagePersisted: boolean | null;
  /** Hide the save transfer section while a run is live (importing mid-run would be confusing). */
  allowSaveTransfer: boolean;
  /** Vibration on hits / boss kills (touch devices only). */
  haptics: boolean;
  /** Where saves live, shown above the save-code tools. Defaults to the browser wording. */
  saveLocationHint?: string;
  /** Desktop app only: windowed / fullscreen switch. */
  fullscreen?: boolean;
}

export interface SettingsHandlers {
  onQuality: (q: QualitySetting) => void;
  onVolumes: (bgm: number, sfx: number) => void;
  onToggleAudioMode: () => void;
  onToggleHaptics: () => void;
  onToggleFullscreen?: () => void;
  onExportSave: () => string;
  onImportSave: (code: string) => void;
  onClose: () => void;
}

export function mountSettingsModal(
  container: HTMLElement,
  view: SettingsView,
  handlers: SettingsHandlers,
): void {
  const qBtn = (q: QualitySetting, label: string) =>
    `<button class="diff-btn ${view.quality === q ? 'active' : ''}" data-quality="${q}" type="button" style="flex:1;padding:8px">${label}</button>`;

  container.innerHTML = `
    <div class="modal-overlay" data-modal="settings">
      <div class="gothic-panel settings-panel">
        <div class="settings-head">
          <div style="font-size:20px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">⚙️ 设置</div>
          <button class="iron-btn" id="settings-close" type="button" data-back="1">关闭</button>
        </div>

        <section class="settings-section">
          <div class="settings-label">画面质量</div>
          <div style="display:flex;gap:8px">
            ${qBtn('auto', '自动')}
            ${qBtn('high', '高画质')}
            ${qBtn('low', '流畅（省电）')}
          </div>
          <div class="settings-hint">
            自动模式会在帧率偏低时切到流畅画质${view.quality === 'auto' ? `，当前为「${view.effectiveLow ? '流畅' : '高画质'}」` : ''}。旧手机建议选流畅。
          </div>
        </section>

        ${
          view.fullscreen !== undefined && handlers.onToggleFullscreen
            ? `
        <section class="settings-section">
          <div class="settings-label">显示</div>
          <button class="audio-toggle-btn" id="settings-fullscreen" type="button">
            ${view.fullscreen ? '🖥️ 当前：全屏（点此切换为窗口，快捷键 F11 / Alt+Enter）' : '🪟 当前：窗口（点此切换为全屏，快捷键 F11 / Alt+Enter）'}
          </button>
        </section>`
            : ''
        }

        <section class="settings-section">
          <div class="settings-label">声音</div>
          <label class="settings-slider">音乐 <input type="range" min="0" max="100" step="5" id="settings-bgm" value="${Math.round(view.bgmVolume * 100)}" /></label>
          <label class="settings-slider">音效 <input type="range" min="0" max="100" step="5" id="settings-sfx" value="${Math.round(view.sfxVolume * 100)}" /></label>
          <button class="audio-toggle-btn ${view.audioMode === 'synth' ? 'is-synth' : ''}" id="settings-audio-mode" type="button">
            ${view.audioMode === 'flow' ? '🎵 当前：录制原声（点此切换为合成音轨）' : '🎹 当前：合成音轨（点此切换为录制原声）'}
          </button>
          <button class="audio-toggle-btn" id="settings-haptics" type="button">
            ${view.haptics ? '📳 震动反馈：开（触屏设备受击、击杀首领时震动）' : '📴 震动反馈：关'}
          </button>
        </section>

        ${
          view.allowSaveTransfer
            ? `
        <section class="settings-section">
          <div class="settings-label">存档转移 / 备份</div>
          <div class="settings-hint">
            ${esc(view.saveLocationHint ?? '存档保存在本浏览器里。换手机、换浏览器或清理缓存前，先复制存档码保存好，到新设备粘贴导入即可。')}
            ${view.storagePersisted === false ? '<br/><span style="color:#ffb86b">提示：本浏览器可能会在长期不玩时清理存档，建议定期备份存档码。</span>' : ''}
            <br/>已兑换的外观绑定在设备上，不随存档码转移，在新设备重新输入兑换码即可（在线兑换模式下请联系客服）。
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="bronze-btn" id="settings-export" type="button">生成存档码</button>
            <button class="iron-btn" id="settings-copy" type="button" disabled>复制</button>
          </div>
          <textarea class="code-input" id="settings-export-box" rows="3" readonly placeholder="点「生成存档码」后会出现在这里"></textarea>
          <textarea class="code-input" id="settings-import-box" rows="3" placeholder="在这里粘贴其他设备的存档码"></textarea>
          <button class="iron-btn" id="settings-import" type="button">导入存档码（会覆盖当前进度）</button>
        </section>`
            : ''
        }
      </div>
    </div>
  `;

  container.querySelector('#settings-close')?.addEventListener('click', handlers.onClose);
  container.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.quality as QualitySetting;
      handlers.onQuality(q);
    });
  });

  const bgm = container.querySelector<HTMLInputElement>('#settings-bgm');
  const sfx = container.querySelector<HTMLInputElement>('#settings-sfx');
  const pushVolumes = () => {
    handlers.onVolumes(Number(bgm?.value ?? 0) / 100, Number(sfx?.value ?? 0) / 100);
  };
  bgm?.addEventListener('input', pushVolumes);
  sfx?.addEventListener('input', pushVolumes);
  container.querySelector('#settings-audio-mode')?.addEventListener('click', handlers.onToggleAudioMode);
  container.querySelector('#settings-haptics')?.addEventListener('click', handlers.onToggleHaptics);
  const onToggleFullscreen = handlers.onToggleFullscreen;
  if (onToggleFullscreen) container.querySelector('#settings-fullscreen')?.addEventListener('click', onToggleFullscreen);

  const exportBox = container.querySelector<HTMLTextAreaElement>('#settings-export-box');
  const copyBtn = container.querySelector<HTMLButtonElement>('#settings-copy');
  container.querySelector('#settings-export')?.addEventListener('click', () => {
    if (!exportBox) return;
    exportBox.value = handlers.onExportSave();
    exportBox.focus();
    exportBox.select();
    if (copyBtn) copyBtn.disabled = false;
  });
  copyBtn?.addEventListener('click', () => {
    if (!exportBox?.value) return;
    const done = () => {
      copyBtn.textContent = '已复制 ✓';
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(exportBox.value).then(done, () => {
        exportBox.select();
        document.execCommand?.('copy');
        done();
      });
    } else {
      exportBox.select();
      document.execCommand?.('copy');
      done();
    }
  });
  container.querySelector('#settings-import')?.addEventListener('click', () => {
    const box = container.querySelector<HTMLTextAreaElement>('#settings-import-box');
    const code = box?.value.trim() ?? '';
    if (code) handlers.onImportSave(code);
  });
}

export interface PauseHandlers {
  onResume: () => void;
  onSettings: () => void;
  onAbandon: () => void;
}

export function mountPauseModal(
  container: HTMLElement,
  info: { roomLabel: string; goldRetained: number; crystalsRetained: number; itemsCount: number },
  handlers: PauseHandlers,
): void {
  container.innerHTML = `
    <div class="modal-overlay" data-modal="pause">
      <div class="gothic-panel" style="width:420px;max-width:100%;padding:24px;display:flex;flex-direction:column;gap:12px;text-align:center">
        <div style="font-size:24px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">⏸ 已暂停</div>
        <div style="font-size:12px;color:var(--text-secondary)">${esc(info.roomLabel)}</div>
        <button class="bronze-btn primary" id="pause-resume" type="button" data-back="1">继续战斗</button>
        <button class="iron-btn" id="pause-settings" type="button">⚙️ 设置</button>
        <button class="iron-btn" id="pause-abandon" type="button" style="color:#ff8ea0">放弃本局</button>
        <div id="pause-confirm" class="ui-hidden" style="font-size:12px;color:#ffd1d8;background:rgba(60,18,28,0.75);border:1px solid #7a2a3a;border-radius:6px;padding:10px;line-height:1.6">
          放弃后按失败结算：保留 ${info.goldRetained} 金币、${info.crystalsRetained} 结晶，本局拾取的 ${info.itemsCount} 件装备会丢失。
          <div style="display:flex;gap:8px;justify-content:center;margin-top:8px">
            <button class="bronze-btn" id="pause-abandon-yes" type="button">确认放弃</button>
            <button class="iron-btn" id="pause-abandon-no" type="button" data-back="2">再想想</button>
          </div>
        </div>
      </div>
    </div>
  `;
  container.querySelector('#pause-resume')?.addEventListener('click', handlers.onResume);
  container.querySelector('#pause-settings')?.addEventListener('click', handlers.onSettings);
  const confirmBox = container.querySelector('#pause-confirm');
  container.querySelector('#pause-abandon')?.addEventListener('click', () => {
    confirmBox?.classList.remove('ui-hidden');
  });
  container.querySelector('#pause-abandon-no')?.addEventListener('click', () => {
    confirmBox?.classList.add('ui-hidden');
  });
  container.querySelector('#pause-abandon-yes')?.addEventListener('click', handlers.onAbandon);
}

export function mountConfirmModal(
  container: HTMLElement,
  opts: { title: string; body: string; confirmLabel: string; cancelLabel?: string; onConfirm: () => void; onCancel: () => void },
): void {
  container.innerHTML = `
    <div class="modal-overlay" data-modal="confirm">
      <div class="gothic-panel" style="width:420px;max-width:100%;padding:22px;display:flex;flex-direction:column;gap:12px;text-align:center">
        <div style="font-size:20px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">${esc(opts.title)}</div>
        <div style="font-size:13px;color:#d8cfe6;line-height:1.6">${esc(opts.body)}</div>
        <div style="display:flex;gap:10px;justify-content:center">
          <button class="bronze-btn" id="confirm-yes" type="button">${esc(opts.confirmLabel)}</button>
          <button class="iron-btn" id="confirm-no" type="button" data-back="1">${esc(opts.cancelLabel ?? '取消')}</button>
        </div>
      </div>
    </div>
  `;
  container.querySelector('#confirm-yes')?.addEventListener('click', opts.onConfirm);
  container.querySelector('#confirm-no')?.addEventListener('click', opts.onCancel);
}
