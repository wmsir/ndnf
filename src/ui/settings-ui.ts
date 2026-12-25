import type { ClassId, QualitySetting, Rarity } from '../types.ts';
import { APP_VERSION, RARITY_META } from '../data/constants.ts';
import type { WindowMode } from '../platform/runtime.ts';
import type {
  AccessibilityConfig,
  GamepadGlyphPref,
  HudScaleLevel,
  IntensityLevel,
  TouchButtonScale,
  TouchOpacityLevel,
  UltBannerStyle,
} from '../platform/accessibility.ts';
import { enhanceModalA11y, wireTablistKeys } from './a11y-modal.ts';
import {
  ACTION_IDS,
  ACTION_META,
  GAMEPAD_ACTION_LABELS,
  formatKeyCode,
  getActionLabel,
  type ActionId,
  type GamepadGlyphStyle,
} from '../platform/input-bindings.ts';
import type { SaveSlotId, SaveSlotSummary } from '../platform/save-slots.ts';
import { getLocale, setLocale, t, type Locale } from '../platform/i18n.ts';
import {
  clearTelemetry,
  exportTelemetryJson,
  getTelemetrySummary,
  type TelemetrySummary,
} from '../platform/telemetry.ts';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function classLabel(cid: ClassId | null, loc: Locale): string {
  if (!cid) return t('settings.saves.empty', undefined, loc);
  return t(`class.${cid}`, undefined, loc);
}

const REBIND_IGNORED_CODES = new Set([
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'PrintScreen',
  'ContextMenu',
  'MetaLeft',
  'MetaRight',
  'Pause',
]);

let activeRebindCleanup: (() => void) | null = null;
type SettingsTabId = 'av' | 'a11y' | 'controls' | 'saves';
let activeSettingsTab: SettingsTabId = 'av';
let modalRenderSeq = 0;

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
  /** Active display locale (`zh-CN` / `en-US`). Defaults to `getLocale()`. */
  locale?: Locale;
  /** Optional pre-computed studio telemetry KPI summary for Tab 4. */
  telemetrySummary?: TelemetrySummary;
}

export interface SettingsHandlers {
  onQuality: (q: QualitySetting) => void;
  onVolumes: (bgm: number, sfx: number) => void;
  onToggleAudioMode: () => void;
  onToggleHaptics: () => void;
  onLocaleChange?: (locale: Locale) => void;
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
  onExportTelemetry?: () => string;
  onClearTelemetry?: () => void;
  onOpenLegal?: () => void;
  onClose: () => void;
}

