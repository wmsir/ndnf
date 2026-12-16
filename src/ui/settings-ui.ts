import type { ClassId, QualitySetting } from '../types.ts';
import { APP_VERSION } from '../data/constants.ts';
import type { WindowMode } from '../platform/runtime.ts';
import type {
  AccessibilityConfig,
  GamepadGlyphPref,
  HudScaleLevel,
  IntensityLevel,
} from '../platform/accessibility.ts';
import {
  ACTION_IDS,
  ACTION_META,
  GAMEPAD_ACTION_LABELS,
  formatKeyCode,
  type ActionId,
  type GamepadGlyphStyle,
} from '../platform/input-bindings.ts';
import type { SaveSlotId, SaveSlotSummary } from '../platform/save-slots.ts';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const CLASS_LABELS: Record<ClassId, string> = {
  berserker: '猩红断刃',
  blademaster: '流光剑客',
  elementalist: '虚咒术士',
  warden: '霜戟守望',
};

let activeRebindCleanup: (() => void) | null = null;
type SettingsTabId = 'av' | 'a11y' | 'controls' | 'saves';
let activeSettingsTab: SettingsTabId = 'av';

function clearActiveRebind(): void {
  if (activeRebindCleanup) {
    activeRebindCleanup();
    activeRebindCleanup = null;
  }
}

export interface SettingsView {
  quality: QualitySetting;
  /** What "auto" currently resolves to, shown as a hint. */
  effectiveLow: boolean;
  bgmVolume: number;
  sfxVolume: number;
  audioMode: 'flow' | 'synth';
  storagePersisted: boolean | null;
  /** Hide the save transfer & slot switch section while a run is live. */
  allowSaveTransfer: boolean;
  /** Vibration on hits / boss kills (touch & gamepad). */
  haptics: boolean;
  /** Where saves live, shown above the save-code tools. Defaults to the browser wording. */
  saveLocationHint?: string;
  /** Desktop app only: windowed / fullscreen switch. */
  fullscreen?: boolean;
  /** Desktop app only: 3-state window mode (windowed / borderless / fullscreen). */
  windowMode?: WindowMode;
  /** Desktop / Steam presentation: omits mobile-only tips like "旧手机建议". */
  isDesktop?: boolean;
  /** Commercial accessibility & combat feel settings. */
  accessibility?: AccessibilityConfig;
  /** Current keyboard bindings snapshot for view/rebind UI. */
  keyBindings?: Record<ActionId, string[]>;
  /** Resolved gamepad glyph style for displaying controller button hints. */
  gamepadGlyphStyle?: GamepadGlyphStyle;
  /** 3 commercial save slot summaries. */
  saveSlots?: SaveSlotSummary[];
  /** Whether the local saves folder shortcut button should appear (Electron desktop). */
  canOpenSavesFolder?: boolean;
}

export interface SettingsHandlers {
  onQuality: (q: QualitySetting) => void;
  onVolumes: (bgm: number, sfx: number) => void;
  onToggleAudioMode: () => void;
  onToggleHaptics: () => void;
  onToggleFullscreen?: () => void;
  onWindowMode?: (mode: WindowMode) => void;
  onUpdateAccessibility?: (patch: Partial<AccessibilityConfig>) => void;
  onRebindKey?: (action: ActionId, code: string) => void;
  onResetBindings?: () => void;
  onSwitchSlot?: (slot: SaveSlotId) => void;
  onDeleteSlot?: (slot: SaveSlotId) => void;
  onOpenSavesFolder?: () => void;
  onExportSave: () => string;
  onImportSave: (code: string) => void;
  onOpenLegal?: () => void;
  onClose: () => void;
}

