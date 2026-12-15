import type { DamageNumberMode, QualitySetting } from '../types.ts';
import {
  BIND_ACTIONS,
  MAX_KEYS_PER_ACTION,
  keyLabel,
  type BindAction,
  type KeyBindings,
} from '../input/bindings.ts';
import { PAD_LAYOUT } from '../input/gamepad.ts';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export type SettingsTab = 'general' | 'display' | 'controls' | 'save' | 'help';

export interface SettingsView {
  tab: SettingsTab;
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
  shake: number;
  damageNumbers: DamageNumberMode;
  flashes: boolean;
  showFps: boolean;
  gamepadEnabled: boolean;
  /** Name of the connected controller, or null */
  gamepadName: string | null;
  bindings: KeyBindings;
  /** Key slot waiting for a key press */
  listening: { action: BindAction; slot: number } | null;
  bindMessage: string | null;
  /** The platform can save a file through a download (web and desktop) */
  canExportFile: boolean;
  errorReport: string;
  errorCount: number;
}

export interface SettingsHandlers {
  onTab: (tab: SettingsTab) => void;
  onQuality: (q: QualitySetting) => void;
  onVolumes: (bgm: number, sfx: number) => void;
  onToggleAudioMode: () => void;
  onToggleHaptics: () => void;
  onToggleFullscreen?: () => void;
  onShake: (v: number) => void;
  onDamageNumbers: (m: DamageNumberMode) => void;
  onToggleFlashes: () => void;
  onToggleFps: () => void;
  onToggleGamepad: () => void;
  onListen: (action: BindAction, slot: number) => void;
  onCaptureKey: (code: string) => void;
  onUnbindListening: () => void;
  onCancelListen: () => void;
  onResetBindings: () => void;
  onExportSave: () => string;
  onImportSave: (code: string) => void;
  onExportFile: () => void;
  onClearErrors: () => void;
  onClose: () => void;
}

let captureListener: ((e: KeyboardEvent) => void) | null = null;

/** Stops listening for a key to bind (call when the settings dialog goes away). */
export function stopKeyCapture(): void {
  if (captureListener) window.removeEventListener('keydown', captureListener, true);
  captureListener = null;
}

function copyText(text: string, input: HTMLTextAreaElement | null, done: () => void): void {
  const fallback = () => {
    input?.select();
    document.execCommand?.('copy');
    done();
  };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, fallback);
  else fallback();
}

function choice<T extends string | number>(current: T, value: T, label: string, attr: string): string {
  return `<button class="diff-btn ${current === value ? 'active' : ''}" ${attr}="${value}" type="button">${label}</button>`;
}

