'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import { parseCSV } from '@/lib/csv';
import { useLanguage } from '@/lib/i18n';
import {
  CLIENT_FIELDS,
  APPOINTMENT_FIELDS,
  PRESETS,
  suggestMapping,
  suggestKind,
  suggestPreset,
} from '@/lib/importPresets';
import { prepareImport, importReportCSV } from '@/lib/prepareImport';
import { importStudioData, getStudioArtists, getMyStudioAccount } from '@/lib/api';
import { invalidatePrefix } from '@/lib/cache';
import styles from './ImportPage.module.css';
import DesktopOnly from '@/components/DesktopOnly';
import { formatAmount } from '@/lib/money.mjs';

const IMPORT_BACK = {
  clients: { href: '/dashboard/clients', label: 'Clients' },
  'setup-start': { href: '/dashboard/setup/start', label: 'Guided setup' },
  setup: { href: '/dashboard/setup', label: 'Setup' },
  account: { href: '/dashboard/settings?tab=account', label: 'Account settings' },
};

const CHUNK_SIZE = 200;
const UNASSIGNED = '';

function ImportIcon({ type = 'upload' }) {
  return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    {type === 'check' ? <path d="m5 12 4 4L19 6" /> : type === 'back' ? <path d="M20 12H4m6-6-6 6 6 6" /> : <><path d="M12 16V3m-5 5 5-5 5 5" /><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" /></>}
  </svg>;
}

export default function ImportPageGate() {
  return (
    <DesktopOnly feature="Importing clients" why="Importing means picking a CSV file and matching its columns, which needs a bigger screen.">
      <ImportPage />
    </DesktopOnly>
  );
}

function ImportPage() {
  const { t } = useLanguage();
  const [step, setStep] = useState('upload'); // upload | map | preview | importing | failed | done
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState([]);
  const [rows, setRows] = useState([]);
  const [kind, setKind] = useState('clients');
  const [preset, setPreset] = useState('generic');
  const [dayFirst, setDayFirst] = useState(true);
  const [timezone, setTimezone] = useState('');
  const [upcomingOnly, setUpcomingOnly] = useState(true);
  const [reviewTime, setReviewTime] = useState(Date.now);
  const [referenceError, setReferenceError] = useState('');
  const [referenceLoading, setReferenceLoading] = useState(true);
  const importRun = useRef(null);
  const [mapping, setMapping] = useState({});
  const [artists, setArtists] = useState([]);
  const [artistMap, setArtistMap] = useState({});
  const [progress, setProgress] = useState(0);
  const [importTotal, setImportTotal] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef(null);

  async function loadReferences() {
    setReferenceLoading(true);
    const [artistResult, accountResult] = await Promise.allSettled([getStudioArtists('approved'), getMyStudioAccount()]);
    if (artistResult.status === 'fulfilled') setArtists(artistResult.value.artists ?? []);
    if (accountResult.status === 'fulfilled') setTimezone(value => value || accountResult.value.studio?.timezone || '');
    setReferenceError([artistResult.status === 'rejected' && 'Could not load studio artists.', accountResult.status === 'rejected' && 'Could not load the studio timezone. Enter it below.'].filter(Boolean).join(' '));
    setReferenceLoading(false);
  }
  useEffect(() => { loadReferences(); }, []);

  const fields = kind === 'clients' ? CLIENT_FIELDS : APPOINTMENT_FIELDS;

  // ── Step 1: upload ──────────────────────────────────────────────────────────

  function handleFile(file) {
    if (!file) return;
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const { headers: h, rows: r } = parseCSV(String(reader.result));
        if (h.length === 0 || r.length === 0) {
          setError('Could not read any rows from that file.');
          return;
        }
        const guessedKind = suggestKind(h);
        const source = suggestPreset(h);
        setReviewTime(Date.now());
        setDayFirst(PRESETS[source].dayFirst);
        setArtistMap({});
        importRun.current = null;
        setFileName(file.name);
        setHeaders(h);
        setRows(r);
        setKind(guessedKind);
        setMapping(suggestMapping(h, guessedKind, source));
        setPreset(source);
        setStep('map');
      } catch (e) { setError(e.message); }
    };
    reader.onerror = () => setError('Could not read this file. Please choose it again.');
    reader.readAsText(file);
  }

  function applyPreset(p, k = kind) {
    setPreset(p);
    setDayFirst(PRESETS[p]?.dayFirst ?? true);
    setMapping(suggestMapping(headers, k, p));
  }

  // ── Distinct artist names (appointments) ────────────────────────────────────

  const artistNames = useMemo(() => {
    if (kind !== 'appointments' || !mapping.artist_name) return [];
    return [...new Set(rows.map(r => (r[mapping.artist_name] ?? '').trim()).filter(Boolean))];
  }, [kind, mapping.artist_name, rows]);

  // Auto-match artist names when the column or artist list changes.
  useEffect(() => {
    if (referenceLoading || artistNames.length === 0) return;
    setArtistMap(prev => {
      const next = { ...prev };
      for (const raw of artistNames) {
        if (next[raw] !== undefined) continue;
        const lower = raw.toLowerCase();
        const exact = artists.find(a => a.name?.toLowerCase() === lower);
        next[raw] = exact?.artistId ?? UNASSIGNED;
      }
      return next;
    });
  }, [artistNames, artists, referenceLoading]);

  // ── Step 3: build + validate normalized rows ────────────────────────────────

  const prepared = useMemo(() => prepareImport({ rows, mapping, kind, dayFirst, timezone, artistMap, upcomingOnly, now: reviewTime }),
    [rows, mapping, kind, dayFirst, timezone, artistMap, upcomingOnly, reviewTime]);
  const validRows = prepared.filter(p => p.errors.length === 0 && !p.excludedReason);
  const invalidRows = prepared.filter(p => p.errors.length > 0);
  const excludedRows = prepared.filter(p => p.errors.length === 0 && p.excludedReason);
  const unmappedHeaders = headers.filter(header => !Object.values(mapping).includes(header));
  const unassignedCount = kind === 'appointments' ? validRows.filter(p => !p.payload.artist_id).length : 0;
  let validTimezone = false;
  try { if (timezone.trim()) { new Intl.DateTimeFormat('en', { timeZone: timezone.trim() }).format(); validTimezone = true; } } catch {}

  function downloadReport(items, name) {
    const url = URL.createObjectURL(new Blob([importReportCSV(items, headers)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function runImport() {
    const run = importRun.current ?? { rows: validRows, next: 0, total: { imported: 0, linked: 0, skipped: 0, errors: [] } };
    importRun.current = run;
    setImportTotal(run.rows.length);
    setStep('importing');
    setError('');
    try {
      for (let i = run.next; i < run.rows.length; i += CHUNK_SIZE) {
        const chunk = run.rows.slice(i, i + CHUNK_SIZE).map(p => p.payload);
        const res = await importStudioData(kind === 'clients' ? { clients: chunk } : { appointments: chunk });
        const section = kind === 'clients' ? res.clients : res.appointments;
        if (!section || !Array.isArray(res.errors)) throw new Error('The server returned an incomplete import result. Retry to check the remaining rows.');
        run.total.imported += section.imported ?? 0;
        run.total.linked += section.linked ?? 0;
        run.total.skipped += section.skipped ?? 0;
        for (const e of res.errors) {
          run.total.errors.push({ ...e, ...run.rows[i + e.index], reason: e.reason });
        }
        run.next = Math.min(i + CHUNK_SIZE, run.rows.length);
        setProgress(run.next);
        for (const prefix of ['clients:', 'home:', 'schedule:', 'bookings:']) invalidatePrefix(prefix);
      }
      setResult({ ...run.total });
      setStep('done');
    } catch (e) {
      setError(`${e.message} Earlier batches have been saved. Retry resumes from the interrupted batch; records already saved are skipped.`);
      setStep('failed');
    }
  }

  function reset() {
    importRun.current = null;
    setProgress(0);
    setStep('upload');
    setFileName('');
    setHeaders([]);
    setRows([]);
    setMapping({});
    setArtistMap({});
    setResult(null);
    setError('');
    if (fileRef.current) fileRef.current.value = '';
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  const activeStage = step === 'upload' ? 0 : step === 'map' ? 1 : 2;
  // Back to where they came from (Clients, guided setup, Setup, Account settings), not always
  // Account settings. In-app links say so with ?from=; full page loads leave a referrer.
  const [back, setBack] = useState(IMPORT_BACK.clients);
  useEffect(() => {
    const from = new URLSearchParams(window.location.search).get('from');
    if (IMPORT_BACK[from]) { setBack(IMPORT_BACK[from]); return; }
    try {
      const ref = document.referrer ? new URL(document.referrer) : null;
      if (ref && ref.origin === window.location.origin) {
        const path = ref.pathname.replace(/\.html$/, '');
        const match = path.startsWith('/dashboard/setup/start') ? 'setup-start' : path.startsWith('/dashboard/setup') ? 'setup' : path.startsWith('/dashboard/settings') ? 'account' : path.startsWith('/dashboard/clients') ? 'clients' : null;
        if (match) setBack(IMPORT_BACK[match]);
      }
    } catch { /* no referrer: Clients */ }
  }, []);

  return (
    <div className={`${styles.page} studio-feature-page studio-import-page`}>
      <div className={`${styles.header} studio-feature-header`}>
        <div className={styles.headerInner}>
          <a className={styles.backLink} href={back.href}><ImportIcon type="back" /> {back.label}</a>
          <div className={styles.headingRow}>
            <div><h1 style={s.title}>{t('import_title')}</h1><p style={s.sub}>{t('import_desc')}</p></div>
            <ol className={styles.stages} aria-label="Import steps">
              {['Upload CSV', 'Match columns', 'Review & import'].map((label, index) => <li key={label} aria-current={index === activeStage && step !== 'done' ? 'step' : undefined} data-status={index < activeStage || step === 'done' ? 'complete' : index === activeStage ? 'current' : 'pending'}>
                <span className={styles.stageNumber} aria-hidden="true">{index < activeStage || step === 'done' ? <ImportIcon type="check" /> : index + 1}</span><span>{label}</span>
              </li>)}
            </ol>
          </div>
        </div>
      </div>

      <div className={`${styles.body} studio-feature-body`}>
        <div className={styles.content}>
        {error && <div role="alert" style={s.error}>{error}</div>}
        {referenceError && <div role="alert" style={s.error}>{referenceError} <button style={s.btnGhost} onClick={loadReferences}>Retry loading studio details</button></div>}

        {step === 'upload' && (
          <>
          <div className={styles.uploadLayout}>
            <section className={styles.uploadCard} aria-labelledby="csv-upload-title">
              <div className={styles.cardHeading}><h2 id="csv-upload-title">Bring your records across</h2><p>Upload your client list or bookings, one file at a time.</p></div>
              <div className={styles.sources} aria-label="Supported CSV sources">{['Acuity', 'Jotform', 'Google Forms', 'Square', 'Fresha', 'Other CSV'].map(source => <span key={source}>{source}</span>)}</div>
              <button
                type="button"
                className={styles.dropZone}
                data-dragging={dragging || undefined}
                aria-label="Choose a CSV file to import"
                onDragOver={e => { e.preventDefault(); setDragging(true); }}
                onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
                onDrop={e => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files?.[0]); }}
                onClick={() => fileRef.current?.click()}
              >
                <span className={styles.uploadIcon}><ImportIcon /></span>
                <span className={styles.dropTitle}>{dragging ? 'Drop your CSV to get started' : 'Drop your CSV file here'}</span>
                <span className={styles.dropDescription}>or choose a file from your computer</span>
                <span className={styles.chooseFile}>Choose CSV file <span aria-hidden="true">→</span></span>
              </button>
              <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={e => handleFile(e.target.files?.[0])} />
              <p className={styles.uploadFootnote}>CSV format · You&apos;ll review everything before importing.</p>
            </section>
            <aside className={styles.guide} aria-labelledby="import-guide-title">
              <span className={styles.eyebrow}>A SMOOTH START</span>
              <h2 id="import-guide-title">Before you import</h2>
              <ol>
                <li><span aria-hidden="true">01</span><div><h3>Clients first</h3><p>Start with your client list, then bring across upcoming bookings.</p></div></li>
                <li><span aria-hidden="true">02</span><div><h3>Check the details</h3><p>Match your artists and confirm the dates and studio timezone.</p></div></li>
                <li><span aria-hidden="true">03</span><div><h3>Review, then import</h3><p>Check the preview and any problem rows. Records are saved only after you confirm.</p></div></li>
              </ol>
            </aside>
          </div>
          <div className={styles.notes}>
            <section><h3>Using Jotform?</h3><p>Choose the submissions CSV. You can match custom question headings in the next step. Submission dates aren&apos;t booking dates.</p></section>
            <section><h3>Using Google Forms?</h3><p>Open the form&apos;s Responses, view them in Sheets, then choose File → Download → Comma-separated values. Your questions become the column headings; the Timestamp isn&apos;t a booking date.</p></section>
            <section><h3>Keep these records handy</h3><p>Signed forms, uploaded files, deposits, payments and balances aren&apos;t transferred by this tool. Keep the original records accessible.</p></section>
          </div>
          </>
        )}

        {step === 'map' && (
          <>
            <div className={styles.card}>
              <div style={s.cardTitle}>{fileName} · {rows.length} row{rows.length !== 1 ? 's' : ''}</div>
              <div style={s.controlRow}>
                <div style={s.control}>
                  <label style={s.label}>This file contains</label>
                  <div style={s.segmented}>
                    {['clients', 'appointments'].map(k => (
                      <button
                        key={k}
                        aria-pressed={kind === k}
                        style={{ ...s.segBtn, ...(kind === k ? s.segBtnActive : {}) }}
                        onClick={() => { setKind(k); setMapping(suggestMapping(headers, k, preset)); }}
                      >
                        {k === 'clients' ? 'Clients' : 'Bookings'}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={s.control}>
                  <label htmlFor="import-source" style={s.label}>{t('import_source')}</label>
                  <select id="import-source" style={s.select} value={preset} onChange={e => applyPreset(e.target.value)}>
                    {Object.entries(PRESETS).map(([key, p]) => (
                      <option key={key} value={key}>{p.label}</option>
                    ))}
                  </select>
                </div>
                <div style={s.control}>
                  <label style={s.label}>{t('import_date_format')}</label>
                  <div style={s.segmented}>
                    <button aria-pressed={dayFirst} style={{ ...s.segBtn, ...(dayFirst ? s.segBtnActive : {}) }} onClick={() => setDayFirst(true)}>DD/MM/YYYY</button>
                    <button aria-pressed={!dayFirst} style={{ ...s.segBtn, ...(!dayFirst ? s.segBtnActive : {}) }} onClick={() => setDayFirst(false)}>MM/DD/YYYY</button>
                  </div>
                </div>
              </div>
              {kind === 'appointments' && <>
                <label style={{ ...s.control, flex: 'none' }}>
                  <span style={s.label}>Studio timezone for dates without an offset</span>
                  <input aria-label="Import timezone" list="import-timezones" style={s.select} value={timezone} onChange={e => setTimezone(e.target.value)} placeholder="Australia/Melbourne" />
                  <datalist id="import-timezones">{['Australia/Melbourne', 'Australia/Sydney', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Perth', 'Australia/Darwin', 'Australia/Hobart', 'Pacific/Auckland', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'UTC'].map(zone => <option key={zone} value={zone} />)}</datalist>
                </label>
                {!validTimezone && <p style={s.cardSub}>Enter a valid timezone before previewing bookings.</p>}
                <label style={s.label}><input type="checkbox" checked={upcomingOnly} onChange={e => setUpcomingOnly(e.target.checked)} /> Import upcoming, active bookings only</label>
                <p style={s.cardSub}>Past, cancelled, completed and no-show bookings will be excluded when this is checked. A timezone column or UTC offset in the file takes priority.</p>
              </>}
            </div>

            <div className={styles.card}>
              <div style={s.cardTitle}>{t('import_map_cols')}</div>
              <div style={s.mapGrid}>
                {fields.map(f => (
                  <div key={f.key} style={s.mapRow}>
                    <span style={s.mapField}>
                      {f.label}
                      {f.hint && <span style={s.mapHint}> — {f.hint}</span>}
                    </span>
                    <select
                      aria-label={`CSV column for ${f.label}`}
                      style={s.select}
                      value={mapping[f.key] ?? ''}
                      onChange={e => setMapping(m => ({ ...m, [f.key]: e.target.value || undefined }))}
                    >
                      <option value="">— not imported —</option>
                      {headers.map(h => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {kind === 'appointments' && artistNames.length > 0 && (
              <div className={styles.card}>
                <div style={s.cardTitle}>{t('import_match_artists')}</div>
                <p style={s.cardSub}>Match names found in the file to artists in your studio. Unmatched bookings import as unassigned.</p>
                <div style={s.mapGrid}>
                  {artistNames.map(raw => (
                    <div key={raw} style={s.mapRow}>
                      <span style={s.mapField}>{raw}</span>
                      <select
                        aria-label={`Studio artist matching ${raw}`}
                        style={s.select}
                        value={artistMap[raw] ?? UNASSIGNED}
                        onChange={e => setArtistMap(m => ({ ...m, [raw]: e.target.value }))}
                      >
                        <option value={UNASSIGNED}>{t('import_unassigned')}</option>
                        {artists.map(a => <option key={a.artistId} value={a.artistId}>{a.name}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={s.btnRow}>
              <button style={s.btnGhost} onClick={reset}>{t('import_start_over')}</button>
              <button style={{ ...s.btnPrimary, ...((referenceLoading || (kind === 'appointments' && !validTimezone)) ? s.btnDisabled : {}) }} disabled={referenceLoading || (kind === 'appointments' && !validTimezone)} onClick={() => { setReviewTime(Date.now()); setStep('preview'); }}>{t('import_preview')}</button>
            </div>
          </>
        )}

        {step === 'preview' && (
          <>
            <div className={styles.card}>
              <div style={s.cardTitle}>{fileName} · {PRESETS[preset].label}</div>
              {kind === 'appointments' && <p style={s.cardSub}>Timezone: {timezone}. {upcomingOnly ? 'Upcoming active bookings only.' : 'All booking dates and statuses.'} {unassignedCount} ready bookings will be unassigned; review artist matching if needed.</p>}
              <p style={s.cardSub}>Existing matching clients and imported bookings are skipped. Existing client details are kept when a contact matches.</p>
              {unmappedHeaders.length > 0 && <p style={s.cardSub}>Columns not imported: {unmappedHeaders.join(', ')}</p>}
              {kind === 'appointments' && <p style={s.cardSub}>Prices become each upcoming booking’s price. Deposits, payments and balances are not transferred.</p>}
            </div>
            <div style={s.statRow}>
              <div style={s.statCard}>
                <span style={s.statValue}>{validRows.length}</span>
                <span style={s.statLabel}>{t('import_rows_ready')}</span>
              </div>
              <div style={s.statCard}>
                <span style={{ ...s.statValue, color: invalidRows.length ? '#e86f6f' : 'var(--text)' }}>{invalidRows.length}</span>
                <span style={s.statLabel}>{t('import_rows_problems')}</span>
              </div>
            </div>

            {excludedRows.length > 0 && <div className={styles.card}>
              <div style={s.cardTitle}>{excludedRows.length} rows excluded</div>
              <p style={s.cardSub}>{Object.entries(excludedRows.reduce((counts, p) => ({ ...counts, [p.excludedReason]: (counts[p.excludedReason] || 0) + 1 }), {})).map(([reason, count]) => `${reason}: ${count}`).join(' · ')}</p>
              <button style={s.btnGhost} onClick={() => downloadReport(excludedRows, 'excluded-import-rows.csv')}>Download excluded rows</button>
            </div>}
            {invalidRows.length > 0 && (
              <div className={styles.card}>
                <div style={s.cardTitle}>Problems · these rows will not be imported</div>
                <button style={s.btnGhost} onClick={() => downloadReport(invalidRows, 'import-problems.csv')}>Download all problems</button>
                <div style={s.problemList}>
                  {invalidRows.slice(0, 20).map(p => (
                    <div key={p.line} style={s.problemRow}>
                      <span style={s.problemLine}>Line {p.line}</span>
                      <span style={s.problemReason}>{p.errors.join(', ')}</span>
                    </div>
                  ))}
                  {invalidRows.length > 20 && <span style={s.cardSub}>…and {invalidRows.length - 20} more</span>}
                </div>
              </div>
            )}

            <div className={styles.card}>
              <div style={s.cardTitle}>Preview</div>
              <div style={{ overflowX: 'auto' }}>
                <table aria-label="Import preview" style={s.table}>
                  <thead>
                    <tr>
                      {previewColumns(kind, timezone, artists).map(c => <th key={c.key} scope="col" style={s.th}>{c.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {validRows.slice(0, 50).map(p => (
                      <tr key={p.line}>
                        {previewColumns(kind, timezone, artists).map(c => (
                          <td key={c.key} style={s.td}>{c.render(p.payload)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {validRows.length > 50 && <span style={s.cardSub}>Showing first 50 of {validRows.length}</span>}
            </div>

            <div style={s.btnRow}>
              <button style={s.btnGhost} onClick={() => setStep('map')}>{t('back')}</button>
              <button
                style={{ ...s.btnPrimary, ...(validRows.length === 0 ? s.btnDisabled : {}) }}
                disabled={validRows.length === 0}
                onClick={runImport}
              >
                {t('import_import_btn')} {validRows.length} row{validRows.length !== 1 ? 's' : ''}
              </button>
            </div>
          </>
        )}

        {step === 'failed' && <div className={styles.card}>
          <div style={s.cardTitle}>Import interrupted</div>
          <p style={s.cardSub}>{progress} of {importTotal} rows processed in completed batches. Keep this page open to resume.</p>
          <div style={s.btnRow}><button style={s.btnGhost} onClick={reset}>Start another import</button><button style={s.btnPrimary} onClick={runImport}>Retry remaining batches</button></div>
        </div>}

        {step === 'importing' && (
          <div className={styles.card}>
            <div style={s.cardTitle}>{t('import_importing')}</div>
            <div role="progressbar" aria-label="Import progress" aria-valuemin={0} aria-valuemax={importTotal} aria-valuenow={Math.min(progress, importTotal)} style={s.progressTrack}>
              <div style={{ ...s.progressFill, width: `${Math.round((progress / Math.max(importTotal, 1)) * 100)}%` }} />
            </div>
            <span role="status" style={s.cardSub}>{Math.min(progress, importTotal)} / {importTotal} rows</span>
          </div>
        )}

        {step === 'done' && result && (
          <>
            <div className={styles.finished} role="status"><span><ImportIcon type="check" /></span><div><h2>Import finished</h2><p>Review the results below, then bring across your next file when you&apos;re ready.</p></div></div>
            <div style={s.statRow}>
              <div style={s.statCard}>
                <span style={{ ...s.statValue, color: '#4cc98a' }}>{result.imported}</span>
                <span style={s.statLabel}>{t('import_imported')}</span>
              </div>
              <div style={s.statCard}>
                <span style={s.statValue}>{result.linked}</span>
                <span style={s.statLabel}>{t('import_linked')}</span>
              </div>
              <div style={s.statCard}>
                <span style={s.statValue}>{result.skipped}</span>
                <span style={s.statLabel}>{t('import_skipped')}</span>
              </div>
            </div>

            {result.errors.length > 0 && (
              <div className={styles.card}>
                <div style={s.cardTitle}>Rows the server could not import</div>
                <button style={s.btnGhost} onClick={() => downloadReport(result.errors, 'server-import-problems.csv')}>Download all server errors</button>
                <div style={s.problemList}>
                  {result.errors.slice(0, 20).map((e, i) => (
                    <div key={i} style={s.problemRow}>
                      <span style={s.problemLine}>{e.line ? `Line ${e.line}` : `Row ${e.index + 1}`}</span>
                      <span style={s.problemReason}>{e.reason}</span>
                    </div>
                  ))}
                  {result.errors.length > 20 && <span style={s.cardSub}>…and {result.errors.length - 20} more</span>}
                </div>
              </div>
            )}

            <div style={s.btnRow}>
              <button style={s.btnPrimary} onClick={reset}>Import another file</button>
            </div>
          </>
        )}
        </div>
      </div>
    </div>
  );
}

function previewColumns(kind, timezone, artists) {
  if (kind === 'clients') {
    return [
      { key: 'name',  label: 'Name',  render: p => p.name },
      { key: 'email', label: 'Email', render: p => p.email || '—' },
      { key: 'phone', label: 'Phone', render: p => p.phone || '—' },
      { key: 'dob',   label: 'DOB',   render: p => p.dob || '—' },
      { key: 'notes', label: 'Notes', render: p => p.notes || '—' },
    ];
  }
  return [
    { key: 'client', label: 'Client', render: p => p.client_name || p.client_email || p.client_phone },
    { key: 'when',   label: 'When',   render: p => p.chosen_time ? new Date(p.chosen_time).toLocaleString('en-AU', { timeZone: timezone.trim(), day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—' },
    { key: 'artist', label: 'Artist', render: p => artists.find(a => a.artistId === p.artist_id)?.name || 'Unassigned' },
    { key: 'duration', label: 'Minutes', render: p => p.duration_minutes ?? '—' },
    { key: 'status', label: 'Status', render: p => p.status },
    { key: 'price',  label: 'Price',  render: p => p.price != null ? formatAmount(p.price) : '—' },
    { key: 'design', label: 'Service', render: p => p.design_details || '—' },
  ];
}

const s = {
  title: { fontSize: '1.4rem', fontWeight: 600, color: 'var(--text)', letterSpacing: '-0.035em', margin: 0 },
  sub: { fontSize: '0.8rem', color: 'var(--text-dim)', lineHeight: 1.6, margin: '0.4rem 0 0' },

  error: {
    background: 'rgba(232,111,111,0.08)', border: '1px solid rgba(232,111,111,0.35)',
    borderRadius: 10, padding: '0.7rem 1rem', color: '#e86f6f', fontSize: '0.82rem',
  },

  cardTitle: { fontSize: '0.88rem', fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' },
  cardSub: { fontSize: '0.77rem', color: 'var(--text-dim)', lineHeight: 1.7, margin: 0 },

  controlRow: { display: 'flex', gap: '1.5rem', flexWrap: 'wrap' },
  control: { display: 'flex', flex: '1 1 200px', minWidth: 0, flexDirection: 'column', gap: '0.45rem' },
  label: { fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-secondary)' },
  segmented: { display: 'flex', gap: 4, background: 'var(--bg-chip)', borderRadius: 8, padding: 3 },
  segBtn: {
    background: 'transparent', border: 'none', borderRadius: 6, padding: '0.45rem 0.7rem', minHeight: 36,
    fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', cursor: 'pointer',
  },
  segBtnActive: { background: 'var(--bg-card)', color: 'var(--text)', boxShadow: '0 1px 2px rgba(0,0,0,0.15)' },
  select: {
    background: 'var(--bg-chip)', border: '1px solid var(--border)', borderRadius: 8,
    color: 'var(--text)', fontSize: '0.78rem', padding: '0.6rem 0.7rem', minHeight: 42, minWidth: 180, maxWidth: '100%',
  },

  mapGrid: { display: 'flex', flexDirection: 'column', gap: '0.45rem' },
  mapRow: { display: 'flex', alignItems: 'center', gap: '0.5rem 1rem', justifyContent: 'space-between', flexWrap: 'wrap', padding: '0.4rem 0' },
  mapField: { fontSize: '0.8rem', color: 'var(--text-dim)', fontWeight: 500 },
  mapHint: { fontSize: '0.7rem', color: 'var(--text-ghost)', fontWeight: 400 },

  statRow: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' },
  statCard: {
    background: 'var(--bg-card)', border: '1px solid var(--border-faint)', borderRadius: 12,
    padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.3rem',
  },
  statValue: { fontSize: '2.2rem', fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.03em', lineHeight: 1 },
  statLabel: { fontSize: '0.75rem', color: 'var(--text-faint)', fontWeight: 500 },

  problemList: { display: 'flex', flexDirection: 'column', gap: '0.3rem' },
  problemRow: { display: 'flex', gap: '0.85rem', alignItems: 'baseline' },
  problemLine: { fontSize: '0.75rem', fontWeight: 600, color: '#e86f6f', minWidth: 64, flexShrink: 0 },
  problemReason: { fontSize: '0.78rem', color: 'var(--text-secondary)' },

  table: { width: '100%', borderCollapse: 'collapse' },
  th: {
    textAlign: 'left', fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-secondary)',
    padding: '0.35rem 0.6rem', borderBottom: '1px solid var(--border-faint)', whiteSpace: 'nowrap',
  },
  td: {
    fontSize: '0.78rem', color: 'var(--text-dim)', padding: '0.35rem 0.6rem',
    borderBottom: '1px solid var(--border-faint)', maxWidth: 220,
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },

  btnRow: { display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.6rem', paddingBottom: '1rem' },
  btnGhost: {
    background: 'var(--bg-chip)', border: '1px solid var(--border)', borderRadius: 8,
    color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600, padding: '0.6rem 1rem', minHeight: 42, cursor: 'pointer',
  },
  btnPrimary: {
    background: 'var(--text)', border: 'none', borderRadius: 8,
    color: 'var(--bg-base)', fontSize: '0.8rem', fontWeight: 700, padding: '0.6rem 1.1rem', minHeight: 42, cursor: 'pointer',
  },
  btnDisabled: { opacity: 0.4, cursor: 'not-allowed' },

  progressTrack: { height: 8, background: 'var(--bg-chip)', borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: '100%', background: 'var(--accent)', transition: 'width 0.2s' },
};
