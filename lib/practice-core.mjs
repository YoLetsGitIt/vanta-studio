// Practice booking core (no browser or app imports, so it can be tested in Node):
// the pretend booking's state changes, and the fetch wrapper that answers for it.
// lib/practice.js wires it to sessionStorage and the dashboard.

export const PRACTICE_ID = '0000feed-0000-4000-8000-00000000a11c';
export const PRACTICE_ARTIST_ID = '0000feed-0000-4000-8000-0000000a7157';
export const PRACTICE_EMAIL = 'jamie.practice@test.vanta.invalid';
export const STAGES = ['request', 'booked', 'paid', 'signed', 'session', 'done', 'payout'];

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function scheduleEntry(b) {
  const time = b.chosen_time ?? b.proposed_time_primary;
  return {
    artistId: b.artist_id, artistName: b.artist_name, bookingId: b.id, clientName: b.requester_name,
    requesterEmail: b.requester_email, chosenTime: time, date: time?.slice(0, 10),
    durationMins: b.proposed_duration_minutes, status: b.status, sessionType: b.session_type, source: b.source,
  };
}

export function applyPractice(state, action, body = {}) {
  const b = { ...state.booking, updated_at: new Date().toISOString() };
  let stage = state.stage;
  if (['accept', 'confirm', 'book-time', 'offer-times'].includes(action)) {
    b.chosen_time = body.chosen_time ?? body.times?.[0] ?? b.proposed_time_primary;
    if (body.duration_minutes) b.proposed_duration_minutes = body.duration_minutes;
    if (body.estimated_quote != null) b.estimated_quote = body.estimated_quote;
    if (body.artist_id) b.artist_id = body.artist_id;
    b.status = 'confirmed'; b.confirmed_at = b.updated_at;
    if (stage === 'request') stage = 'booked';
  } else if (action === 'outcome') {
    b.status = 'completed';
    b.outcome = body.outcome; b.outcome_recorded_at = b.updated_at;
    b.final_price = body.final_price ?? b.estimated_quote;
    if (body.duration_minutes) b.proposed_duration_minutes = body.duration_minutes;
    stage = 'done';
    return { ...state, booking: b, stage, splits: body.payment_splits ?? [] };
  } else if (action === '') {
    // Edit booking: the time, length or artist.
    if (body.chosen_time) b.chosen_time = body.chosen_time;
    if (body.duration_minutes) b.proposed_duration_minutes = body.duration_minutes;
    if (body.artist_id) b.artist_id = body.artist_id;
  } else if (action === 'deposit-received') {
    b.deposit_paid_at = b.deposit_confirmed_at = b.updated_at;
    if (stage === 'booked') stage = 'paid';
  } else if (action === 'cancel-deposit') {
    b.deposit_required = false;
    if (stage === 'booked') stage = 'paid';
  } else if (action === 'reject' || action === 'cancel') {
    b.status = action === 'reject' ? 'rejected' : 'cancelled';
    stage = 'stopped';
  }
  return { ...state, booking: b, stage };
}

