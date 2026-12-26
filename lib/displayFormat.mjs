// One way to write numbers across Studio: money without “.00”, phone numbers the way people
// write them, and durations as “3 h”, “1 h 30 min”, “30 min”.

// $12,400 · $103.50 · $443 (round: whole dollars, for averages).
export function formatMoney(n, { round = false } = {}) {
  const value = Number(n);
  if (!Number.isFinite(value)) return '';
  const shown = round ? Math.round(value) : value;
  const cents = !round && Math.abs(shown % 1) > 0.0049;
  return `${shown < 0 ? '-' : ''}$${Math.abs(shown).toLocaleString('en-AU', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`;
}

// 0412 345 678 · (03) 9000 0000 · 021 234 5678 (NZ). Other countries: as they were saved.
export function formatPhone(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  const compact = text.replace(/[\s().-]/g, '');
  let m = compact.match(/^(?:\+61|0061)0?(\d{9})$/) || compact.match(/^0(\d{9})$/);
  if (m) {
    const n = m[1];
    if (n[0] === '4' || n[0] === '5') return `0${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
    if ('2378'.includes(n[0])) return `(0${n[0]}) ${n.slice(1, 5)} ${n.slice(5)}`;
    return `0${n}`;
  }
  m = compact.match(/^(?:\+64|0064)0?(\d{8,9})$/);
  if (m) {
    const n = m[1];
    if (n[0] === '2') return `0${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5)}`;
    return `0${n[0]} ${n.slice(1, 4)} ${n.slice(4)}`;
  }
  return text;
}

// 3 h · 1 h 30 min · 30 min
export function formatDuration(minutes) {
  const total = Math.round(Number(minutes) || 0);
  if (total <= 0) return '0 min';
  const h = Math.floor(total / 60), m = total % 60;
  return [h ? `${h} h` : null, m ? `${m} min` : null].filter(Boolean).join(' ');
}
