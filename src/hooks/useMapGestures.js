import { useCallback, useRef, useState } from 'react';

/**
 * Touch + mouse pan/zoom for the SVG maps (2026-12-30): one finger drags, two fingers pinch about their midpoint, mouse wheel zooms about the cursor.
 * `wasDrag()` is true right after a drag/pinch so a tap handler on a child can ignore the gesture that just ended.
 */
export default function useMapGestures({ minK = 0.6, maxK = 40 } = {}) {
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const ptrs = useRef(new Map());
  const state = useRef({ pinch: null, pan: null, moved: false });

  const zoomAt = useCallback((factor, px, py) => setView((v) => {
    const k = Math.min(maxK, Math.max(minK, v.k * factor));
    const f = k / v.k;
    return { k, x: px - (px - v.x) * f, y: py - (py - v.y) * f };
  }), [minK, maxK]);

  const onPointerDown = useCallback((e) => {
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = state.current;
    s.moved = false;
    if (ptrs.current.size === 2) {
      const [a, b] = Array.from(ptrs.current.values());
      s.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      s.pan = null;
    } else if (ptrs.current.size === 1) {
      s.pan = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY };
    }
  }, []);

  const onPointerMove = useCallback((e) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = state.current;
    if (s.pinch && ptrs.current.size >= 2) {
      const [a, b] = Array.from(ptrs.current.values());
      const d = Math.hypot(a.x - b.x, a.y - b.y); const mx = (a.x + b.x) / 2; const my = (a.y + b.y) / 2;
      const rect = e.currentTarget.getBoundingClientRect();
      const f = d / Math.max(10, s.pinch.d);
      const dx = mx - s.pinch.mx; const dy = my - s.pinch.my;
      s.moved = true;
      setView((v) => {
        const k = Math.min(maxK, Math.max(minK, v.k * f));
        const g = k / v.k;
        const px = mx - rect.left; const py = my - rect.top;
        return { k, x: px - (px - v.x) * g + dx, y: py - (py - v.y) * g + dy };
      });
      s.pinch = { d, mx, my };
      return;
    }
    if (s.pan) {
      const dx = e.clientX - s.pan.x; const dy = e.clientY - s.pan.y;
      if (Math.hypot(e.clientX - s.pan.sx, e.clientY - s.pan.sy) > 6) s.moved = true;
      if (!s.moved) return;
      s.pan.x = e.clientX; s.pan.y = e.clientY;
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    }
  }, [minK, maxK]);

  const onPointerUp = useCallback((e) => {
    ptrs.current.delete(e.pointerId);
    const s = state.current;
    if (ptrs.current.size < 2) s.pinch = null;
    if (ptrs.current.size === 0) s.pan = null;
    else if (ptrs.current.size === 1) { const [p] = Array.from(ptrs.current.values()); s.pan = { x: p.x, y: p.y, sx: p.x, sy: p.y }; }
  }, []);

  const onWheel = useCallback((e) => {
    const r = e.currentTarget.getBoundingClientRect();
    zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - r.left, e.clientY - r.top);
  }, [zoomAt]);

  const reset = useCallback(() => setView({ x: 0, y: 0, k: 1 }), []);
  const wasDrag = () => state.current.moved;

  return { view, setView, zoomAt, reset, wasDrag, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onWheel } };
}