export function mountSettingsModal(
  container: HTMLElement,
  view: SettingsView,
  handlers: SettingsHandlers,
): void {
  clearActiveRebind();

  modalRenderSeq += 1;
  const myToken = String(modalRenderSeq);
  container.dataset.settingsToken = myToken;

  let currentLoc: Locale = view.locale ?? getLocale();
  let telemetryClearedLocally = false;

  const renderTabContent = (): void => {
    clearActiveRebind();
    const loc = currentLoc;
    const tr = (key: string, params?: Record<string, string | number>) => t(key, params, loc);
    const a11y = view.accessibility;
    const glyphStyle: GamepadGlyphStyle = view.gamepadGlyphStyle ?? 'xbox';
    const summary: TelemetrySummary =
      view.telemetrySummary && !telemetryClearedLocally
        ? view.telemetrySummary
        : getTelemetrySummary();

    const qBtn = (q: QualitySetting, label: string) =>
      `<button class="diff-btn ${view.quality === q ? 'active' : ''}" data-quality="${q}" type="button" style="flex:1;padding:8px">${esc(label)}</button>`;

    const intensityGroup = (
      attr: string,
      current: IntensityLevel,
      labels: [string, string, string],
    ) => {
      const vals: IntensityLevel[] = [0, 0.5, 1];
      return vals
        .map(
          (v, idx) =>
            `<button class="diff-btn ${current === v ? 'active' : ''}" data-a11y-num="${attr}" data-val="${v}" type="button">${esc(labels[idx])}</button>`,
        )
        .join('');
    };

    const languageSection = `
      <section class="settings-section" data-section="language">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <div style="flex:1;min-width:160px">
            <div class="settings-label">${esc(tr('settings.language.label'))}</div>
            <div class="settings-hint" style="margin-top:2px">${esc(tr('settings.language.hint'))}</div>
          </div>
          <div class="settings-seg-row" style="min-width:184px;flex:0 0 auto">
            <button class="diff-btn ${loc === 'zh-CN' ? 'active' : ''}" data-locale="zh-CN" type="button">${esc(tr('settings.language.zh'))}</button>
            <button class="diff-btn ${loc === 'en-US' ? 'active' : ''}" data-locale="en-US" type="button">${esc(tr('settings.language.en'))}</button>
          </div>
        </div>
      </section>
    `;

    const displaySection =
      view.windowMode !== undefined && handlers.onWindowMode
        ? `
          <section class="settings-section">
            <div class="settings-label">${esc(tr('settings.display.modeLabel'))}</div>
            <div class="settings-seg-row">
              <button class="diff-btn ${view.windowMode === 'windowed' ? 'active' : ''}" data-window-mode="windowed" type="button">${esc(tr('settings.display.windowed'))}</button>
              <button class="diff-btn ${view.windowMode === 'borderless' ? 'active' : ''}" data-window-mode="borderless" type="button">${esc(tr('settings.display.borderless'))}</button>
              <button class="diff-btn ${view.windowMode === 'fullscreen' ? 'active' : ''}" data-window-mode="fullscreen" type="button">${esc(tr('settings.display.fullscreen'))}</button>
            </div>
          </section>`
        : view.fullscreen !== undefined && handlers.onToggleFullscreen
          ? `
          <section class="settings-section">
            <div class="settings-label">${esc(tr('settings.display.simpleLabel'))}</div>
            <button class="audio-toggle-btn" id="settings-fullscreen" type="button">
              ${esc(view.fullscreen ? tr('settings.display.toggleFsOn') : tr('settings.display.toggleFsOff'))}
            </button>
          </section>`
          : '';

    const currentModeText =
      view.quality === 'auto'
        ? tr('settings.quality.currentSuffix', {
            mode: view.effectiveLow
              ? tr('settings.quality.effectiveLow')
              : tr('settings.quality.effectiveHigh'),
          })
        : '';

    const avTabHtml = `
      ${languageSection}

      <section class="settings-section">
        <div class="settings-label">${esc(tr('settings.quality.label'))}</div>
        <div style="display:flex;gap:8px">
          ${qBtn('auto', tr('settings.quality.auto'))}
          ${qBtn('high', tr('settings.quality.high'))}
          ${qBtn('low', tr('settings.quality.low'))}
        </div>
        <div class="settings-hint">
          ${esc(tr(view.isDesktop ? 'settings.quality.hintDesktop' : 'settings.quality.hintMobile', { current: currentModeText }))}
        </div>
      </section>

      ${displaySection}

      <section class="settings-section">
        <div class="settings-label">${esc(tr('settings.audio.label'))}</div>
        <label class="settings-slider">${esc(tr('settings.audio.bgm'))} <input type="range" min="0" max="100" step="5" id="settings-bgm" value="${Math.round(view.bgmVolume * 100)}" /></label>
        <label class="settings-slider">${esc(tr('settings.audio.sfx'))} <input type="range" min="0" max="100" step="5" id="settings-sfx" value="${Math.round(view.sfxVolume * 100)}" /></label>
        <div class="settings-toggle-grid">
          <button class="audio-toggle-btn ${view.audioMode === 'synth' ? 'is-synth' : ''}" id="settings-audio-mode" type="button">
            ${esc(view.audioMode === 'flow' ? tr('settings.audio.modeFlow') : tr('settings.audio.modeSynth'))}
          </button>
          <button class="audio-toggle-btn" id="settings-haptics" type="button">
            ${esc(view.haptics ? tr('settings.audio.hapticsOn') : tr('settings.audio.hapticsOff'))}
          </button>
        </div>
      </section>
    `;

    const a11ySection =
      a11y && handlers.onUpdateAccessibility
        ? `
          <section class="settings-section">
            <div class="settings-label">${esc(tr('settings.a11y.label'))}</div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              <div>
                <div class="settings-hint" style="margin-bottom:4px">${esc(tr('settings.a11y.screenShake'))}</div>
                <div class="settings-seg-row" data-seg-cols="3">${intensityGroup('screenShake', a11y.screenShake, [tr('settings.a11y.off'), tr('settings.a11y.mild'), tr('settings.a11y.full')])}</div>
              </div>
              <div>
                <div class="settings-hint" style="margin-bottom:4px">${esc(tr('settings.a11y.hitstop'))}</div>
                <div class="settings-seg-row" data-seg-cols="3">${intensityGroup('hitstop', a11y.hitstop, [tr('settings.a11y.off'), tr('settings.a11y.light'), tr('settings.a11y.full')])}</div>
              </div>
              <div>
                <div class="settings-hint" style="margin-bottom:4px">${esc(tr('settings.a11y.rumble'))}</div>
                <div class="settings-seg-row" data-seg-cols="3">${intensityGroup('gamepadRumble', a11y.gamepadRumble, [tr('settings.a11y.off'), tr('settings.a11y.mild'), tr('settings.a11y.full')])}</div>
              </div>
              <div>
                <div class="settings-hint" style="margin-bottom:4px">${esc(tr('settings.a11y.hudScale'))}</div>
                <div class="settings-seg-row" data-seg-cols="5">
                  ${([1, 1.15, 1.25, 1.4, 1.5] as HudScaleLevel[])
                    .map(
                      (sc) =>
                        `<button class="diff-btn ${a11y.hudScale === sc ? 'active' : ''}" data-a11y-hud="${sc}" type="button">${Math.round(sc * 100)}%</button>`,
                    )
                    .join('')}
                </div>
              </div>
              <div>
                <div class="settings-hint" style="margin-bottom:4px">${esc(tr('settings.a11y.glyph'))}</div>
                <div class="settings-seg-row">
                  ${(
                    [
                      ['auto', tr('settings.a11y.glyphAuto')],
                      ['xbox', 'Xbox'],
                      ['playstation', 'DualSense'],
                      ['steamdeck', 'Steam Deck'],
                    ] as Array<[GamepadGlyphPref, string]>
                  )
                    .map(
                      ([pref, label]) =>
                        `<button class="diff-btn ${a11y.gamepadGlyph === pref ? 'active' : ''}" data-a11y-glyph="${pref}" type="button">${esc(label)}</button>`,
                    )
                    .join('')}
                </div>
              </div>
              <div>
                <div class="settings-hint" style="margin-bottom:4px">${esc(tr('settings.a11y.ultBanner'))}</div>
                <div class="settings-seg-row" data-seg-cols="3">
                  ${(
                    [
                      ['auto', tr('settings.a11y.ultAuto')],
                      ['compact', tr('settings.a11y.ultCompact')],
                      ['off', tr('settings.a11y.ultOff')],
                    ] as Array<[UltBannerStyle, string]>
                  )
                    .map(
                      ([mode, label]) =>
                        `<button class="diff-btn ${a11y.ultBannerStyle === mode ? 'active' : ''}" data-a11y-ult="${mode}" type="button">${esc(label)}</button>`,
                    )
                    .join('')}
                </div>
              </div>
              <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:8px;display:flex;flex-direction:column;gap:8px;">
                <div class="settings-label" style="font-size:12.5px">${esc(tr('settings.a11y.touchLabel'))}</div>
                <div>
                  <div class="settings-hint" style="margin-bottom:4px">${esc(tr('settings.a11y.touchScale'))}</div>
                  <div class="settings-seg-row" data-seg-cols="3">
                    ${(
                      [
                        [0.9, tr('settings.a11y.touchScaleCompact')],
                        [1, tr('settings.a11y.touchScaleStandard')],
                        [1.12, tr('settings.a11y.touchScaleLarge')],
                      ] as Array<[TouchButtonScale, string]>
                    )
                      .map(
                        ([sc, label]) =>
                          `<button class="diff-btn ${a11y.touchButtonScale === sc ? 'active' : ''}" data-a11y-touch-scale="${sc}" type="button">${esc(label)}</button>`,
                      )
                      .join('')}
                  </div>
                </div>
                <div>
                  <div class="settings-hint" style="margin-bottom:4px">${esc(tr('settings.a11y.touchOpacity'))}</div>
                  <div class="settings-seg-row" data-seg-cols="3">
                    ${(
                      [
                        [0.55, tr('settings.a11y.touchOpacity55')],
                        [0.75, tr('settings.a11y.touchOpacity75')],
                        [1, tr('settings.a11y.touchOpacity100')],
                      ] as Array<[TouchOpacityLevel, string]>
                    )
                      .map(
                        ([op, label]) =>
                          `<button class="diff-btn ${a11y.touchOpacity === op ? 'active' : ''}" data-a11y-touch-opacity="${op}" type="button">${esc(label)}</button>`,
                      )
                      .join('')}
                  </div>
                </div>
                <button class="audio-toggle-btn ${a11y.leftHandedTouch ? 'is-synth' : ''}" data-a11y-bool="leftHandedTouch" type="button" title="${esc(tr('settings.a11y.leftHandedTip'))}">
                  ${esc(a11y.leftHandedTouch ? tr('settings.a11y.leftHandedOn') : tr('settings.a11y.leftHandedOff'))}
                </button>
              </div>
              <div class="settings-toggle-grid">
                <button class="audio-toggle-btn ${a11y.showDamageNumbers ? '' : 'is-synth'}" data-a11y-bool="showDamageNumbers" type="button">
                  ${esc(a11y.showDamageNumbers ? tr('settings.a11y.dmgOn') : tr('settings.a11y.dmgOff'))}
                </button>
                <button class="audio-toggle-btn ${a11y.reduceFlash ? 'is-synth' : ''}" data-a11y-bool="reduceFlash" type="button">
                  ${esc(a11y.reduceFlash ? tr('settings.a11y.flashOn') : tr('settings.a11y.flashOff'))}
                </button>
                <button class="audio-toggle-btn ${a11y.colorblindMode ? 'is-synth' : ''}" data-a11y-bool="colorblindMode" type="button">
                  ${esc(a11y.colorblindMode ? tr('settings.a11y.cbOn') : tr('settings.a11y.cbOff'))}
                </button>
                <button class="audio-toggle-btn ${a11y.assistMode ? 'is-synth' : ''}" data-a11y-bool="assistMode" type="button" title="${esc(tr('settings.a11y.assistTip'))}">
                  ${esc(a11y.assistMode ? tr('settings.a11y.assistOn') : tr('settings.a11y.assistOff'))}
                </button>
                <button class="audio-toggle-btn ${a11y.minimalCombatPrompts ? 'is-synth' : ''}" data-a11y-bool="minimalCombatPrompts" type="button" title="${esc(tr('settings.a11y.minimalPromptsTip'))}">
                  ${esc(a11y.minimalCombatPrompts ? tr('settings.a11y.minimalPromptsOn') : tr('settings.a11y.minimalPromptsOff'))}
                </button>
                <button class="audio-toggle-btn ${a11y.showPerfHud ? 'is-synth' : ''}" data-a11y-bool="showPerfHud" type="button" title="${esc(tr('settings.a11y.perfHudTip'))}">
                  ${esc(a11y.showPerfHud ? tr('settings.a11y.perfHudOn') : tr('settings.a11y.perfHudOff'))}
                </button>
              </div>
            </div>
          </section>`
        : '';

    const keybindSection =
      view.keyBindings && handlers.onRebindKey
        ? `
          <section class="settings-section">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <div class="settings-label">${esc(tr('settings.controls.label'))}</div>
              ${handlers.onResetBindings ? `<button class="iron-btn" id="settings-reset-keys" type="button" style="padding:3px 9px;font-size:11px">${esc(tr('settings.controls.reset'))}</button>` : ''}
            </div>
            <div class="settings-hint">${esc(tr('settings.controls.hint'))}</div>
            <div class="settings-keybind-list">
              ${ACTION_IDS.map((action) => {
                const meta = ACTION_META[action];
                const actionLabel = getActionLabel(action, loc);
                const codes = view.keyBindings?.[action] ?? [];
                const primaryLabel = codes.length > 0 ? formatKeyCode(codes[0]) : '-';
                const allKeysLabel = codes.map(formatKeyCode).join(' / ');
                const gpLabel = GAMEPAD_ACTION_LABELS[glyphStyle][action];
                const tipBase = meta.rebindable ? tr('settings.controls.rebindTip') : tr('settings.controls.reservedTip');
                const btnTip = allKeysLabel ? `${allKeysLabel} · ${tipBase}` : tipBase;
                return `
                  <div class="keybind-row">
                    <span class="keybind-row-label" title="${esc(actionLabel)}">${esc(actionLabel)}</span>
                    <div class="keybind-row-actions">
                      <span class="keybind-gp-badge" title="${esc(tr('settings.controls.gamepadTip'))}">${esc(gpLabel)}</span>
                      <button
                        class="iron-btn keybind-btn"
                        data-rebind-action="${action}"
                        type="button"
                        ${meta.rebindable ? '' : 'disabled'}
                        title="${esc(btnTip)}"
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
              <div class="settings-label">${esc(tr('settings.saves.slotsLabel'))}</div>
              ${view.canOpenSavesFolder && handlers.onOpenSavesFolder ? `<button class="iron-btn" id="settings-open-saves-dir" type="button" style="padding:4px 10px;font-size:11px">${esc(tr('settings.saves.openFolder'))}</button>` : ''}
            </div>
            <div class="save-slots-grid">
              ${view.saveSlots
                .map((s) => {
                  const clsName = classLabel(s.selectedClass, loc);
                  const metaText = s.empty
                    ? esc(tr('settings.saves.emptyHint'))
                    : s.corrupted
                      ? esc(tr('settings.saves.corrupted'))
                      : `${esc(tr('settings.saves.slotMetaLine1', { cls: clsName, clears: s.runsCleared }))}<br/>${esc(tr('settings.saves.slotMetaLine2', { gold: s.gold, crystals: s.abyssCrystals }))}${s.hasActiveRun ? ` · <span style="color:#8effb5">${esc(tr('settings.saves.inProgress'))}</span>` : ''}`;
                  return `
                    <div class="save-slot-card ${s.isActive ? 'is-active' : ''}">
                      <div class="save-slot-head">
                        <span>${esc(tr('settings.saves.slotTitle', { slot: s.slot }))}</span>
                        ${s.isActive ? `<span class="badge-pill" style="font-size:9px;padding:0 5px;border-color:#ffd35c;color:#ffe6ab">${esc(tr('settings.saves.activeBadge'))}</span>` : ''}
                      </div>
                      <div class="save-slot-meta">${metaText}</div>
                      <div class="save-slot-actions">
                        <button class="bronze-btn ${s.isActive ? '' : 'primary'}" data-slot-switch="${s.slot}" ${s.isActive ? 'disabled' : ''} type="button">${esc(s.isActive ? tr('settings.saves.inUse') : tr('settings.saves.switch'))}</button>
                        ${!s.empty && handlers.onDeleteSlot ? `<button class="iron-btn" data-slot-delete="${s.slot}" style="color:#ff8ea0" type="button">${esc(tr('settings.saves.clear'))}</button>` : ''}
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </section>`
        : '';

    const telemetrySection = `
      <section class="settings-section" data-section="telemetry">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <div class="settings-label">${esc(tr('settings.telemetry.title'))}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="bronze-btn" id="settings-telemetry-export" type="button" style="padding:4px 10px;font-size:11px">${esc(tr('settings.telemetry.exportBtn'))}</button>
            <button class="iron-btn" id="settings-telemetry-clear" type="button" style="padding:4px 9px;font-size:11px;color:#ffb4c0">${esc(tr('settings.telemetry.clearBtn'))}</button>
          </div>
        </div>
        <div class="settings-hint">${esc(tr('settings.telemetry.hint'))}</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:6px">
          <div data-telemetry-metric="sessions" style="background:rgba(16,13,26,0.78);border:1px solid #3c344f;border-radius:6px;padding:6px 8px">
            <div style="font-size:10px;color:#b8aecb">${esc(tr('settings.telemetry.sessions'))}</div>
            <div style="font-size:14px;font-weight:800;color:#ffe6ab">${summary.totalSessions}</div>
          </div>
          <div data-telemetry-metric="runs" style="background:rgba(16,13,26,0.78);border:1px solid #3c344f;border-radius:6px;padding:6px 8px">
            <div style="font-size:10px;color:#b8aecb">${esc(tr('settings.telemetry.runs'))}</div>
            <div style="font-size:14px;font-weight:800;color:#8ee7ff">${summary.totalRuns}</div>
          </div>
          <div data-telemetry-metric="clearRate" style="background:rgba(16,13,26,0.78);border:1px solid #3c344f;border-radius:6px;padding:6px 8px">
            <div style="font-size:10px;color:#b8aecb">${esc(tr('settings.telemetry.clearRate'))}</div>
            <div style="font-size:14px;font-weight:800;color:#9df5b6">${summary.clearRatePct}%</div>
          </div>
          <div data-telemetry-metric="storeViews" style="background:rgba(16,13,26,0.78);border:1px solid #3c344f;border-radius:6px;padding:6px 8px">
            <div style="font-size:10px;color:#b8aecb">${esc(tr('settings.telemetry.storeViews'))}</div>
            <div style="font-size:14px;font-weight:800;color:#d6a9ff">${summary.storeViews}</div>
          </div>
        </div>
        <textarea class="code-input ui-hidden" id="settings-telemetry-json-box" rows="3" readonly aria-label="${esc(tr('settings.telemetry.title'))}"></textarea>
      </section>
    `;

    const savesTabHtml = view.allowSaveTransfer
      ? `
        ${saveSlotsSection}
        <section class="settings-section">
          <div class="settings-label">${esc(tr('settings.saves.transferLabel'))}</div>
          <div class="settings-hint">
            ${esc(view.saveLocationHint ?? tr(view.isDesktop ? 'settings.saves.hintDesktop' : 'settings.saves.hintWeb'))}
            ${view.storagePersisted === false && !view.isDesktop ? `<br/><span style="color:#ffb86b">${esc(tr('settings.saves.persistWarn'))}</span>` : ''}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="bronze-btn" id="settings-export" type="button">${esc(tr('settings.saves.exportBtn'))}</button>
            <button class="iron-btn" id="settings-copy" type="button" disabled>${esc(tr('settings.saves.copyBtn'))}</button>
            ${view.canOpenSavesFolder && handlers.onOpenSavesFolder && (!view.saveSlots || view.saveSlots.length === 0) ? `<button class="iron-btn" id="settings-open-saves-dir" type="button">${esc(tr('settings.saves.openFolder'))}</button>` : ''}
          </div>
          <textarea class="code-input" id="settings-export-box" rows="2" readonly aria-label="${esc(tr('settings.saves.exportPlaceholder'))}" placeholder="${esc(tr('settings.saves.exportPlaceholder'))}"></textarea>
          <textarea class="code-input" id="settings-import-box" rows="2" aria-label="${esc(tr('settings.saves.importPlaceholder'))}" placeholder="${esc(tr('settings.saves.importPlaceholder'))}"></textarea>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="iron-btn" id="settings-import" type="button">${esc(tr('settings.saves.importBtn'))}</button>
            ${handlers.onOpenLegal ? `<button class="iron-btn" id="settings-legal-btn" type="button">${esc(tr('settings.saves.legalBtn'))}</button>` : ''}
          </div>
        </section>
        ${telemetrySection}
      `
      : `
        <section class="settings-section">
          <div class="settings-label">${esc(tr('settings.saves.inRunLabel'))}</div>
          <div class="settings-hint">${esc(tr('settings.saves.inRunHint'))}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${view.canOpenSavesFolder && handlers.onOpenSavesFolder ? `<button class="iron-btn" id="settings-open-saves-dir" type="button">${esc(tr('settings.saves.openLocalFolder'))}</button>` : ''}
            ${handlers.onOpenLegal ? `<button class="iron-btn" id="settings-legal-btn" type="button">${esc(tr('settings.saves.legalBtn'))}</button>` : ''}
          </div>
        </section>
        ${telemetrySection}
      `;

    const tabDefs: Array<{ id: SettingsTabId; label: string; body: string }> = [
      { id: 'av', label: tr('settings.tab.av'), body: avTabHtml },
      {
        id: 'a11y',
        label: tr('settings.tab.a11y'),
        body:
          a11ySection ||
          `<section class="settings-section"><div class="settings-hint">${esc(tr('settings.a11y.fallback'))}</div></section>`,
      },
      {
        id: 'controls',
        label: tr('settings.tab.controls'),
        body:
          keybindSection ||
          `<section class="settings-section"><div class="settings-hint">${esc(tr('settings.controls.fallback'))}</div></section>`,
      },
      { id: 'saves', label: tr('settings.tab.saves'), body: savesTabHtml },
    ];

    const activeDef = tabDefs.find((tab) => tab.id === activeSettingsTab) ?? tabDefs[0];
    container.innerHTML = `
      <div class="modal-overlay" data-modal="settings">
        <div class="gothic-panel settings-panel">
          <div class="settings-head">
            <div style="display:flex;align-items:center;gap:10px;font-size:20px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">
              <span>${esc(tr('settings.title'))}</span>
              <span class="badge-pill" style="font-size:12px;font-weight:700">v${esc(APP_VERSION)}</span>
            </div>
            <button class="iron-btn" id="settings-close" type="button" data-back="1">${esc(tr('settings.close'))}</button>
          </div>

          <div class="hub-nav settings-tabs" role="tablist">
            ${tabDefs
              .map(
                (tab) =>
                  `<button class="hub-tab-btn settings-tab-btn ${tab.id === activeDef.id ? 'active' : ''}" data-settings-tab="${tab.id}" type="button" role="tab" aria-selected="${tab.id === activeDef.id ? 'true' : 'false'}">${esc(tab.label)}</button>`,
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
          container.querySelector<HTMLButtonElement>(`[data-settings-tab="${nextTab}"]`)?.focus();
        }
      });
    });
    wireTablistKeys(container.querySelector<HTMLElement>('.settings-tabs'));

    wireCurrentTab(loc);
    enhanceModalA11y(container, {
      onEscape: () => {
        clearActiveRebind();
        handlers.onClose();
      },
    });
  };

  const wireCurrentTab = (loc: Locale): void => {
    const tr = (key: string, params?: Record<string, string | number>) => t(key, params, loc);
    const a11y = view.accessibility;

    container.querySelector('#settings-close')?.addEventListener('click', () => {
      clearActiveRebind();
      handlers.onClose();
    });

    container.querySelectorAll<HTMLButtonElement>('[data-locale]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.locale as Locale;
        if (next !== 'zh-CN' && next !== 'en-US') return;
        if (next === currentLoc && getLocale() === next) return;
        currentLoc = setLocale(next);
        handlers.onLocaleChange?.(currentLoc);
        if (container.dataset.settingsToken === myToken) {
          renderTabContent();
        }
      });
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
      container.querySelectorAll<HTMLButtonElement>('[data-a11y-ult]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.dataset.a11yUlt as UltBannerStyle;
          if (val === 'auto' || val === 'compact' || val === 'off') {
            onUpdateA11y({ ultBannerStyle: val });
          }
        });
      });
      container.querySelectorAll<HTMLButtonElement>('[data-a11y-touch-scale]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = Number(btn.dataset.a11yTouchScale) as TouchButtonScale;
          if (val === 0.9 || val === 1 || val === 1.12) {
            onUpdateA11y({ touchButtonScale: val });
          }
        });
      });
      container.querySelectorAll<HTMLButtonElement>('[data-a11y-touch-opacity]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = Number(btn.dataset.a11yTouchOpacity) as TouchOpacityLevel;
          if (val === 0.55 || val === 0.75 || val === 1) {
            onUpdateA11y({ touchOpacity: val });
          }
        });
      });
      container.querySelectorAll<HTMLButtonElement>('[data-a11y-bool]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.a11yBool as
            | 'showDamageNumbers'
            | 'reduceFlash'
            | 'colorblindMode'
            | 'assistMode'
            | 'minimalCombatPrompts'
            | 'leftHandedTouch'
            | 'showPerfHud';
          if (key === 'showDamageNumbers') onUpdateA11y({ showDamageNumbers: !a11y.showDamageNumbers });
          else if (key === 'reduceFlash') onUpdateA11y({ reduceFlash: !a11y.reduceFlash });
          else if (key === 'colorblindMode') onUpdateA11y({ colorblindMode: !a11y.colorblindMode });
          else if (key === 'assistMode') onUpdateA11y({ assistMode: !a11y.assistMode });
          else if (key === 'minimalCombatPrompts') {
            onUpdateA11y({ minimalCombatPrompts: !a11y.minimalCombatPrompts });
          } else if (key === 'leftHandedTouch') {
            onUpdateA11y({ leftHandedTouch: !a11y.leftHandedTouch });
          } else if (key === 'showPerfHud') onUpdateA11y({ showPerfHud: !a11y.showPerfHud });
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
          btn.textContent = tr('settings.controls.listening');

          const onKey = (ev: KeyboardEvent): void => {
            ev.preventDefault();
            ev.stopPropagation();
            ev.stopImmediatePropagation();
            if (REBIND_IGNORED_CODES.has(ev.code)) return;
            clearActiveRebind();
            if (ev.code === 'Escape') {
              btn.textContent = prevText;
              return;
            }
            onRebindKey(action, ev.code);
          };
          const onOutsidePointer = (ev: PointerEvent): void => {
            if (ev.target === btn) return;
            clearActiveRebind();
            btn.textContent = prevText;
          };
          const cleanup = () => {
            btn.classList.remove('is-listening');
            window.removeEventListener('keydown', onKey, true);
            window.removeEventListener('pointerdown', onOutsidePointer, true);
          };
          activeRebindCleanup = cleanup;
          window.addEventListener('keydown', onKey, true);
          window.addEventListener('pointerdown', onOutsidePointer, true);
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
            btn.textContent = tr('settings.saves.confirmClear');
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
        copyBtn.textContent = tr('settings.saves.copiedBtn');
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

    const telemetryExportBtn = container.querySelector<HTMLButtonElement>('#settings-telemetry-export');
    const telemetryJsonBox = container.querySelector<HTMLTextAreaElement>('#settings-telemetry-json-box');
    telemetryExportBtn?.addEventListener('click', () => {
      const json = (handlers.onExportTelemetry ?? exportTelemetryJson)();
      if (telemetryJsonBox) {
        telemetryJsonBox.value = json;
        telemetryJsonBox.classList.remove('ui-hidden');
      }
      let downloaded = false;
      try {
        if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `abyss-covenant-telemetry-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          downloaded = true;
        }
      } catch {
        downloaded = false;
      }
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(json).catch(() => undefined);
      }
      telemetryExportBtn.textContent = downloaded
        ? tr('settings.telemetry.exportedBtn')
        : tr('settings.telemetry.copiedBtn');
    });

    const telemetryClearBtn = container.querySelector<HTMLButtonElement>('#settings-telemetry-clear');
    telemetryClearBtn?.addEventListener('click', () => {
      if (telemetryClearBtn.dataset.armed !== '1') {
        telemetryClearBtn.dataset.armed = '1';
        telemetryClearBtn.textContent = tr('settings.telemetry.confirmClear');
        return;
      }
      (handlers.onClearTelemetry ?? clearTelemetry)();
      telemetryClearedLocally = true;
      renderTabContent();
    });
  };

  renderTabContent();
}

