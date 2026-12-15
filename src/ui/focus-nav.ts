/**
 * Spatial focus for menus driven by a game controller (or anything without a pointer).
 * Picks the nearest visible control in the pressed direction and highlights it.
 */
import type { NavDir } from '../input/gamepad.ts';

const SELECTOR = [
  'button:not([disabled])',
  'input[type="range"]:not([disabled])',
  '[data-class-id]',
  '[data-challenge]',
  '[data-nav]',
].join(',');

export const FOCUS_CLASS = 'pad-focus';

function visible(el: HTMLElement): boolean {
  if (el.closest('.ui-hidden')) return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 1 || r.height <= 1) return false;
  const style = getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none';
}

export function navCandidates(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(SELECTOR)).filter(visible);
}

interface Box {
  cx: number;
  cy: number;
}

function center(el: HTMLElement): Box {
  const r = el.getBoundingClientRect();
  return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
}

/**
 * Index of the best candidate in direction `dir` from `from`, or -1. Pure so it can be
 * tested with plain numbers: distance along the direction plus a penalty for drifting
 * sideways, ignoring anything behind.
 */
export function pickInDirection(from: Box, boxes: readonly Box[], dir: NavDir): number {
  let best = -1;
  let bestScore = Infinity;
  boxes.forEach((b, i) => {
    const dx = b.cx - from.cx;
    const dy = b.cy - from.cy;
    let main = 0;
    let side = 0;
    if (dir === 'right') [main, side] = [dx, dy];
    else if (dir === 'left') [main, side] = [-dx, dy];
    else if (dir === 'down') [main, side] = [dy, dx];
    else [main, side] = [-dy, dx];
    if (main <= 4) return;
    const score = main + Math.abs(side) * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

export function currentFocus(root: ParentNode): HTMLElement | null {
  const el = root.querySelector<HTMLElement>(`.${FOCUS_CLASS}`);
  return el && visible(el) ? el : null;
}

export function setFocus(root: ParentNode, el: HTMLElement): void {
  root.querySelectorAll(`.${FOCUS_CLASS}`).forEach((n) => n.classList.remove(FOCUS_CLASS));
  document.querySelectorAll(`.${FOCUS_CLASS}`).forEach((n) => n.classList.remove(FOCUS_CLASS));
  el.classList.add(FOCUS_CLASS);
  if (el.tabIndex < 0 && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
  el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

/** The control a menu should start on: its primary button, else the first one. */
export function defaultFocus(root: ParentNode): HTMLElement | null {
  const list = navCandidates(root);
  return (
    list.find((el) => el.classList.contains('primary')) ??
    list.find((el) => el.classList.contains('bronze-btn')) ??
    list[0] ??
    null
  );
}

/** Moves the highlight; a focused slider takes left/right as value steps instead. */
export function moveFocus(root: ParentNode, dir: NavDir): HTMLElement | null {
  const cur = currentFocus(root);
  if (!cur) {
    const first = defaultFocus(root);
    if (first) setFocus(root, first);
    return first;
  }
  if (cur instanceof HTMLInputElement && cur.type === 'range' && (dir === 'left' || dir === 'right')) {
    if (dir === 'left') cur.stepDown();
    else cur.stepUp();
    cur.dispatchEvent(new Event('input', { bubbles: true }));
    cur.dispatchEvent(new Event('change', { bubbles: true }));
    return cur;
  }
  const list = navCandidates(root).filter((el) => el !== cur);
  const idx = pickInDirection(center(cur), list.map(center), dir);
  if (idx < 0) return cur;
  setFocus(root, list[idx]);
  return list[idx];
}

/** Presses the highlighted control (or highlights the default one first). */
export function activateFocus(root: ParentNode): boolean {
  const cur = currentFocus(root);
  if (!cur) {
    const first = defaultFocus(root);
    if (first) setFocus(root, first);
    return false;
  }
  if (cur instanceof HTMLInputElement && cur.type === 'range') return false;
  cur.click();
  return true;
}

export function clearFocus(): void {
  document.querySelectorAll(`.${FOCUS_CLASS}`).forEach((n) => n.classList.remove(FOCUS_CLASS));
}
