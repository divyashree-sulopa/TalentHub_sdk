/**
 * Phones: the round launcher can be dragged out of the way (for example off an "Apply Now"
 * bar). When let go it snaps to the nearest side at that height, and the spot is remembered.
 * A normal tap still opens the chat. Desktop is unchanged: the CSS only applies on phones.
 */

export const PHONE_QUERY = '(max-width: 640px)';
export const DRAG_THRESHOLD = 8;
export const LAUNCHER_POSITION_KEY = 'hirepool-assistant:launcher-position';
const EDGE_MARGIN = 12;
const SNAP_MS = 240;
/** Above this many px from the top, greeting bubbles open below the launcher instead of above. */
const TOP_ZONE = 160;

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

/** Where the launcher settles when let go: the nearer side, at the same height (kept on screen). */
export function computeDock({ left, top, size, viewportWidth, viewportHeight, margin = EDGE_MARGIN }) {
  const centerX = left + size / 2;
  return {
    side: centerX < viewportWidth / 2 ? 'left' : 'right',
    top: Math.round(clamp(top, margin, viewportHeight - size - margin)),
  };
}

/** The launcher follows the finger but never leaves the screen. */
export function clampDragPoint({ left, top, size, viewportWidth, viewportHeight, margin = EDGE_MARGIN }) {
  return {
    left: Math.round(clamp(left, margin, viewportWidth - size - margin)),
    top: Math.round(clamp(top, margin, viewportHeight - size - margin)),
  };
}

export function parseSavedPosition(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const value = JSON.parse(raw);
    if (!value || (value.side !== 'left' && value.side !== 'right')) return null;
    const top = Number(value.top);
    if (!Number.isFinite(top) || top < 0 || top > 10000) return null;
    return { side: value.side, top: Math.round(top) };
  } catch {
    return null;
  }
}

/**
 * Wire dragging onto the launcher. Returns { consumeDrag, detach }:
 * consumeDrag() is true once right after a drag, so the click that follows is ignored.
 */
export function attachLauncherDrag({ container, button, win = typeof window !== 'undefined' ? window : null, storage }) {
  if (!container || !button || !win) return { consumeDrag: () => false, detach() {} };
  const store = storage ?? (() => { try { return win.localStorage; } catch { return null; } })();

  let start = null;
  let dragging = false;
  let justDragged = false;
  let snapTimer = null;

  const isPhone = () => Boolean(win.matchMedia?.(PHONE_QUERY)?.matches);
  const viewport = () => ({
    viewportWidth: win.innerWidth || 0,
    viewportHeight: win.visualViewport?.height || win.innerHeight || 0,
  });

  const applyDock = ({ side, top }) => {
    container.classList.add('ai-moved');
    container.classList.toggle('ai-dock-left', side === 'left');
    container.classList.toggle('ai-dock-right', side === 'right');
    container.classList.toggle('ai-dock-top', top < TOP_ZONE);
    container.style.setProperty('--ai-drag-top', `${top}px`);
    container.style.removeProperty('--ai-drag-left');
  };

  const saved = parseSavedPosition((() => { try { return store?.getItem(LAUNCHER_POSITION_KEY); } catch { return null; } })());
  if (saved) applyDock(saved);

  const onDown = event => {
    if (event.button !== undefined && event.button !== 0) return;
    if (!isPhone()) return;
    const rect = button.getBoundingClientRect();
    start = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, size: rect.width || 56, id: event.pointerId };
    dragging = false;
    justDragged = false;
  };

  const onMove = event => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!dragging) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      dragging = true;
      try { button.setPointerCapture?.(event.pointerId); } catch { /* not supported */ }
      clearTimeout(snapTimer);
      container.classList.remove('is-snapping', 'ai-dock-left', 'ai-dock-right');
      container.classList.add('ai-moved', 'is-dragging');
    }
    event.preventDefault?.();
    const point = clampDragPoint({ left: start.left + dx, top: start.top + dy, size: start.size, ...viewport() });
    container.style.setProperty('--ai-drag-left', `${point.left}px`);
    container.style.setProperty('--ai-drag-top', `${point.top}px`);
  };

  const onEnd = event => {
    if (!start || (event.pointerId !== undefined && event.pointerId !== start.id)) return;
    const wasDragging = dragging;
    const size = start.size;
    start = null;
    dragging = false;
    if (!wasDragging) return;
    justDragged = true;
    const rect = button.getBoundingClientRect();
    const dock = computeDock({ left: rect.left, top: rect.top, size, ...viewport() });
    container.classList.remove('is-dragging');
    container.classList.add('is-snapping');
    applyDock(dock);
    snapTimer = setTimeout(() => container.classList.remove('is-snapping'), SNAP_MS + 60);
    try { store?.setItem(LAUNCHER_POSITION_KEY, JSON.stringify(dock)); } catch { /* storage full or blocked */ }
  };

  // Long-press on a phone would otherwise open the browser's own menu over the button.
  const onContextMenu = event => { if (dragging || isPhone()) event.preventDefault?.(); };

  button.addEventListener('pointerdown', onDown);
  button.addEventListener('pointermove', onMove);
  button.addEventListener('pointerup', onEnd);
  button.addEventListener('pointercancel', onEnd);
  button.addEventListener('contextmenu', onContextMenu);

  return {
    consumeDrag() {
      const was = justDragged;
      justDragged = false;
      return was;
    },
    detach() {
      clearTimeout(snapTimer);
      button.removeEventListener('pointerdown', onDown);
      button.removeEventListener('pointermove', onMove);
      button.removeEventListener('pointerup', onEnd);
      button.removeEventListener('pointercancel', onEnd);
      button.removeEventListener('contextmenu', onContextMenu);
    },
  };
}
