/**
 * Shared Modal Accessibility Enhancer (`role="dialog"`, `aria-modal`, focus trap,
 * Escape close delegated to `findBackTarget`, unified `[data-hotkey]` modal shortcuts,
 * focus restoration, and `wireTablistKeys` for ARIA tablists).
 *
 * Safe to invoke repeatedly when modal contents re-render inside a shared container:
 * prior listeners are cleaned up automatically and original opener focus is preserved.
 */
import { findBackTarget } from '../platform/back-nav.ts';
import { t } from '../platform/i18n.ts';

const activeCleanups = new WeakMap<HTMLElement, () => void>();
const savedTriggers = new WeakMap<HTMLElement, HTMLElement | null>();
let dialogHeadingSeq = 0;

const FOCUSABLE_SELECTOR = [
  'button:not([disabled]):not([tabindex="-1"])',
  'a[href]:not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(', ');

function isVisible(el: HTMLElement): boolean {
  if (el.classList.contains('ui-hidden') || el.classList.contains('is-hidden')) return false;
  if (el.closest('.ui-hidden, .is-hidden')) return false;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden') return false;
  }
  return true;
}

function getFocusableElements(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible);
}

function isEditableTarget(el: HTMLElement | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function resolveModalHotkey(ev: KeyboardEvent): string | null {
  if (ev.code === 'Digit1' || ev.code === 'Numpad1' || ev.key === '1') return '1';
  if (ev.code === 'Digit2' || ev.code === 'Numpad2' || ev.key === '2') return '2';
  if (ev.code === 'Digit3' || ev.code === 'Numpad3' || ev.key === '3') return '3';
  if (ev.code === 'Digit4' || ev.code === 'Numpad4' || ev.key === '4') return '4';
  if (ev.key === 'Enter' || ev.code === 'Enter' || ev.code === 'NumpadEnter') return 'Enter';
  return null;
}

/**
 * Adds ARIA tablist roving keyboard navigation (`ArrowLeft`, `ArrowRight`, `Home`, `End`,
 * plus `ArrowUp`/`ArrowDown` when vertical). Idempotent per tablist element.
 */
export function wireTablistKeys(tablist: HTMLElement | null): void {
  if (!tablist || typeof tablist.addEventListener !== 'function') return;
  if (tablist.dataset.tablistKeysWired === '1') return;
  tablist.dataset.tablistKeysWired = '1';

  tablist.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.isComposing || (ev as KeyboardEvent & { keyCode?: number }).keyCode === 229) return;
    const vertical = tablist.getAttribute('aria-orientation') === 'vertical';
    const prevKey = vertical ? 'ArrowUp' : 'ArrowLeft';
    const nextKey = vertical ? 'ArrowDown' : 'ArrowRight';
    if (
      ev.key !== prevKey &&
      ev.key !== nextKey &&
      ev.key !== 'Home' &&
      ev.key !== 'End'
    ) {
      return;
    }

    const tabs = Array.from(
      tablist.querySelectorAll<HTMLElement>(
        '[role="tab"]:not([disabled]), button:not([disabled])',
      ),
    ).filter(isVisible);
    if (tabs.length < 2) return;

    const targetEl = (ev.target as HTMLElement | null)?.closest<HTMLElement>(
      '[role="tab"], button',
    );
    let idx = targetEl ? tabs.indexOf(targetEl) : -1;
    if (idx < 0) {
      idx = tabs.findIndex(
        (tEl) => tEl.getAttribute('aria-selected') === 'true' || tEl.classList.contains('active'),
      );
      if (idx < 0) idx = 0;
    }

    let nextIdx = idx;
    if (ev.key === prevKey) nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (ev.key === nextKey) nextIdx = (idx + 1) % tabs.length;
    else if (ev.key === 'Home') nextIdx = 0;
    else if (ev.key === 'End') nextIdx = tabs.length - 1;

    const nextTab = tabs[nextIdx];
    if (!nextTab) return;
    ev.preventDefault();
    ev.stopPropagation();
    try {
      nextTab.focus({ preventScroll: true });
    } catch {
      nextTab.focus();
    }
    nextTab.click();
  });
}

