import { sessionPhase } from './paymentsToRecord.mjs';

// Shared status → colour/label maps for booking rows, detail panels and
// approval (artist / studio application) badges.

const semanticStatus = tone => ({
  bg: `var(--color-${tone}-surface)`,
  text: `var(--color-${tone})`,
  border: `var(--color-${tone}-border)`,
});
const neutralStatus = { bg: 'var(--bg-chip)', text: 'var(--text-muted)', border: 'var(--border)' };

export const STATUS_COLORS = {
  pending: semanticStatus('warning'),
  awaiting_payment: semanticStatus('warning'),
  awaiting_deposit: semanticStatus('warning'),
  requires_confirmation: semanticStatus('info'),
  confirmed: semanticStatus('success'),
  completed: semanticStatus('success'),
  cancelled: neutralStatus,
  deposit_expired: semanticStatus('danger'),
  // Not stored statuses: how a booking reads right now (displayStatusOf).
  in_progress: semanticStatus('info'),
  to_finish: semanticStatus('warning'),
  no_show: neutralStatus,
};

const STATUS_FALLBACK = neutralStatus;

export function statusColors(status) {
  return STATUS_COLORS[status] ?? STATUS_FALLBACK;
}

const STATUS_LABELS = {
  pending:               'Request',
  awaiting_payment:      'Waiting on client',
  awaiting_deposit:      'Waiting on client',
  requires_confirmation: 'To confirm',
  confirmed:             'Confirmed',
  completed:             'Done',
  cancelled:             'Cancelled',
  deposit_expired:       'Deposit expired',
  in_progress:           'In progress',
  to_finish:             'To finish',
  no_show:               'No-show',
};

// How a booking reads right now: a confirmed session is "In progress" during its time and
// "To finish" once its end time has passed (lib/paymentsToRecord sessionPhase); a finished
// one is "Done" or "No-show".
export function displayStatusOf(b, now = Date.now()) {
  if (!b) return null;
  if (b.status === 'completed' && b.outcome === 'no_show') return 'no_show';
  const phase = sessionPhase(b, now);
  if (phase === 'in_progress' || phase === 'to_finish') return phase;
  return b.status;
}

export function statusLabel(status) {
  return STATUS_LABELS[status] ?? capitalise(status);
}

export function capitalise(str) {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
}

// Artist join requests and studio account applications.
export const APPROVAL_STATUS_COLORS = {
  pending: semanticStatus('warning'),
  approved: semanticStatus('success'),
  rejected: semanticStatus('danger'),
  removed: neutralStatus,
};
