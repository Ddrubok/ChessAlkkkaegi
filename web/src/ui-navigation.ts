/** Keyboard and gamepad navigation for visible menu surfaces. Gameplay input remains untouched. */
const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';
const DIALOG = '[aria-modal="true"], [role="dialog"], dialog[open]';
let installed = false;

function visible(element: HTMLElement): boolean {
  if (!element.isConnected || element.closest('[inert], [hidden], [aria-hidden="true"]')) return false;
  const style = getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0;
}

function layer(element: HTMLElement): number {
  if (element.matches('dialog:modal')) return 1_000_000;
  let depth = 0;
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const z = Number.parseInt(getComputedStyle(node).zIndex, 10);
    if (Number.isFinite(z)) depth = Math.max(depth, z);
  }
  return depth;
}

function topDialog(): HTMLElement | null {
  const dialogs = [...document.querySelectorAll<HTMLElement>(DIALOG)].filter(visible);
  dialogs.sort((a, b) => layer(a) - layer(b) || (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  return dialogs.at(-1) ?? null;
}

function activeSurface(): HTMLElement | null {
  const dialog = topDialog();
  if (dialog) return dialog;
  const menu = document.querySelector<HTMLElement>('.main-menu-overlay');
  return menu && visible(menu) ? menu : null;
}

function controls(surface: HTMLElement): HTMLElement[] {
  return [...surface.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(element =>
    visible(element) && !element.closest('[aria-disabled="true"]') &&
    (!surface.matches('.main-menu-overlay') || !element.closest(DIALOG) || element.closest(DIALOG) === surface)
  );
}

function navigate(surface: HTMLElement, direction: 'up' | 'down' | 'left' | 'right'): void {
  const pool = controls(surface);
  if (!pool.length) return;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (!active || !pool.includes(active)) { pool[0].focus(); return; }
  const current = active.getBoundingClientRect();
  const cx = current.left + current.width / 2;
  const cy = current.top + current.height / 2;
  const horizontal = direction === 'left' || direction === 'right';
  const sign = direction === 'left' || direction === 'up' ? -1 : 1;
  let target: HTMLElement | null = null;
  let best = Infinity;
  for (const candidate of pool) {
    if (candidate === active) continue;
    const rect = candidate.getBoundingClientRect();
    const dx = rect.left + rect.width / 2 - cx;
    const dy = rect.top + rect.height / 2 - cy;
    const primary = (horizontal ? dx : dy) * sign;
    if (primary <= 2) continue;
    const secondary = Math.abs(horizontal ? dy : dx);
    const score = primary + secondary * 2;
    if (score < best) { best = score; target = candidate; }
  }
  if (!target) target = sign < 0 ? pool.at(-1)! : pool[0];
  target.focus();
  target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function closeTopDialog(dialog: HTMLElement): boolean {
  const button = dialog.querySelector<HTMLButtonElement>(
    '#settings-modal-close, [data-pause-close], [data-menu-cancel], .shop-back, .shop-confirm-buttons button:first-child, [data-close], [data-modal-close], [data-lobby-sheet-close], [data-quest-close], [data-weekly-action="close"], [aria-label="Close"], [aria-label="닫기"], [id$="close-btn"], [id$="close"]'
  );
  if (!button || button.disabled || !visible(button)) return false;
  button.click();
  return true;
}

export function installUiNavigation(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  document.addEventListener('keydown', event => {
    const surface = activeSurface();
    if (!surface) return;
    if (event.key === 'Escape') {
      const dialog = topDialog();
      if (dialog && closeTopDialog(dialog)) {
        event.preventDefault(); event.stopImmediatePropagation();
      }
      return;
    }
    const direction = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as const)[event.key as 'ArrowUp'];
    if (!direction || event.altKey || event.ctrlKey || event.metaKey) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && (active.matches('input, textarea, select, [contenteditable="true"], [role="tab"]') || !surface.contains(active) && active !== document.body)) return;
    event.preventDefault(); event.stopPropagation();
    navigate(surface, direction);
  }, true);

  const priorButtons = new Map<number, boolean>();
  let priorDirection = '';
  let nextMoveAt = 0;
  let watching = false;
  const frame = (time: number) => {
    let pad: Gamepad | undefined;
    try { pad = [...navigator.getGamepads()].find((item): item is Gamepad => !!item && item.connected); }
    catch { /* Portal iframe may disallow the Gamepad API. */ }
    if (!pad) { watching = false; priorButtons.clear(); priorDirection = ''; return; }
    const surface = activeSurface();
    if (surface && pad) {
      const pressed = (index: number) => pad.buttons[index]?.pressed === true;
      const direction = pressed(12) || (pad.axes[1] ?? 0) < -0.6 ? 'up'
        : pressed(13) || (pad.axes[1] ?? 0) > 0.6 ? 'down'
          : pressed(14) || (pad.axes[0] ?? 0) < -0.6 ? 'left'
            : pressed(15) || (pad.axes[0] ?? 0) > 0.6 ? 'right' : '';
      if (direction && (direction !== priorDirection || time >= nextMoveAt)) {
        const active = document.activeElement;
        if (active instanceof HTMLInputElement && active.type === 'range' && surface.contains(active) && (direction === 'left' || direction === 'right')) {
          const step = Number(active.step) || 1;
          const value = Number(active.value) + (direction === 'right' ? step : -step);
          active.value = String(Math.min(Number(active.max), Math.max(Number(active.min), value)));
          active.dispatchEvent(new Event('input', { bubbles: true }));
          active.dispatchEvent(new Event('change', { bubbles: true }));
        } else navigate(surface, direction as 'up' | 'down' | 'left' | 'right');
        nextMoveAt = time + 180;
      }
      priorDirection = direction;
      if (pressed(0) && !priorButtons.get(0)) {
        const active = document.activeElement;
        if (active instanceof HTMLElement && surface.contains(active) && active.matches(FOCUSABLE)) active.click();
        else controls(surface)[0]?.focus();
      }
      if (pressed(1) && !priorButtons.get(1)) {
        const dialog = topDialog();
        if (dialog) closeTopDialog(dialog);
      }
      priorButtons.set(0, pressed(0));
      priorButtons.set(1, pressed(1));
    } else { priorDirection = ''; priorButtons.clear(); }
    requestAnimationFrame(frame);
  };
  const watch = () => {
    if (watching) return;
    watching = true;
    requestAnimationFrame(frame);
  };
  window.addEventListener('gamepadconnected', watch);
  if (typeof navigator.getGamepads === 'function') watch();
}
