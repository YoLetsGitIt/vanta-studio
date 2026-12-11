// Short how-to videos for the Help page, narrated by Matthew. Scripts live in
// help-videos/scripts.md; recordings are added with scripts/import-help-video.sh, which
// fills in lib/helpVideoFiles.json. A video with no recording yet shows as "Coming soon".
import FILES from './helpVideoFiles.json';

const VIDEOS = [
  { id: 'setup', title: 'Set up your studio in 10 minutes', topic: 'Getting started', keywords: 'setup hours artists stripe booking link checklist' },
  { id: 'invite-artists', title: 'Bring your artists in with your studio code', topic: 'Getting started', keywords: 'artists invite studio code join app' },
  { id: 'import', title: 'Import your clients from Acuity, Jotform or a spreadsheet', topic: 'Getting started', keywords: 'import csv acuity jotform square fresha clients' },
  { id: 'requests', title: 'Confirm a booking request or offer times', topic: 'Bookings', keywords: 'request confirm offer times pending needs action' },
  { id: 'new-appointment', title: 'Add an appointment yourself', topic: 'Bookings', keywords: 'new appointment phone manual booking' },
  { id: 'walkins', title: 'Walk-ins, from the QR code to finished', topic: 'Bookings', keywords: 'walk-in qr code queue finish' },
  { id: 'consent', title: 'Build your consent form and check it’s signed', topic: 'Bookings', keywords: 'consent form sign template' },
  { id: 'reschedule', title: 'Reschedules and cancellations', topic: 'Bookings', keywords: 'reschedule move cancel refund notice policy' },
  { id: 'deposits', title: 'Take deposits with Stripe', topic: 'Money', keywords: 'deposit stripe card payment booking fee' },
  { id: 'complete', title: 'Mark as Complete and record payments', topic: 'Money', keywords: 'mark as complete finish split payment photo' },
  { id: 'payouts', title: 'Pay your artists', topic: 'Money', keywords: 'payout pay artists locked record' },
];

export const HELP_VIDEOS = VIDEOS.map(v => ({ ...v, ...(FILES[v.id] ?? {}) }));
