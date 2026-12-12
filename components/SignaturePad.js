'use client';

import { useEffect, useRef, useState } from 'react';
import { strokesBlob, drawStroke, SIGNATURE_INK } from '@/lib/signature';

// One signature pad for every form a client signs.
// - The canvas is drawn at its real on-screen size × the screen's pixel ratio, so the
//   ink is sharp and not stretched on phones.
// - Strokes are kept as points, so the pad redraws them when it is resized or rotated.
// - Pointer events cover mouse, finger and pencil; the pointer is captured, so a
//   stroke that leaves the box still ends cleanly.
// - The saved PNG is always 880×280, dark ink on white (see strokesBlob), whatever
//   the screen size or theme, so PDFs and the dashboard show it the same way.
export default function SignaturePad({
  onCapture,
  ariaLabel,
  hint,
  clearText,
  clearAriaLabel,
  ink, // () => colour for the pen on screen; defaults to the canvas's text colour
  styles = {},
}) {
  const canvasRef = useRef(null);
  const strokes = useRef([]);
  const active = useRef(null);
  const size = useRef({ w: 0, h: 0 });
  const captureVersion = useRef(0);
  const [hasDrawn, setHasDrawn] = useState(false);

  function pen() {
    const c = canvasRef.current;
    return (ink && ink(c)) || getComputedStyle(c).color || SIGNATURE_INK;
  }

  function redraw() {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.current.w, size.current.h);
    ctx.strokeStyle = pen();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of strokes.current) drawStroke(ctx, s);
  }

  useEffect(() => {
    const c = canvasRef.current;
    const fit = () => {
      const r = c.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dpr = window.devicePixelRatio || 1;
      size.current = { w: r.width, h: r.height };
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
      redraw();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    // The pen follows the theme if it changes while the form is open.
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', redraw);
    return () => { ro.disconnect(); mq?.removeEventListener?.('change', redraw); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function point(e) {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function down(e) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    canvasRef.current.setPointerCapture?.(e.pointerId);
    active.current = { id: e.pointerId, points: [point(e)] };
    strokes.current.push(active.current.points);
    redraw();
  }

  function move(e) {
    const a = active.current;
    if (!a || a.id !== e.pointerId) return;
    e.preventDefault();
    const events = e.nativeEvent.getCoalescedEvents?.() || [e.nativeEvent];
    for (const ev of events) a.points.push(point(ev));
    redraw();
  }

  function up(e) {
    const a = active.current;
    if (!a || a.id !== e.pointerId) return;
    active.current = null;
    setHasDrawn(true);
    const version = ++captureVersion.current;
    strokesBlob(strokes.current, size.current, blob => {
      if (version === captureVersion.current) onCapture(blob);
    });
  }

  function clear() {
    captureVersion.current += 1;
    strokes.current = [];
    active.current = null;
    redraw();
    setHasDrawn(false);
    onCapture(null);
  }

  return (
    <div style={styles.wrap}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={ariaLabel}
        style={{ display: 'block', width: '100%', touchAction: 'none', cursor: 'crosshair', userSelect: 'none', WebkitUserSelect: 'none', ...styles.canvas }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      <div style={styles.footer}>
        <span style={styles.hint}>{hint}</span>
        <button type="button" onClick={clear} disabled={!hasDrawn} aria-label={clearAriaLabel} style={{ ...styles.clear, opacity: hasDrawn ? 1 : 0.5 }}>{clearText}</button>
      </div>
    </div>
  );
}
