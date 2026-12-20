import type { EventView } from '../systems/events.ts';
import { enhanceModalA11y } from './a11y-modal.ts';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Generic modal for a '❓ 未知事件' node: story text plus one button per option. */
export function mountEventModal(
  container: HTMLElement,
  opts: { view: EventView; onChoose: (optionId: string) => void },
): void {
  const { view } = opts;
  const choices = view.options
    .filter((o) => o.id !== 'leave')
    .map(
      (o) => `
      <button class="boon-card event-option" type="button" data-event-option="${esc(o.id)}" ${o.disabled ? 'disabled' : ''}
        style="min-height:120px;border-color:#7fe0c8;${o.disabled ? 'opacity:0.45;cursor:not-allowed' : ''}">
        <div>
          <div style="font-size:16px;font-weight:800;color:#bff5e6">${esc(o.label)}</div>
          <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.5">${esc(o.desc)}</div>
        </div>
        <div style="font-size:12px;color:${o.disabled ? '#ff8699' : '#7fe0c8'};font-weight:700">${o.disabled ? esc(o.disabled) : '选择 →'}</div>
      </button>`,
    )
    .join('');
  container.innerHTML = `
    <div class="modal-overlay" data-modal="event">
      <div class="gothic-panel" style="width:680px;max-width:100%;padding:24px;display:flex;flex-direction:column;gap:16px;">
        <div style="text-align:center">
          <div style="font-size:34px;margin-bottom:4px">${esc(view.icon)}</div>
          <div style="font-size:22px;font-weight:900;color:#bff5e6;font-family:var(--font-display)">${esc(view.name)}</div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px">${esc(view.text)}</div>
        </div>
        <div class="modal-two-col" style="display:grid;grid-template-columns:${view.options.length > 2 ? "1fr 1fr" : "1fr"};gap:12px;">${choices}</div>
        <div style="text-align:center">
          <button class="iron-btn" type="button" data-event-option="leave" data-back="1">离开</button>
        </div>
      </div>
    </div>`;
  container.querySelectorAll<HTMLButtonElement>('[data-event-option]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      const id = btn.dataset.eventOption;
      if (id) opts.onChoose(id);
    });
  });
  enhanceModalA11y(container, { onEscape: () => opts.onChoose('leave') });
}