export function enhanceModalA11y(
  container: HTMLElement,
  opts?: { onEscape?: () => void },
): () => void {
  // No-op in headless Node unit tests or partial DOM stubs without real Element APIs
  if (
    typeof document === 'undefined' ||
    !container ||
    !container.classList ||
    typeof container.querySelector !== 'function' ||
    typeof container.setAttribute !== 'function'
  ) {
    return () => {};
  }

  // Tear down previous keydown/observer on this container before re-binding
  const prevCleanup = activeCleanups.get(container);
  if (prevCleanup) {
    prevCleanup();
    activeCleanups.delete(container);
  }

  const overlay =
    container.classList.contains('modal-overlay')
      ? container
      : container.querySelector<HTMLElement>('.modal-overlay') ?? container;
  const dialog =
    (typeof overlay?.querySelector === 'function'
      ? overlay.querySelector<HTMLElement>('.gothic-panel')
      : null) ??
    (overlay?.firstElementChild as HTMLElement | null) ??
    overlay;
  if (!dialog || typeof dialog.setAttribute !== 'function') {
    return () => {};
  }

  // Capture trigger element only when focus is currently outside this modal container
  const activeEl =
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
  if (activeEl && !container.contains(activeEl)) {
    savedTriggers.set(container, activeEl);
  } else if (!savedTriggers.has(container)) {
    savedTriggers.set(container, null);
  }

  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  if (!dialog.hasAttribute('tabindex')) {
    dialog.setAttribute('tabindex', '-1');
  }

  // Link aria-labelledby to the first prominent heading/title element inside the dialog
  if (!dialog.hasAttribute('aria-labelledby') && !dialog.hasAttribute('aria-label')) {
    const titleEl =
      dialog.querySelector<HTMLElement>('h1, h2, h3, [data-modal-title], .settings-head') ??
      Array.from(dialog.querySelectorAll<HTMLElement>('div, span')).find(
        (el) => (el.textContent?.trim().length ?? 0) > 1 && el.children.length === 0,
      );
    if (titleEl) {
      if (!titleEl.id) {
        dialogHeadingSeq += 1;
        titleEl.id = `modal-title-${dialogHeadingSeq}`;
      }
      dialog.setAttribute('aria-labelledby', titleEl.id);
    } else {
      dialog.setAttribute('aria-label', overlay.dataset.modal ?? t('modal.dialog'));
    }
  }

  const focusInitial = () => {
    if (!dialog.isConnected) return;
    // Don't steal focus if already inside this modal (e.g. during tab re-render)
    const cur = document.activeElement;
    if (cur && dialog.contains(cur) && cur !== dialog) return;
    const focusables = getFocusableElements(dialog);
    const target = focusables[0] ?? dialog;
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
  };

  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(focusInitial);
  } else {
    focusInitial();
  }

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (!dialog.isConnected || !isVisible(overlay)) return;
    if (ev.isComposing || (ev as KeyboardEvent & { keyCode?: number }).keyCode === 229) return;
    if (ev.defaultPrevented) return;
    // Only handle top-most modal if nested
    const openOverlays = Array.from(
      document.querySelectorAll<HTMLElement>('.modal-overlay'),
    ).filter(isVisible);
    if (openOverlays.length > 0 && openOverlays[openOverlays.length - 1] !== overlay) return;

    if (ev.key === 'Escape') {
      if (ev.repeat) return;
      // Do not close settings while capturing a keybind
      if (dialog.querySelector('.is-listening')) return;
      // Delegate back-button lookup to shared `findBackTarget`: higher-priority nested targets
      // (e.g. `data-back="2"` cancel inside Pause Abandon Confirm) ALWAYS take precedence over `onEscape`.
      const backTarget = findBackTarget(dialog);
      const backPriority = backTarget ? Number(backTarget.dataset.back) || 0 : -Infinity;
      if (backTarget && backPriority >= 2 && isVisible(backTarget)) {
        ev.preventDefault();
        ev.stopPropagation();
        backTarget.click();
        return;
      }
      if (opts?.onEscape) {
        ev.preventDefault();
        ev.stopPropagation();
        opts.onEscape();
        return;
      }
      if (backTarget && isVisible(backTarget)) {
        ev.preventDefault();
        ev.stopPropagation();
        backTarget.click();
      }
      return;
    }

    if (ev.key === 'Tab') {
      const focusables = getFocusableElements(dialog);
      if (focusables.length === 0) {
        ev.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (ev.shiftKey) {
        if (!current || current === first || !dialog.contains(current)) {
          ev.preventDefault();
          last.focus();
        }
      } else if (!current || current === last || !dialog.contains(current)) {
        ev.preventDefault();
        first.focus();
      }
      return;
    }

    // Unified `[data-hotkey="1".."4" | "Enter"]` modal keyboard pick support
    if (!ev.repeat && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      if (dialog.querySelector('.is-listening') || dialog.classList.contains('is-locked')) return;
      const active = document.activeElement as HTMLElement | null;
      if (isEditableTarget(active)) return;
      const hk = resolveModalHotkey(ev);
      if (!hk) return;
      // Let native Enter activate an already-focused button/link instead of double-firing
      if (
        hk === 'Enter' &&
        active &&
        dialog.contains(active) &&
        (active.tagName === 'BUTTON' || active.tagName === 'A' || active.getAttribute('role') === 'button')
      ) {
        return;
      }
      const btn = dialog.querySelector<HTMLElement>(
        `[data-hotkey="${hk}"]:not([disabled])`,
      );
      if (btn && isVisible(btn)) {
        ev.preventDefault();
        ev.stopPropagation();
        btn.click();
      }
    }
  };

  let cleaned = false;
  let observer: MutationObserver | null = null;

  const restoreFocusIfEmpty = () => {
    const stillHasModal = Boolean(container.querySelector('.modal-overlay'));
    if (stillHasModal) return;
    const prev = savedTriggers.get(container);
    savedTriggers.delete(container);
    if (prev && prev.isConnected) {
      try {
        prev.focus({ preventScroll: true });
      } catch {
        prev.focus();
      }
    }
  };

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.removeEventListener('keydown', onKeyDown, true);
    observer?.disconnect();
    observer = null;
    if (activeCleanups.get(container) === cleanup) {
      activeCleanups.delete(container);
    }
    restoreFocusIfEmpty();
  };

  document.addEventListener('keydown', onKeyDown, true);

  // Auto-cleanup when caller clears `container.innerHTML = ''` on close
  if (typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(() => {
      if (!dialog.isConnected) {
        cleanup();
      }
    });
    observer.observe(container, { childList: true });
  }

  activeCleanups.set(container, cleanup);
  return cleanup;
}