export function mountSettingsModal(
  container: HTMLElement,
  view: SettingsView,
  handlers: SettingsHandlers,
): void {
  clearActiveRebind();

  const qBtn = (q: QualitySetting, label: string) =>
    `<button class="diff-btn ${view.quality === q ? 'active' : ''}" data-quality="${q}" type="button" style="flex:1;padding:8px">${label}</button>`;

  const a11y = view.accessibility;
  const intensityGroup = (
    attr: string,
    current: IntensityLevel,
    labels: [string, string, string] = ['关闭', '50%', '100%'],
  ) => {
    const vals: IntensityLevel[] = [0, 0.5, 1];
    return vals
      .map(
        (v, idx) =>
          `<button class="diff-btn ${current === v ? 'active' : ''}" data-a11y-num="${attr}" data-val="${v}" type="button">${labels[idx]}</button>`,
      )
      .join('');
  };

  const displaySection =
    view.windowMode !== undefined && handlers.onWindowMode
      ? `
        <section class="settings-section">
          <div class="settings-label">显示模式（快捷键 F11 / Alt+Enter）</div>
          <div class="settings-seg-row">
            <button class="diff-btn ${view.windowMode === 'windowed' ? 'active' : ''}" data-window-mode="windowed" type="button">🪟 窗口</button>
            <button class="diff-btn ${view.windowMode === 'borderless' ? 'active' : ''}" data-window-mode="borderless" type="button">🖥️ 无边框全屏</button>
            <button class="diff-btn ${view.windowMode === 'fullscreen' ? 'active' : ''}" data-window-mode="fullscreen" type="button">⛶ 独占全屏</button>
          </div>
        </section>`
      : view.fullscreen !== undefined && handlers.onToggleFullscreen
        ? `
        <section class="settings-section">
          <div class="settings-label">显示</div>
          <button class="audio-toggle-btn" id="settings-fullscreen" type="button">
            ${view.fullscreen ? '🖥️ 当前：全屏（点此切换为窗口，快捷键 F11 / Alt+Enter）' : '🪟 当前：窗口（点此切换为全屏，快捷键 F11 / Alt+Enter）'}
          </button>
        </section>`
        : '';

  const a11ySection =
    a11y && handlers.onUpdateAccessibility
      ? `
        <section class="settings-section">
          <div class="settings-label">战斗手感与无障碍</div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div>
              <div class="settings-hint" style="margin-bottom:4px">震屏强度</div>
              <div class="settings-seg-row">${intensityGroup('screenShake', a11y.screenShake, ['关闭', '柔和 50%', '标准 100%'])}</div>
            </div>
            <div>
              <div class="settings-hint" style="margin-bottom:4px">打击顿帧强度</div>
              <div class="settings-seg-row">${intensityGroup('hitstop', a11y.hitstop, ['关闭', '轻度 50%', '标准 100%'])}</div>
            </div>
            <div>
              <div class="settings-hint" style="margin-bottom:4px">手柄震动强度</div>
              <div class="settings-seg-row">${intensityGroup('gamepadRumble', a11y.gamepadRumble, ['关闭', '柔和 50%', '标准 100%'])}</div>
            </div>
            <div>
              <div class="settings-hint" style="margin-bottom:4px">HUD 界面与文字缩放（掌机 / 手机推荐 115%~140%）</div>
              <div class="settings-seg-row">
                ${([1, 1.15, 1.25, 1.4, 1.5] as HudScaleLevel[])
                  .map(
                    (sc) =>
                      `<button class="diff-btn ${a11y.hudScale === sc ? 'active' : ''}" data-a11y-hud="${sc}" type="button">${Math.round(sc * 100)}%</button>`,
                  )
                  .join('')}
              </div>
            </div>
            <div>
              <div class="settings-hint" style="margin-bottom:4px">手柄按键图示</div>
              <div class="settings-seg-row">
                ${(
                  [
                    ['auto', '自动识别'],
                    ['xbox', 'Xbox'],
                    ['playstation', 'DualSense'],
                    ['steamdeck', 'Steam Deck'],
                  ] as Array<[GamepadGlyphPref, string]>
                )
                  .map(
                    ([pref, label]) =>
                      `<button class="diff-btn ${a11y.gamepadGlyph === pref ? 'active' : ''}" data-a11y-glyph="${pref}" type="button">${label}</button>`,
                  )
                  .join('')}
              </div>
            </div>
            <div class="settings-toggle-grid">
              <button class="audio-toggle-btn ${a11y.showDamageNumbers ? '' : 'is-synth'}" data-a11y-bool="showDamageNumbers" type="button">
                ${a11y.showDamageNumbers ? '🔢 伤害跳字：开' : '🔢 伤害跳字：关'}
              </button>
              <button class="audio-toggle-btn ${a11y.reduceFlash ? 'is-synth' : ''}" data-a11y-bool="reduceFlash" type="button">
                ${a11y.reduceFlash ? '🌙 光敏减弱：开' : '☀️ 光敏减弱：关'}
              </button>
              <button class="audio-toggle-btn ${a11y.colorblindMode ? 'is-synth' : ''}" data-a11y-bool="colorblindMode" type="button">
                ${a11y.colorblindMode ? '👁️ 色盲高对比：开' : '👁️ 色盲高对比：关'}
              </button>
              <button class="audio-toggle-btn ${a11y.assistMode ? 'is-synth' : ''}" data-a11y-bool="assistMode" type="button" title="开启后受到伤害降低 30%，闪避无敌帧延长 +0.10 秒">
                ${a11y.assistMode ? '🛡️ 辅助模式：开 (-30%伤)' : '🛡️ 辅助模式：关'}
              </button>
            </div>
          </div>
        </section>`
      : '';

  const glyphStyle: GamepadGlyphStyle = view.gamepadGlyphStyle ?? 'xbox';
  const keybindSection =
    view.keyBindings && handlers.onRebindKey
      ? `
        <section class="settings-section">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div class="settings-label">键位设置（键盘 / 手柄对照）</div>
            ${handlers.onResetBindings ? '<button class="iron-btn" id="settings-reset-keys" type="button" style="padding:3px 9px;font-size:11px">恢复默认键位</button>' : ''}
          </div>
          <div class="settings-hint">点击右侧键位按钮后按下新键即可改键（冲突键位自动互换，按 Esc 取消）。</div>
          <div class="settings-keybind-list">
            ${ACTION_IDS.map((action) => {
              const meta = ACTION_META[action];
              const codes = view.keyBindings?.[action] ?? [];
              const primaryLabel = codes.length > 0 ? formatKeyCode(codes[0]) : '-';
              const gpLabel = GAMEPAD_ACTION_LABELS[glyphStyle][action];
              return `
                <div class="keybind-row">
                  <span class="keybind-row-label" title="${esc(meta.label)}">${esc(meta.label)}</span>
                  <div class="keybind-row-actions">
                    <span class="keybind-gp-badge" title="手柄按键">${esc(gpLabel)}</span>
                    <button
                      class="iron-btn keybind-btn"
                      data-rebind-action="${action}"
                      type="button"
                      ${meta.rebindable ? '' : 'disabled'}
                      title="${meta.rebindable ? '点击后按下新按键改键' : '系统保留按键'}"
                    >${esc(primaryLabel)}</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </section>`
      : '';

  const saveSlotsSection =
    view.allowSaveTransfer && view.saveSlots && view.saveSlots.length > 0 && handlers.onSwitchSlot
      ? `
        <section class="settings-section">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div class="settings-label">存档位管理（3 槽位独立存档）</div>
            ${view.canOpenSavesFolder && handlers.onOpenSavesFolder ? '<button class="iron-btn" id="settings-open-saves-dir" type="button" style="padding:4px 10px;font-size:11px">📂 打开存档文件夹</button>' : ''}
          </div>
          <div class="save-slots-grid">
            ${view.saveSlots
              .map((s) => {
                const clsName = s.selectedClass ? CLASS_LABELS[s.selectedClass] ?? s.selectedClass : '空存档';
                const metaText = s.empty
                  ? '尚未创建冒险记录'
                  : s.corrupted
                    ? '存档损坏（可清空重建）'
                    : `${clsName} · 通关 ${s.runsCleared} 次<br/>金币 ${s.gold} · 结晶 ${s.abyssCrystals}${s.hasActiveRun ? ' · <span style="color:#8effb5">探索中</span>' : ''}`;
                return `
                  <div class="save-slot-card ${s.isActive ? 'is-active' : ''}">
                    <div class="save-slot-head">
                      <span>存档位 ${s.slot}</span>
                      ${s.isActive ? '<span class="badge-pill" style="font-size:9px;padding:0 5px;border-color:#ffd35c;color:#ffe6ab">当前</span>' : ''}
                    </div>
                    <div class="save-slot-meta">${metaText}</div>
                    <div class="save-slot-actions">
                      <button class="bronze-btn ${s.isActive ? '' : 'primary'}" data-slot-switch="${s.slot}" ${s.isActive ? 'disabled' : ''} type="button">${s.isActive ? '使用中' : '切换'}</button>
                      ${!s.empty && handlers.onDeleteSlot ? `<button class="iron-btn" data-slot-delete="${s.slot}" style="color:#ff8ea0" type="button">清空</button>` : ''}
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </section>`
      : '';

  const avTabHtml = `
    <section class="settings-section">
      <div class="settings-label">画面质量</div>
      <div style="display:flex;gap:8px">
        ${qBtn('auto', '自动')}
        ${qBtn('high', '高画质')}
        ${qBtn('low', '流畅（省电）')}
      </div>
      <div class="settings-hint">
        自动模式会在帧率持续偏低时切到流畅画质${view.quality === 'auto' ? `，当前为「${view.effectiveLow ? '流畅' : '高画质'}」` : ''}。${view.isDesktop ? '高刷桌面与 Steam Deck 推荐使用高画质或自动。' : '低配设备建议选流畅。'}
      </div>
    </section>

    ${displaySection}

    <section class="settings-section">
      <div class="settings-label">声音与震动</div>
      <label class="settings-slider">音乐 <input type="range" min="0" max="100" step="5" id="settings-bgm" value="${Math.round(view.bgmVolume * 100)}" /></label>
      <label class="settings-slider">音效 <input type="range" min="0" max="100" step="5" id="settings-sfx" value="${Math.round(view.sfxVolume * 100)}" /></label>
      <div class="settings-toggle-grid">
        <button class="audio-toggle-btn ${view.audioMode === 'synth' ? 'is-synth' : ''}" id="settings-audio-mode" type="button">
          ${view.audioMode === 'flow' ? '🎵 录制原声（点此切合成）' : '🎹 合成音轨（点此切原声）'}
        </button>
        <button class="audio-toggle-btn" id="settings-haptics" type="button">
          ${view.haptics ? '📳 震动反馈：开' : '📴 震动反馈：关'}
        </button>
      </div>
    </section>
  `;

  const savesTabHtml = view.allowSaveTransfer
    ? `
      ${saveSlotsSection}
      <section class="settings-section">
        <div class="settings-label">存档转移 / 备份</div>
        <div class="settings-hint">
          ${esc(view.saveLocationHint ?? (view.isDesktop ? '存档保存在本机游戏数据目录。如需跨设备迁移，可生成并复制存档码备份。' : '存档保存在本浏览器里。更换设备或清理缓存前，先复制存档码保存好，到新设备粘贴导入即可。'))}
          ${view.storagePersisted === false && !view.isDesktop ? '<br/><span style="color:#ffb86b">提示：本浏览器可能会在长期不玩时清理存档，建议定期备份存档码。</span>' : ''}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="bronze-btn" id="settings-export" type="button">生成存档码</button>
          <button class="iron-btn" id="settings-copy" type="button" disabled>复制</button>
          ${view.canOpenSavesFolder && handlers.onOpenSavesFolder && (!view.saveSlots || view.saveSlots.length === 0) ? '<button class="iron-btn" id="settings-open-saves-dir" type="button">📂 打开存档文件夹</button>' : ''}
        </div>
        <textarea class="code-input" id="settings-export-box" rows="2" readonly placeholder="点「生成存档码」后会出现在这里"></textarea>
        <textarea class="code-input" id="settings-import-box" rows="2" placeholder="在这里粘贴其他设备的存档码"></textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="iron-btn" id="settings-import" type="button">导入存档码（会覆盖当前进度）</button>
          ${handlers.onOpenLegal ? '<button class="iron-btn" id="settings-legal-btn" type="button">📜 隐私政策与用户协议</button>' : ''}
        </div>
      </section>
    `
    : `
      <section class="settings-section">
        <div class="settings-label">存档管理</div>
        <div class="settings-hint">当前正在深渊探索中，进度已自动保存。返回标题界面或破晓营地后，即可切换 3 个独立存档位或导入/导出存档码。</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${view.canOpenSavesFolder && handlers.onOpenSavesFolder ? '<button class="iron-btn" id="settings-open-saves-dir" type="button">📂 打开本地存档文件夹</button>' : ''}
          ${handlers.onOpenLegal ? '<button class="iron-btn" id="settings-legal-btn" type="button">📜 隐私政策与用户协议</button>' : ''}
        </div>
      </section>
    `;

  const tabDefs: Array<{ id: SettingsTabId; label: string; body: string }> = [
    { id: 'av', label: '🖥️ 画面与声音', body: avTabHtml },
    {
      id: 'a11y',
      label: '✨ 手感与无障碍',
      body: a11ySection || '<section class="settings-section"><div class="settings-hint">当前环境使用默认手感配置。</div></section>',
    },
    {
      id: 'controls',
      label: '🎮 键位与手柄',
      body: keybindSection || '<section class="settings-section"><div class="settings-hint">当前环境使用默认键位配置。</div></section>',
    },
    { id: 'saves', label: '💾 存档管理', body: savesTabHtml },
  ];

  const renderTabContent = (): void => {
    clearActiveRebind();
    const activeDef = tabDefs.find((t) => t.id === activeSettingsTab) ?? tabDefs[0];
    container.innerHTML = `
      <div class="modal-overlay" data-modal="settings">
        <div class="gothic-panel settings-panel">
          <div class="settings-head">
            <div style="display:flex;align-items:center;gap:10px;font-size:20px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">
              <span>⚙️ 系统设置</span>
              <span class="badge-pill" style="font-size:12px;font-weight:700">v${esc(APP_VERSION)}</span>
            </div>
            <button class="iron-btn" id="settings-close" type="button" data-back="1">关闭</button>
          </div>

          <div class="hub-nav settings-tabs" role="tablist">
            ${tabDefs
              .map(
                (t) =>
                  `<button class="hub-tab-btn ${t.id === activeDef.id ? 'active' : ''}" data-settings-tab="${t.id}" type="button" role="tab">${t.label}</button>`,
              )
              .join('')}
          </div>

          <div class="settings-tab-body">
            ${activeDef.body}
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll<HTMLButtonElement>('[data-settings-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.settingsTab as SettingsTabId;
        if (nextTab && nextTab !== activeSettingsTab) {
          activeSettingsTab = nextTab;
          renderTabContent();
        }
      });
    });

    wireCurrentTab();
  };

  const wireCurrentTab = (): void => {
    container.querySelector('#settings-close')?.addEventListener('click', () => {
      clearActiveRebind();
      handlers.onClose();
    });
    container.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.dataset.quality as QualitySetting;
        handlers.onQuality(q);
      });
    });

    if (handlers.onWindowMode) {
      const onWindowMode = handlers.onWindowMode;
      container.querySelectorAll<HTMLButtonElement>('[data-window-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.windowMode as WindowMode;
          if (mode) onWindowMode(mode);
        });
      });
    }

    if (handlers.onUpdateAccessibility && a11y) {
      const onUpdateA11y = handlers.onUpdateAccessibility;
      container.querySelectorAll<HTMLButtonElement>('[data-a11y-num]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.a11yNum as 'screenShake' | 'hitstop' | 'gamepadRumble';
          const val = Number(btn.dataset.val) as IntensityLevel;
          if (key) onUpdateA11y({ [key]: val });
        });
      });
      container.querySelectorAll<HTMLButtonElement>('[data-a11y-hud]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = Number(btn.dataset.a11yHud) as HudScaleLevel;
          onUpdateA11y({ hudScale: val });
        });
      });
      container.querySelectorAll<HTMLButtonElement>('[data-a11y-glyph]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.dataset.a11yGlyph as GamepadGlyphPref;
          if (val) onUpdateA11y({ gamepadGlyph: val });
        });
      });
      container.querySelectorAll<HTMLButtonElement>('[data-a11y-bool]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.a11yBool as
            | 'showDamageNumbers'
            | 'reduceFlash'
            | 'colorblindMode'
            | 'assistMode';
          if (key === 'showDamageNumbers') onUpdateA11y({ showDamageNumbers: !a11y.showDamageNumbers });
          else if (key === 'reduceFlash') onUpdateA11y({ reduceFlash: !a11y.reduceFlash });
          else if (key === 'colorblindMode') onUpdateA11y({ colorblindMode: !a11y.colorblindMode });
          else if (key === 'assistMode') onUpdateA11y({ assistMode: !a11y.assistMode });
        });
      });
    }

    if (handlers.onRebindKey) {
      const onRebindKey = handlers.onRebindKey;
      container.querySelectorAll<HTMLButtonElement>('[data-rebind-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const action = btn.dataset.rebindAction as ActionId;
          if (!action || !ACTION_META[action]?.rebindable) return;
          clearActiveRebind();
          const prevText = btn.textContent ?? '';
          btn.classList.add('is-listening');
          btn.textContent = '请按键…';

          const onKey = (ev: KeyboardEvent): void => {
            ev.preventDefault();
            ev.stopPropagation();
            ev.stopImmediatePropagation();
            clearActiveRebind();
            if (ev.code === 'Escape') {
              btn.textContent = prevText;
              return;
            }
            onRebindKey(action, ev.code);
          };
          const cleanup = () => {
            btn.classList.remove('is-listening');
            window.removeEventListener('keydown', onKey, true);
          };
          activeRebindCleanup = cleanup;
          window.addEventListener('keydown', onKey, true);
        });
      });
    }

    if (handlers.onResetBindings) {
      container.querySelector('#settings-reset-keys')?.addEventListener('click', () => {
        clearActiveRebind();
        handlers.onResetBindings?.();
      });
    }

    if (handlers.onSwitchSlot) {
      const onSwitchSlot = handlers.onSwitchSlot;
      container.querySelectorAll<HTMLButtonElement>('[data-slot-switch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const slot = Number(btn.dataset.slotSwitch) as SaveSlotId;
          if (slot === 1 || slot === 2 || slot === 3) onSwitchSlot(slot);
        });
      });
    }

    if (handlers.onDeleteSlot) {
      const onDeleteSlot = handlers.onDeleteSlot;
      container.querySelectorAll<HTMLButtonElement>('[data-slot-delete]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const slot = Number(btn.dataset.slotDelete) as SaveSlotId;
          if (slot !== 1 && slot !== 2 && slot !== 3) return;
          if (btn.dataset.armed !== '1') {
            btn.dataset.armed = '1';
            btn.textContent = '确认清空?';
            return;
          }
          onDeleteSlot(slot);
        });
      });
    }

    if (handlers.onOpenSavesFolder) {
      container.querySelector('#settings-open-saves-dir')?.addEventListener('click', handlers.onOpenSavesFolder);
    }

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
    if (handlers.onOpenLegal) {
      container.querySelector('#settings-legal-btn')?.addEventListener('click', () => {
        clearActiveRebind();
        handlers.onOpenLegal?.();
      });
    }
  };

  renderTabContent();
}

export interface PauseHandlers {
  onResume: () => void;
  onSettings: () => void;
  onAbandon: () => void;
}

export function mountPauseModal(
  container: HTMLElement,
  info: {
    roomLabel: string;
    goldRetained: number;
    crystalsRetained: number;
    itemsCount: number;
    aspectName?: string | null;
    boonNames?: string[];
    controlsHint?: string;
  },
  handlers: PauseHandlers,
): void {
  const boonsHtml =
    info.boonNames && info.boonNames.length > 0
      ? info.boonNames.map((n) => `<span class="badge-pill" style="font-size:11px">${esc(n)}</span>`).join('')
      : '<span style="color:var(--text-secondary);font-size:11px">本局尚未获得祝福</span>';
  container.innerHTML = `
    <div class="modal-overlay" data-modal="pause">
      <div class="gothic-panel" style="width:480px;max-width:100%;padding:22px;display:flex;flex-direction:column;gap:12px;text-align:center">
        <div style="font-size:24px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">⏸ 已暂停</div>
        <div style="font-size:12px;color:var(--text-secondary)">${esc(info.roomLabel)}${info.aspectName ? ` · ⚒️ ${esc(info.aspectName)}` : ''}</div>
        <div style="text-align:left;background:rgba(16,13,25,0.82);border:1px solid #3c344f;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:6px;">
          <div style="font-size:11px;font-weight:800;color:#ffe6ab">本局祝福一览（${info.boonNames?.length ?? 0}）</div>
          <div style="display:flex;flex-wrap:wrap;gap:5px;max-height:76px;overflow-y:auto">${boonsHtml}</div>
          ${info.controlsHint ? `<div style="font-size:11px;color:#c9c1d9;border-top:1px solid rgba(255,255,255,0.08);padding-top:6px;margin-top:2px">🎮 ${esc(info.controlsHint)}</div>` : ''}
        </div>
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

export function mountLegalModal(
  container: HTMLElement,
  onClose: () => void,
): void {
  container.innerHTML = `
    <div class="modal-overlay" data-modal="legal">
      <div class="gothic-panel settings-panel" style="width:560px;text-align:left">
        <div class="settings-head">
          <div style="font-size:18px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">📜 隐私政策、用户协议与适龄提示</div>
          <button class="iron-btn" id="legal-close" type="button" data-back="1">关闭</button>
        </div>
        <div style="font-size:12px;color:#dcd4ea;line-height:1.65;display:flex;flex-direction:column;gap:10px;max-height:66vh;overflow-y:auto;padding-right:4px">
          <div style="background:rgba(28,22,42,0.85);border:1px solid #4e3f69;border-radius:8px;padding:10px">
            <strong style="color:#ffd87a">适龄提示（12+）与《健康游戏忠告》</strong><br/>
            本游戏适合 12 周岁及以上玩家体验。抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。
          </div>
          <div>
            <strong style="color:#ffe6ab">一、隐私保护声明（纯单机零收集）</strong><br/>
            1. 本游戏当前为纯单机离线版本，不收集任何个人身份信息、手机号、地理位置、通讯录或设备广告标识符。<br/>
            2. 当前版本未接入第三方广告或统计埋点 SDK；所有存档、键位偏好与设置仅保存于您的本地设备中。<br/>
            3. 您可随时在「设置 → 存档管理」导出存档码、清除或重置本地存档；卸载或清理浏览器缓存即可彻底删除。
          </div>
          <div>
            <strong style="color:#ffe6ab">二、用户协议与版权声明</strong><br/>
            1. 本游戏仅限个人非商业娱乐游玩；全部外观收藏均可通过通关成就与局内深渊残片免费解锁，不提供诱导消费或数值付费。<br/>
            2. 如未来版本上线联机、云存档或商城功能，将在启用前依法完成合规资质并再次弹窗明示征求您的同意。
          </div>
        </div>
      </div>
    </div>
  `;
  container.querySelector('#legal-close')?.addEventListener('click', onClose);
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
