// Needs action: one row per client (see lib/needsAction.js).
// One row per client: their jobs together, in the first section any of them is in (Reply
// to before Finish up before Money), the button for the first job and the others listed.
// Artists and reimbursements aren't clients and stay as they are.
export function mergeByClient(items, bookings = [], order = ['reply', 'finish', 'money']) {
  const emailOf = new Map(bookings.map(b => [b.id, String(b.requester_email ?? '').trim().toLowerCase()]));
  // Sessions to record each need their own Record: they only take in other jobs on the
  // same booking (its unpaid deposit), never another session of the same client.
  const recordIds = new Set(items.filter(i => i.record).map(i => i.id));
  const keyOf = item => {
    if (!item.booking) return item.key;
    if (recordIds.has(item.id)) return `booking:${item.id}`;
    const email = emailOf.get(item.id) || String(item.booking.requester_email ?? '').trim().toLowerCase();
    return email ? `client:${email}` : `booking:${item.id}`;
  };
  const rank = item => order.indexOf(item.section);
  const groups = new Map();
  [...items].sort((a, b) => rank(a) - rank(b)).forEach(item => {
    const key = keyOf(item);
    const row = groups.get(key);
    if (!row) { groups.set(key, { ...item, also: [] }); return; }
    row.also.push({ kind: item.kind, id: item.id, detail: item.detail });
    // Waiting since the oldest of them; the most urgent colour.
    if (item.since && (!row.since || new Date(item.since) < new Date(row.since))) { row.since = item.since; row.age = item.age; }
    if (item.tone === 'danger' || (item.tone === 'warning' && row.tone !== 'danger')) row.tone = item.tone;
  });
  return [...groups.values()];
}
