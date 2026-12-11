'use client';

// Practice booking: a pretend booking the studio takes from request to payout on the real
// screens. It only ever exists in this browser tab. While a practice is running, requests
// about the practice booking are answered here, and the schedule, Needs action and payouts
// lists get it added. Nothing about it reaches the backend, so nothing is saved, emailed,
// texted, synced or counted. Its id isn't a real booking, so even a request that slipped
// past this file would only get "not found".
import { forgetBookings } from './bookingCache';
import { invalidatePrefix } from './cache';
import { PRACTICE_ID, PRACTICE_ARTIST_ID, PRACTICE_EMAIL, STAGES, applyPractice, makePracticeFetch } from './practice-core.mjs';

export { PRACTICE_ID, PRACTICE_ARTIST_ID, PRACTICE_EMAIL, STAGES, applyPractice };

export const PRACTICE_EVENT = 'vanta:practice-changed';
const KEY = 'vanta-practice';


export function practiceState() {
  try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; }
}

function save(state) {
  try { state ? sessionStorage.setItem(KEY, JSON.stringify(state)) : sessionStorage.removeItem(KEY); } catch { /* private mode */ }
  invalidatePrefix('bookings:'); invalidatePrefix('schedule:'); invalidatePrefix('dashboard:');
  forgetBookings();
  window.dispatchEvent(new Event(PRACTICE_EVENT));
  window.dispatchEvent(new Event('vanta:attention-changed'));
}

export function updatePractice(change) {
  const state = practiceState();
  if (!state) return null;
  const next = typeof change === 'function' ? change(state) : { ...state, ...change };
  save(next);
  return next;
}

export function endPractice() { save(null); }

function tomorrowAt(hour) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

// Starts a practice: picks one of the studio's artists (or a pretend one if there are
// none yet), makes the request and opens it on the schedule.
export async function startPractice() {
  const { getStudioArtists, getMyStudioAccount } = await import('./api');
  const [artists, account] = await Promise.all([
    getStudioArtists('approved').then(d => d.artists ?? []).catch(() => []),
    getMyStudioAccount().catch(() => null),
  ]);
  const artist = artists.find(a => a.serviceType !== 'piercing') ?? artists[0];
  const now = new Date().toISOString();
  const booking = {
    id: PRACTICE_ID,
    artist_id: artist?.artistId ?? PRACTICE_ARTIST_ID,
    artist_name: artist?.name ?? 'Sam (practice artist)',
    studio_id: account?.studio_id ?? account?.studio?.id ?? null,
    requester_name: 'Jamie Practice',
    requester_email: PRACTICE_EMAIL,
    requester_phone: null,
    session_type: 'tattoo',
    design_details: 'Practice booking: a fine-line swallow on the inner forearm, about 8 cm, black and grey.',
    body_location: 'Inner forearm',
    color: 'black_and_grey',
    size: '8', size_unit: 'cm',
    additional_notes: 'This is a pretend client. Nothing you do here is saved or sent.',
    status: 'pending',
    source: 'studio',
    proposed_time_primary: tomorrowAt(11),
    proposed_time_alt: tomorrowAt(14),
    proposed_duration_minutes: 120,
    estimated_quote: 300,
    deposit_required: true,
    deposit_amount: 100,
    deposit_payable: true,
    chosen_time: null,
    reference_images: [],
    is_repeat_customer: false,
    created_at: now, updated_at: now,
    appointment_type_id: null, availability_request: null, reschedule_request: null,
  };
  save({ stage: 'request', booking, fakeArtist: !artist, studioCut: Number(account?.studio?.studio_cut_percent ?? 0), splits: [] });
  return booking;
}

let installed = false;

// Installed once by the dashboard layout. Does nothing unless a practice is running.
export function installPracticeFetch() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.fetch = makePracticeFetch({ real: window.fetch.bind(window), getState: practiceState, update: updatePractice });
}
