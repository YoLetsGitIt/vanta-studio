// "A day at the studio": short guides that point at the real screens. Each step can open a
// page (href) and highlight something on it (target: CSS selectors, first visible match
// wins). A step whose target isn't on screen (a phone layout, an empty schedule) shows in
// the middle instead, so a guide never gets stuck.

export const START_GUIDE_EVENT = 'vanta:start-guide';

export const GUIDES = [
  {
    id: 'morning',
    title: 'Start of the day',
    summary: 'Today’s schedule, what needs you, and adding a booking.',
    minutes: 1,
    steps: [
      { href: '/dashboard/schedule', target: ['[data-guide="today"]'], title: 'Today’s schedule', body: 'Schedule is your start page. Today brings you back to today’s chairs: every artist, every booking, and the gaps between them.' },
      { target: ['[data-guide="needs-action"]'], title: 'Needs action', body: 'Everything waiting on the studio, the longest-waiting first: requests to confirm, deposits to check, clients asking for a new time, walk-ins and sessions to finish. Click it for the full list, with the right button on each row (Confirm, Offer times, Record…). Work down it each morning.' },
      { title: 'Open any booking', body: 'Tap a booking on the schedule to see the client, their consent form, the deposit, notes and photos, and everything you can do with it.' },
      { target: ['[data-guide="new-appointment"]'], title: 'Add a booking', body: 'Booked over the phone or in person? Add it here. Pick the artist, time and client, and Vanta sends the client their confirmation and consent form.' },
    ],
  },
  {
    id: 'walkin',
    title: 'A walk-in comes in',
    summary: 'The walk-in QR code, the queue, and finishing the session.',
    minutes: 1,
    steps: [
      { href: '/dashboard/settings?tab=requests#walkins', target: ['[data-settings-section="walkins"]', '[data-tour-settings-tab="requests"]'], title: 'Your walk-in form', body: 'It’s in Settings → Bookings & walk-ins. Print the QR code from here and put it at the front desk. Walk-ins scan it, pick their artist and fill in their details and consent on their own phone.' },
      { href: '/dashboard/schedule', target: ['[data-guide="today"]'], title: 'They land on the schedule', body: 'A walk-in shows on today’s schedule straight away. Its length isn’t known yet, so it grows with the clock until the artist finishes. A piercer’s walk-in is always an hour.' },
      { target: ['[data-guide="needs-action"]'], title: 'Finish it', body: 'When they’re done, the walk-in shows under Finish up in Needs action, marked Walk-in. Open it and press Finish session (or press Record on the Needs action page) to record how long it took, the price and how it’s split.' },
    ],
  },
  {
    id: 'reschedule',
    title: 'A client wants to reschedule',
    summary: 'Requests for a new time, moving a booking yourself, and your notice period.',
    minutes: 1,
    steps: [
      { href: '/dashboard/schedule', target: ['[data-guide="needs-action"]'], title: 'New time requested', body: 'Clients can move a booking themselves once, inside your notice period. Where the artist takes instant bookings they pick a new open time on their own; otherwise they ask you, and it shows here under Reply to, marked New time, with their message.' },
      { title: 'Move it or offer times', body: 'Open the booking. Move booking lets you pick the new time, Offer times sends them a few options to choose from, and Can’t move it tells them it stays as booked.' },
      { title: 'Moving one yourself', body: 'Need to move one yourself? Open the booking and press Edit next to the time to change the date, time, length, artist or station.' },
      { href: '/dashboard/settings?tab=requests#cancelling', target: ['[data-settings-section="cancelling"]', '[data-tour-settings-tab="requests"]'], title: 'Your notice period', body: 'Settings → Bookings & walk-ins is where you set how much notice clients need to give to move or cancel, and whether they get their deposit back.' },
    ],
  },
  {
    id: 'end-of-day',
    title: 'End of the day',
    summary: 'Finishing sessions, recording payments and paying artists.',
    minutes: 1,
    steps: [
      { href: '/dashboard/schedule', target: ['[data-guide="needs-action"]'], title: 'Finish today’s sessions', body: 'Anything that has ended but isn’t finished shows under Finish up. Open the Needs action page and press Record on each one.' },
      { title: 'Record what was paid', body: 'Finish session records the final price, how the client paid the balance, the split between studio and artist, and a photo of the finished work.' },
      { href: '/dashboard/financial?tab=payouts', target: ['[data-guide="payouts-tab"]'], title: 'Pay your artists', body: 'Payouts shows what each artist is owed. An artist’s payout unlocks once every one of their finished sessions has its payment recorded.' },
    ],
  },
];

export const guideById = id => GUIDES.find(g => g.id === id);

export function startGuide(id) {
  window.dispatchEvent(new CustomEvent(START_GUIDE_EVENT, { detail: { id } }));
}
