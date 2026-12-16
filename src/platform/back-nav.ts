/**
 * What the Android back button, Desktop Esc, and Gamepad B should do.
 *
 * Dialogs mark the button that safely closes them with `data-back` (higher number wins when
 * several are visible, e.g. "再想想" inside the pause menu beats "继续战斗"). Dialogs without
 * one are choices the player has to make (pick a boon, extract or continue…), so back does
 * nothing there.
 */
import type { SceneId } from '../types.ts';

export type BackDecision = 'dismiss' | 'pause' | 'to-title' | 'exit-prompt' | 'ignore';

export interface BackState {
  scene: SceneId;
  paused: boolean;
  /** A modal dialog is open */
  hasModal: boolean;
  /** That dialog has a visible `data-back` button */
  hasDismissTarget: boolean;
  /** The platform allows quitting (Android / desktop) */
  canExit: boolean;
}

export interface ExtendedBackState extends BackState {
  /**
   * When true (desktop/gamepad UX), backing out from the star map returns safely to the title
   * screen (run progress is already auto-saved) instead of prompting to close the app.
   */
  preferTitleFromMap?: boolean;
}

export function decideBack(s: BackState): BackDecision {
  if (s.hasModal) return s.hasDismissTarget ? 'dismiss' : 'ignore';
  if (s.scene === 'combat') return s.paused ? 'ignore' : 'pause';
  if (s.scene === 'hub') return 'to-title';
  if (s.scene === 'title' || s.scene === 'map') return s.canExit ? 'exit-prompt' : 'ignore';
  return 'ignore';
}

export function decideBackExtended(s: ExtendedBackState): BackDecision {
  if (!s.hasModal && s.scene === 'map' && s.preferTitleFromMap) return 'to-title';
  return decideBack(s);
}

function isVisible(el: HTMLElement): boolean {
  if (el.closest('.ui-hidden')) return false;
  if ((el as HTMLButtonElement).disabled) return false;
  // offsetParent is null for display:none ancestors (jsdom-free check that works in WebViews)
  return el.offsetParent !== null || el.getClientRects().length > 0;
}

/** The visible `[data-back]` element with the highest priority inside `root`, if any. */
export function findBackTarget(root: ParentNode): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestPriority = -Infinity;
  root.querySelectorAll<HTMLElement>('[data-back]').forEach((el) => {
    if (!isVisible(el)) return;
    const p = Number(el.dataset.back) || 0;
    if (p > bestPriority) {
      best = el;
      bestPriority = p;
    }
  });
  return best;
}