export interface PauseHandlers {
  onResume: () => void;
  onSettings: () => void;
  onAbandon: () => void;
}

export interface PauseModalInfo {
  roomLabel: string;
  goldRetained: number;
  crystalsRetained: number;
  itemsCount: number;
  aspectName?: string | null;
  boonNames?: string[];
  controlsHint?: string;
  isTouchMode?: boolean;
  isTraining?: boolean;
  heroStats?: {
    hp: number;
    maxHp: number;
    atk: number;
    critPct: number;
    spdPct: number;
    drPct?: number;
    className?: string;
  };
  duoNames?: string[];
  relics?: Array<{ name: string; icon: string; desc: string; curseDesc: string; rarity: string }>;
  equippedItems?: Array<{ name: string; slot: string; rarity: string; enhanceLevel: number; setName?: string }>;
  activeSets?: Array<{ name: string; count: number; desc: string }>;
  covenantHeat?: number;
  covenantNames?: string[];
  mutators?: Array<{ icon: string; name: string; desc: string; color: string }>;
}

export function mountPauseModal(
  container: HTMLElement,
  info: PauseModalInfo,
  handlers: PauseHandlers,
): void {
  const loc = getLocale();
  const tr = (key: string, params?: Record<string, string | number>) => t(key, params, loc);

  const duos = info.duoNames ?? [];
  const boons = info.boonNames ?? [];
  const relics = info.relics ?? [];
  const equipped = info.equippedItems ?? [];
  const sets = info.activeSets ?? [];
  const mutators = info.mutators ?? [];
  const covenants = info.covenantNames ?? [];

  const statsHtml = info.heroStats
    ? `
      <div class="pause-section">
        <div class="pause-section-title">${esc(info.heroStats.className ? `${info.heroStats.className} · ${tr('pause.stats')}` : tr('pause.stats'))}</div>
        <div class="pause-stat-grid">
          <div class="pause-stat-item"><span class="pause-stat-lbl">${esc(tr('pause.statHp'))}</span><span class="pause-stat-val">${Math.round(info.heroStats.hp)}/${Math.round(info.heroStats.maxHp)}</span></div>
          <div class="pause-stat-item"><span class="pause-stat-lbl">${esc(tr('pause.statAtk'))}</span><span class="pause-stat-val">${Math.round(info.heroStats.atk)}</span></div>
          <div class="pause-stat-item"><span class="pause-stat-lbl">${esc(tr('pause.statCrit'))}</span><span class="pause-stat-val">${Math.round(info.heroStats.critPct)}%</span></div>
          <div class="pause-stat-item"><span class="pause-stat-lbl">${esc(tr('pause.statSpd'))}</span><span class="pause-stat-val">${Math.round(info.heroStats.spdPct)}%</span></div>
          ${info.heroStats.drPct && info.heroStats.drPct > 0 ? `<div class="pause-stat-item" style="grid-column:1 / -1"><span class="pause-stat-lbl">${esc(tr('pause.statDr'))}</span><span class="pause-stat-val">${Math.round(info.heroStats.drPct)}%</span></div>` : ''}
        </div>
      </div>`
    : '';

  const boonsHtml =
    duos.length > 0 || boons.length > 0
      ? [
          ...duos.map((d) => `<span class="badge-pill pause-pill-duo" style="font-size:11px">✦ ${esc(d)}</span>`),
          ...boons.map((n) => `<span class="badge-pill" style="font-size:11px">${esc(n)}</span>`),
        ].join('')
      : `<span style="color:var(--text-secondary);font-size:11px">${esc(tr('pause.noBoons'))}</span>`;

  const relicsSectionHtml =
    relics.length > 0
      ? `
        <div class="pause-section">
          <div class="pause-section-title">${esc(tr('pause.relics', { count: relics.length }))}</div>
          <div class="pause-relic-list">
            ${relics
              .map(
                (r) => `
                  <div class="pause-relic-row">
                    <div><strong>${esc(r.icon)} ${esc(r.name)}</strong></div>
                    <div class="pause-relic-buff">+ ${esc(r.desc)}</div>
                    ${r.curseDesc ? `<div class="pause-relic-curse">− ${esc(r.curseDesc)}</div>` : ''}
                  </div>`,
              )
              .join('')}
          </div>
        </div>`
      : '';

  const formatEquipSlot = (slot: string): string => {
    const key = slot.toLowerCase();
    if (key === 'weapon' || key === 'armor' || key === 'accessory') {
      return tr(`hub.slot.${key}`);
    }
    return slot;
  };

  const gearSectionHtml =
    equipped.length > 0 || sets.length > 0
      ? `
        <div class="pause-section">
          <div class="pause-section-title">${esc(tr('pause.gear'))}${sets.length > 0 ? ` · ${esc(tr('pause.sets'))}` : ''}</div>
          ${
            sets.length > 0
              ? `<div class="pause-pill-row">${sets
                  .map(
                    (s) =>
                      `<span class="badge-pill pause-pill-duo" style="font-size:10.5px" title="${esc(s.desc)}">${esc(s.name)} (${s.count}) · ${esc(s.desc)}</span>`,
                  )
                  .join('')}</div>`
              : ''
          }
          <div class="pause-gear-list">
            ${equipped
              .map((it) => {
                const col = RARITY_META[it.rarity as Rarity]?.color ?? '#e5ddf4';
                return `<div class="pause-gear-row"><span style="color:${col};font-weight:800">+${it.enhanceLevel} ${esc(it.name)}</span><span style="color:var(--text-secondary);font-size:10.5px">${esc(formatEquipSlot(it.slot))}${it.setName ? ` · ${esc(it.setName)}` : ''}</span></div>`;
              })
              .join('')}
          </div>
        </div>`
      : '';

  const modifiersSectionHtml =
    (info.covenantHeat ?? 0) > 0 || mutators.length > 0
      ? `
        <div class="pause-section">
          <div class="pause-section-title">${esc(tr('pause.mutators'))}${(info.covenantHeat ?? 0) > 0 ? ` · ${esc(tr('pause.covenantHeat', { heat: info.covenantHeat ?? 0 }))}` : ''}</div>
          <div class="pause-pill-row">
            ${covenants.map((c) => `<span class="badge-pill" style="font-size:10.5px;border-color:#ff7a3d;color:#ffc6a0">🔥 ${esc(c)}</span>`).join('')}
            ${mutators.map((m) => `<span class="badge-pill" style="font-size:10.5px;border-color:${esc(m.color)};color:#f5ebff" title="${esc(m.desc)}">${esc(m.icon)} ${esc(m.name)}</span>`).join('')}
          </div>
        </div>`
      : '';

  const controlsLine = info.isTouchMode
    ? tr('pause.controlsTouch')
    : info.controlsHint || tr('pause.controlsKb');

  const abandonLabel = info.isTraining ? tr('pause.exitTraining') : tr('pause.abandon');

  container.innerHTML = `
    <div class="modal-overlay" data-modal="pause">
      <div class="gothic-panel pause-modal-panel">
        <div class="pause-modal-head">
          <div class="pause-modal-title">${esc(tr('pause.title'))}</div>
          <div class="pause-modal-sub">${esc(info.roomLabel)}${info.aspectName ? ` · ⚒️ ${esc(info.aspectName)}` : ''}</div>
        </div>
        <div class="pause-modal-grid">
          <div class="pause-left-col">
            ${statsHtml}
            <div class="pause-actions-col">
              <button class="bronze-btn primary" id="pause-resume" type="button" data-back="1">${esc(tr('pause.resume'))}</button>
              <button class="iron-btn" id="pause-settings" type="button">${esc(tr('pause.settings'))}</button>
              <button class="iron-btn" id="pause-abandon" type="button" style="color:#ff8ea0">${esc(abandonLabel)}</button>
            </div>
            <div id="pause-confirm" class="pause-confirm-box ui-hidden">
              ${esc(tr('pause.abandonWarn', { gold: info.goldRetained, crystals: info.crystalsRetained, items: info.itemsCount }))}
              <div style="display:flex;gap:8px;justify-content:center;margin-top:8px">
                <button class="bronze-btn" id="pause-abandon-yes" type="button">${esc(tr('pause.abandonConfirm'))}</button>
                <button class="iron-btn" id="pause-abandon-no" type="button" data-back="2">${esc(tr('pause.abandonCancel'))}</button>
              </div>
            </div>
          </div>
          <div class="pause-inspector-scroll">
            <div class="pause-section">
              <div class="pause-section-title">${esc(tr('pause.boonsTitle', { count: boons.length }))}${duos.length > 0 ? ` · ${esc(tr('pause.duosTitle', { count: duos.length }))}` : ''}</div>
              <div class="pause-pill-row">${boonsHtml}</div>
            </div>
            ${relicsSectionHtml}
            ${gearSectionHtml}
            ${modifiersSectionHtml}
            <div class="pause-controls-hint">${esc(controlsLine)}</div>
          </div>
        </div>
      </div>
    </div>
  `;
  container.querySelector('#pause-resume')?.addEventListener('click', handlers.onResume);
  container.querySelector('#pause-settings')?.addEventListener('click', handlers.onSettings);
  const confirmBox = container.querySelector('#pause-confirm');
  container.querySelector('#pause-abandon')?.addEventListener('click', () => {
    if (info.isTraining) {
      handlers.onAbandon();
      return;
    }
    confirmBox?.classList.remove('ui-hidden');
  });
  container.querySelector('#pause-abandon-no')?.addEventListener('click', () => {
    confirmBox?.classList.add('ui-hidden');
  });
  container.querySelector('#pause-abandon-yes')?.addEventListener('click', handlers.onAbandon);
  enhanceModalA11y(container, { onEscape: handlers.onResume });
}

