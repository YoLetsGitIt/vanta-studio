'use client';

// A settings section that reads as one sentence ("Open Tue–Sat, 10am–6pm") with Change,
// and only shows its controls while you're changing it. It closes again once the change
// is saved (pass the section's "saved" flag as savedSignal), so the sentence never shows
// something that isn't saved yet.
import { useEffect, useState } from 'react';

// title + boxed: for a section that is its own card when open (draws the card while closed).
export default function SettingsSummary({ summary, label = 'Change', savedSignal, startOpen = false, title, boxed = false, children }) {
  const [open, setOpen] = useState(startOpen);
  useEffect(() => { if (savedSignal) setOpen(false); }, [savedSignal]);
  if (open) return children;
  const row = (
    <div className="settings-summary">
      <p>{summary}</p>
      <button type="button" className="studio-button studio-button--secondary studio-button--sm" onClick={() => setOpen(true)}>{label}</button>
    </div>
  );
  if (!boxed) return row;
  return (
    <section className="settings-summary-box">
      {title && <h2>{title}</h2>}
      {row}
    </section>
  );
}