function generalTab(view: SettingsView, handlers: SettingsHandlers): string {
  return `
        <section class="settings-section">
          <div class="settings-label">画面质量</div>
          <div class="settings-choice">
            ${choice(view.quality, 'auto', '自动', 'data-quality')}
            ${choice(view.quality, 'high', '高画质', 'data-quality')}
            ${choice(view.quality, 'low', '流畅（省电）', 'data-quality')}
          </div>
          <div class="settings-hint">
            自动模式会在帧率偏低时切到流畅画质${view.quality === 'auto' ? `，当前为「${view.effectiveLow ? '流畅' : '高画质'}」` : ''}。旧手机建议选流畅。
          </div>
        </section>
        ${
          view.fullscreen !== undefined && handlers.onToggleFullscreen
            ? `
        <section class="settings-section">
          <div class="settings-label">窗口</div>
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
        </section>`;
}

function displayTab(view: SettingsView): string {
  return `
        <section class="settings-section">
          <div class="settings-label">屏幕震动</div>
          <div class="settings-choice">
            ${choice(view.shake, 1, '标准', 'data-shake')}
            ${choice(view.shake, 0.5, '减弱', 'data-shake')}
            ${choice(view.shake, 0, '关闭', 'data-shake')}
          </div>
          <div class="settings-hint">容易晕屏可以减弱或关闭，打击停顿不受影响。</div>
        </section>
        <section class="settings-section">
          <div class="settings-label">伤害数字</div>
          <div class="settings-choice">
            ${choice(view.damageNumbers, 'all', '全部显示', 'data-dmgnum')}
            ${choice(view.damageNumbers, 'important', '只看暴击和受伤', 'data-dmgnum')}
            ${choice(view.damageNumbers, 'off', '不显示', 'data-dmgnum')}
          </div>
          <div class="settings-hint">金币、回血、破招等提示文字始终显示。</div>
        </section>
        <section class="settings-section">
          <div class="settings-label">闪烁与提示</div>
          <button class="audio-toggle-btn" id="settings-flashes" type="button">
            ${view.flashes ? '🔴 受击闪红与低血脉动：开' : '⭕ 受击闪红与低血脉动：关（低血时边缘保持淡红，不闪烁）'}
          </button>
          <button class="audio-toggle-btn" id="settings-fps" type="button">
            ${view.showFps ? '📈 显示帧率：开（屏幕上方中间）' : '📉 显示帧率：关'}
          </button>
        </section>`;
}

function controlsTab(view: SettingsView): string {
  const rows = BIND_ACTIONS.map(({ id, label }) => {
    const keys = view.bindings[id];
    const chips = keys
      .map((code, slot) => {
        const listening = view.listening?.action === id && view.listening.slot === slot;
        return `<button class="bind-key ${listening ? 'is-listening' : ''}" data-bind-action="${id}" data-bind-slot="${slot}" type="button" title="点一下后按新键替换">${listening ? '按新键…' : esc(keyLabel(code))}</button>`;
      })
      .join('');
    const addListening = view.listening?.action === id && view.listening.slot === keys.length;
    const add =
      keys.length < MAX_KEYS_PER_ACTION
        ? `<button class="bind-key is-add ${addListening ? 'is-listening' : ''}" data-bind-action="${id}" data-bind-slot="${keys.length}" type="button" title="再加一个键">${addListening ? '按新键…' : '＋'}</button>`
        : '';
    return `<div class="bind-row"><span>${esc(label)}</span><div class="bind-keys">${chips}${add}</div></div>`;
  }).join('');
  return `
        <section class="settings-section">
          <div class="settings-label">键盘按键</div>
          <div class="settings-hint">
            点一个键再按下新键即可替换；新键已被别的动作占用时两者互换。等待按键时按 Esc 取消，按退格删掉这个键。
            Esc（暂停/返回）和 F11（全屏）固定不变，鼠标左键普攻、右键闪避也一直可用。
          </div>
          ${view.bindMessage ? `<div class="settings-hint" style="color:#ffb86b">${esc(view.bindMessage)}</div>` : ''}
          <div style="display:flex;flex-direction:column;gap:6px">${rows}</div>
          <button class="iron-btn" id="settings-bind-reset" type="button">恢复默认按键</button>
        </section>
        <section class="settings-section">
          <div class="settings-label">手柄</div>
          <button class="audio-toggle-btn" id="settings-gamepad" type="button">
            ${view.gamepadEnabled ? '🎮 手柄操作：开' : '🚫 手柄操作：关'}
          </button>
          <div class="settings-hint">
            ${
              view.gamepadEnabled
                ? view.gamepadName
                  ? `已连接：${esc(view.gamepadName)}`
                  : '还没检测到手柄。连上后按任意键即可使用（Xbox、PlayStation、Switch Pro 等标准手柄）。'
                : '关闭后游戏不会读取手柄输入。'
            }
          </div>
          <div class="pad-layout">${PAD_LAYOUT.map(([k, v]) => `<b>${esc(k)}</b><span>${esc(v)}</span>`).join('')}</div>
        </section>`;
}

function saveTab(view: SettingsView): string {
  if (!view.allowSaveTransfer) {
    return `<section class="settings-section"><div class="settings-hint">战斗中不能转移存档，请先结束或放弃本局，再回营地或标题界面操作。</div></section>`;
  }
  return `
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
            ${view.canExportFile ? '<button class="iron-btn" id="settings-export-file" type="button">💾 保存为文件</button>' : ''}
          </div>
          <textarea class="code-input" id="settings-export-box" rows="3" readonly placeholder="点「生成存档码」后会出现在这里"></textarea>
          <textarea class="code-input" id="settings-import-box" rows="3" placeholder="在这里粘贴其他设备的存档码，或点下面的按钮选择存档文件"></textarea>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="iron-btn" id="settings-import" type="button">导入存档码（会覆盖当前进度）</button>
            <button class="iron-btn" id="settings-import-file" type="button">📂 从文件读取</button>
            <input type="file" id="settings-import-input" accept=".txt,text/plain" style="display:none" />
          </div>
        </section>`;
}

function helpTab(view: SettingsView): string {
  return `
        <section class="settings-section">
          <div class="settings-label">问题报告</div>
          <div class="settings-hint">
            游戏出错时会在本机记下错误信息（不含存档和个人信息，也不会自动上传）。遇到卡死、黑屏或闪退，可以复制下面的内容发给客服。
          </div>
          <textarea class="code-input error-report-box" id="settings-report" rows="7" readonly>${esc(view.errorReport)}</textarea>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="bronze-btn" id="settings-report-copy" type="button">复制报告</button>
            <button class="iron-btn" id="settings-report-clear" type="button" ${view.errorCount ? '' : 'disabled'}>清空记录（${view.errorCount}）</button>
          </div>
        </section>`;
}

const TABS: Array<[SettingsTab, string]> = [
  ['general', '常规'],
  ['display', '画面'],
  ['controls', '操作'],
  ['save', '存档'],
  ['help', '反馈'],
];

export function mountSettingsModal(
  container: HTMLElement,
  view: SettingsView,
  handlers: SettingsHandlers,
): void {
  stopKeyCapture();
  const body =
    view.tab === 'display'
      ? displayTab(view)
      : view.tab === 'controls'
        ? controlsTab(view)
        : view.tab === 'save'
          ? saveTab(view)
          : view.tab === 'help'
            ? helpTab(view)
            : generalTab(view, handlers);

  container.innerHTML = `
    <div class="modal-overlay" data-modal="settings">
      <div class="gothic-panel settings-panel">
        <div class="settings-head">
          <div style="font-size:20px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">⚙️ 设置</div>
          <button class="iron-btn" id="settings-close" type="button" data-back="1">关闭</button>
        </div>
        <div class="settings-tabs">
          ${TABS.map(([id, label]) => `<button class="hub-tab-btn ${view.tab === id ? 'active' : ''}" data-settings-tab="${id}" type="button">${label}</button>`).join('')}
        </div>
        ${body}
      </div>
    </div>
  `;

  container.querySelector('#settings-close')?.addEventListener('click', () => {
    stopKeyCapture();
    handlers.onClose();
  });
  container.querySelectorAll<HTMLButtonElement>('[data-settings-tab]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onTab(btn.dataset.settingsTab as SettingsTab));
  });

  // General
  container.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onQuality(btn.dataset.quality as QualitySetting));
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

  // Display
  container.querySelectorAll<HTMLButtonElement>('[data-shake]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onShake(Number(btn.dataset.shake)));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-dmgnum]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onDamageNumbers(btn.dataset.dmgnum as DamageNumberMode));
  });
  container.querySelector('#settings-flashes')?.addEventListener('click', handlers.onToggleFlashes);
  container.querySelector('#settings-fps')?.addEventListener('click', handlers.onToggleFps);

  // Controls
  container.querySelectorAll<HTMLButtonElement>('[data-bind-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      handlers.onListen(btn.dataset.bindAction as BindAction, Number(btn.dataset.bindSlot) || 0);
    });
  });
  container.querySelector('#settings-bind-reset')?.addEventListener('click', handlers.onResetBindings);
  container.querySelector('#settings-gamepad')?.addEventListener('click', handlers.onToggleGamepad);
  if (view.listening) {
    const panel = container.querySelector('.settings-panel');
    captureListener = (e: KeyboardEvent) => {
      if (!panel || !panel.isConnected) {
        stopKeyCapture();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      stopKeyCapture();
      if (e.code === 'Escape') handlers.onCancelListen();
      else if (e.code === 'Backspace' || e.code === 'Delete') handlers.onUnbindListening();
      else handlers.onCaptureKey(e.code);
    };
    window.addEventListener('keydown', captureListener, true);
  }

  // Save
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
    copyText(exportBox.value, exportBox, () => {
      copyBtn.textContent = '已复制 ✓';
    });
  });
  container.querySelector('#settings-export-file')?.addEventListener('click', handlers.onExportFile);
  container.querySelector('#settings-import')?.addEventListener('click', () => {
    const box = container.querySelector<HTMLTextAreaElement>('#settings-import-box');
    const code = box?.value.trim() ?? '';
    if (code) handlers.onImportSave(code);
  });
  const fileInput = container.querySelector<HTMLInputElement>('#settings-import-input');
  container.querySelector('#settings-import-file')?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > 2_000_000) {
      fileInput.value = '';
      return;
    }
    void file.text().then((text) => {
      const box = container.querySelector<HTMLTextAreaElement>('#settings-import-box');
      if (box) box.value = text.trim();
      fileInput.value = '';
    });
  });

  // Help
  const reportBox = container.querySelector<HTMLTextAreaElement>('#settings-report');
  const reportCopy = container.querySelector<HTMLButtonElement>('#settings-report-copy');
  reportCopy?.addEventListener('click', () => {
    if (!reportBox) return;
    copyText(reportBox.value, reportBox, () => {
      reportCopy.textContent = '已复制 ✓';
    });
  });
  container.querySelector('#settings-report-clear')?.addEventListener('click', handlers.onClearErrors);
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
