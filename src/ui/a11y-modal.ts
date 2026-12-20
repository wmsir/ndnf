/**
 * Shared Modal Accessibility Enhancer (`role="dialog"`, `aria-modal`, focus trap,
 * Escape close, and focus restoration).
 *
 * Safe to invoke repeatedly when modal contents re-render inside a shared container:
 * prior listeners are cleaned up automatically and original opener focus is preserved.
 */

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
      dialog.setAttribute('aria-label', overlay.dataset.modal ?? '对话窗口');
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
    // Only handle top-most modal if nested
    const openOverlays = Array.from(
      document.querySelectorAll<HTMLElement>('.modal-overlay'),
    ).filter(isVisible);
    if (openOverlays.length > 0 && openOverlays[openOverlays.length - 1] !== overlay) return;

    if (ev.key === 'Escape') {
      // Do not close settings while capturing a keybind
      if (dialog.querySelector('.is-listening')) return;
      if (opts?.onEscape) {
        ev.preventDefault();
        ev.stopPropagation();
        opts.onEscape();
        return;
      }
      const backBtn =
        dialog.querySelector<HTMLButtonElement>('[data-back="2"]:not([disabled])') ??
        dialog.querySelector<HTMLButtonElement>('[data-back="1"]:not([disabled])');
      if (backBtn && isVisible(backBtn)) {
        ev.preventDefault();
        ev.stopPropagation();
        backBtn.click();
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
