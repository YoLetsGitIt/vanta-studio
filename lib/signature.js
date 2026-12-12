// A drawn signature, saved as dark ink on white like paper, whatever colour it was
// drawn in on screen. It then reads on every dashboard theme and in PDFs.
export const SIGNATURE_INK = '#111008';

// The saved image is always this size (the 440:140 shape the consent PDF lays out),
// whatever the size of the pad it was drawn on.
const OUT_W = 880;
const OUT_H = 280;
const PAD = 16;

// strokes: arrays of {x, y} in the pad's CSS pixels; size: the pad's {w, h}.
// The signature is scaled to fit and centred, keeping its shape.
export function strokesBlob(strokes, size, done) {
  const c = document.createElement('canvas');
  c.width = OUT_W;
  c.height = OUT_H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, OUT_W, OUT_H);
  const scale = Math.min((OUT_W - PAD * 2) / (size.w || OUT_W), (OUT_H - PAD * 2) / (size.h || OUT_H));
  const dx = (OUT_W - size.w * scale) / 2;
  const dy = (OUT_H - size.h * scale) / 2;
  ctx.strokeStyle = SIGNATURE_INK;
  ctx.fillStyle = SIGNATURE_INK;
  ctx.lineWidth = Math.max(2.5, 2.2 * scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) drawStroke(ctx, s, scale, dx, dy);
  c.toBlob(done, 'image/png');
}

export function drawStroke(ctx, points, scale = 1, dx = 0, dy = 0) {
  if (!points.length) return;
  const X = p => p.x * scale + dx;
  const Y = p => p.y * scale + dy;
  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(X(points[0]), Y(points[0]), ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // Smooth through midpoints so fast finger strokes don't look jagged.
  ctx.beginPath();
  ctx.moveTo(X(points[0]), Y(points[0]));
  for (let i = 1; i < points.length - 1; i++) {
    const mx = (points[i].x + points[i + 1].x) / 2;
    const my = (points[i].y + points[i + 1].y) / 2;
    ctx.quadraticCurveTo(X(points[i]), Y(points[i]), mx * scale + dx, my * scale + dy);
  }
  const last = points[points.length - 1];
  ctx.lineTo(X(last), Y(last));
  ctx.stroke();
}