export function mountLegalModal(
  container: HTMLElement,
  onClose: () => void,
): void {
  const loc = getLocale();
  const tr = (key: string) => t(key, undefined, loc);
  container.innerHTML = `
    <div class="modal-overlay" data-modal="legal">
      <div class="gothic-panel settings-panel" style="width:560px;text-align:left">
        <div class="settings-head">
          <div style="font-size:18px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">${esc(tr('legal.title'))}</div>
          <button class="iron-btn" id="legal-close" type="button" data-back="1">${esc(tr('settings.close'))}</button>
        </div>
        <div style="font-size:12px;color:#dcd4ea;line-height:1.65;display:flex;flex-direction:column;gap:10px;max-height:66vh;overflow-y:auto;padding-right:4px">
          <div style="background:rgba(28,22,42,0.85);border:1px solid #4e3f69;border-radius:8px;padding:10px">
            <strong style="color:#ffd87a">${esc(tr('legal.ageTitle'))}</strong><br/>
            ${esc(tr('legal.ageBody'))}
          </div>
          <div>
            <strong style="color:#ffe6ab">${esc(tr('legal.privacyTitle'))}</strong><br/>
            ${esc(tr('legal.privacyBody1'))}<br/>
            ${esc(tr('legal.privacyBody2'))}<br/>
            ${esc(tr('legal.privacyBody3'))}
          </div>
          <div>
            <strong style="color:#ffe6ab">${esc(tr('legal.termsTitle'))}</strong><br/>
            ${esc(tr('legal.termsBody1'))}<br/>
            ${esc(tr('legal.termsBody2'))}
          </div>
        </div>
      </div>
    </div>
  `;
  container.querySelector('#legal-close')?.addEventListener('click', onClose);
  enhanceModalA11y(container, { onEscape: onClose });
}

export function mountConfirmModal(
  container: HTMLElement,
  opts: { title: string; body: string; confirmLabel: string; cancelLabel?: string; onConfirm: () => void; onCancel: () => void },
): void {
  const loc = getLocale();
  container.innerHTML = `
    <div class="modal-overlay" data-modal="confirm">
      <div class="gothic-panel" style="width:420px;max-width:100%;padding:22px;display:flex;flex-direction:column;gap:12px;text-align:center">
        <div style="font-size:20px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">${esc(opts.title)}</div>
        <div style="font-size:13px;color:#d8cfe6;line-height:1.6">${esc(opts.body)}</div>
        <div style="display:flex;gap:10px;justify-content:center">
          <button class="bronze-btn" id="confirm-yes" type="button">${esc(opts.confirmLabel)}</button>
          <button class="iron-btn" id="confirm-no" type="button" data-back="1">${esc(opts.cancelLabel ?? t('confirm.cancel', undefined, loc))}</button>
        </div>
      </div>
    </div>
  `;
  container.querySelector('#confirm-yes')?.addEventListener('click', opts.onConfirm);
  container.querySelector('#confirm-no')?.addEventListener('click', opts.onCancel);
  enhanceModalA11y(container, { onEscape: opts.onCancel });
}