// Wraps fetch: passes everything through unless a practice is running.
//   real(input, init)  the real fetch
//   getState()         the practice state, or null
//   update(change)     saves a change (object or function of the state), returns the new state
export function makePracticeFetch({ real, getState, update }) {
  return async (input, init = {}) => {
    const state = getState();
    if (!state) return real(input, init);
    const url = typeof input === 'string' ? input : input?.url ?? '';
    const method = (init.method || (typeof input !== 'string' && input?.method) || 'GET').toUpperCase();
    const body = typeof init.body === 'string' ? init.body : '';
    let parsed = {};
    try { parsed = body ? JSON.parse(body) : {}; } catch { /* not JSON */ }

    // Pretend photo upload.
    if (url.startsWith('practice://')) return new Response(null, { status: 200 });

    // Anything about the practice booking stays here.
    if (url.includes(PRACTICE_ID) || body.includes(PRACTICE_ID)) {
      const path = url.split('?')[0];
      const sub = path.split(`${PRACTICE_ID}`)[1]?.replace(/^\//, '') ?? '';
      if (method === 'GET') {
        if (!path.includes(PRACTICE_ID)) return json(path.endsWith('/studio/me/notes') ? { notes: [] } : { error: 'Not part of the practice booking' }, path.endsWith('/studio/me/notes') ? 200 : 404);
        if (sub === '') return json(state.booking);
        if (sub === 'payment') return json({ splits: state.splits, all_splits: state.splits });
        return json({ error: 'Not part of the practice booking' }, 404);
      }
      // A note on the practice booking: shown, never saved.
      if (path.endsWith('/studio/me/notes')) return json({ note: { id: `practice-note-${Date.now()}`, content: parsed.content ?? '', created_at: new Date().toISOString() } });
      if (sub === 'work-photos/sign') return json({ uploads: (parsed.files ?? [{}]).map((_, i) => ({ upload_url: `practice://photo-${i}`, path: `practice/photo-${i}.jpg` })) });
      if (sub === 'payment') { const next = update({ splits: parsed.splits ?? [] }); return json({ splits: next.splits, all_splits: next.splits }); }
      if (!path.includes(PRACTICE_ID)) return json({});
      const action = sub.split('/')[0];
      const next = update(s => applyPractice(s, action, parsed));
      return json(next?.booking ?? {});
    }

    if (method !== 'GET') return real(input, init);
    const b = state.booking;
    const path = url.split('?')[0];

    // The real lists, with the practice booking added.
    if (path.endsWith('/studio/me/schedule')) {
      const res = await real(input, init);
      if (!res.ok || !b.chosen_time && !b.proposed_time_primary) return res;
      const data = await res.clone().json().catch(() => null);
      if (!data) return res;
      const entry = scheduleEntry(b);
      const inRange = !data.start || (entry.date >= data.start && entry.date <= (data.end ?? data.start));
      return json({ ...data, entries: [...(data.entries ?? []).filter(e => e.bookingId !== PRACTICE_ID), ...(inRange && b.status !== 'cancelled' && b.status !== 'rejected' ? [entry] : [])] });
    }
    if (path.endsWith('/studio/me/dashboard-attention')) {
      const res = await real(input, init);
      const data = res.ok ? await res.clone().json().catch(() => null) : null;
      if (!data) return res;
      const show = ['pending', 'requires_confirmation'].includes(b.status);
      return json({ ...data, bookings: [...(show ? [b] : []), ...(data.bookings ?? [])] });
    }
    if (path.endsWith('/studio/me/bookings') && !url.includes('walkins')) {
      const res = await real(input, init);
      const data = res.ok ? await res.clone().json().catch(() => null) : null;
      if (!data || !Array.isArray(data.bookings)) return res;
      return json({ ...data, bookings: [b, ...data.bookings] });
    }
    if (path.endsWith('/studio/me/artists') && state.fakeArtist) {
      const res = await real(input, init);
      const data = res.ok ? await res.clone().json().catch(() => null) : null;
      if (!data || url.includes('status=pending') || url.includes('status=removed')) return res;
      const fake = { id: PRACTICE_ARTIST_ID, artistId: PRACTICE_ARTIST_ID, name: b.artist_name, email: 'sam.practice@test.vanta.invalid', speciality: [], studioType: 'resident', serviceType: 'tattoo', status: 'approved', acceptingBookings: true, createdAt: b.created_at };
      return json({ ...data, artists: [...(data.artists ?? []), fake] });
    }
    if (path.endsWith('/studio/me/clients/consents') && decodeURIComponent(url).includes(PRACTICE_EMAIL) && ['signed', 'session', 'done', 'payout'].includes(state.stage)) {
      const res = await real(input, init);
      const data = res.ok ? await res.clone().json().catch(() => ({})) : {};
      const version = data.current_version ?? '1';
      return json({ ...data, current_version: version, consents: { ...(data.consents ?? {}), [PRACTICE_EMAIL]: { consent_version: version, signed_at: state.signedAt ?? new Date().toISOString() } } });
    }
    if (path.endsWith('/studio/me/payouts') && ['done', 'payout'].includes(state.stage) && b.final_price) {
      const res = await real(input, init);
      const data = res.ok ? await res.clone().json().catch(() => null) : null;
      if (!data) return res;
      const share = Math.round(Number(b.final_price) * (1 - state.studioCut / 100) * 100) / 100;
      const rows = [...(data.payouts ?? [])];
      const i = rows.findIndex(r => r.artist_id === b.artist_id);
      if (i >= 0) rows[i] = { ...rows[i], total_earned: rows[i].total_earned + Number(b.final_price), artist_payout: (rows[i].artist_payout ?? 0) + share, outstanding: rows[i].outstanding + share };
      else rows.push({ artist_id: b.artist_id, artist_name: b.artist_name, total_earned: Number(b.final_price), earned_studio: Number(b.final_price), earned_personal: 0, artist_payout: share, reimbursed: 0, total_paid: 0, outstanding: share, last_paid_at: null, incomplete_recordings: 0 });
      return json({ ...data, payouts: rows });
    }
    return real(input, init);
  };
}
