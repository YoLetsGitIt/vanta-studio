'use client';

// Runs a "day at the studio" guide (lib/helpGuides.js) over the real dashboard: opens each
// step's page, rings the thing it's about and puts the explanation beside it. Mounted once
// in the dashboard layout; started with startGuide(id). Survives page changes and reloads
// (sessionStorage), so a step that opens another page carries on there.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { START_GUIDE_EVENT, guideById } from '@/lib/helpGuides';
import st from './GuideRunner.module.css';

const KEY = 'vanta-guide';
const save = v => { try { v ? sessionStorage.setItem(KEY, JSON.stringify(v)) : sessionStorage.removeItem(KEY); } catch { /* private mode */ } };
const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } };

function visible(el) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
}

function findTarget(selectors = []) {
  for (const sel of selectors) {
    const el = [...document.querySelectorAll(sel)].find(visible);
    if (el) return el;
  }
  return null;
}

export default function GuideRunner() {
  const router = useRouter();
  const pathname = usePathname();
  const [run, setRun] = useState(null); // { id, step }
  const [rect, setRect] = useState(null);
  const [searching, setSearching] = useState(false);
  const cardRef = useRef(null);
  const [cardPos, setCardPos] = useState(null);

  useEffect(() => {
    setRun(load());
    const start = e => { const next = { id: e.detail.id, step: 0 }; save(next); setRun(next); };
    window.addEventListener(START_GUIDE_EVENT, start);
    return () => window.removeEventListener(START_GUIDE_EVENT, start);
  }, []);

  const guide = run ? guideById(run.id) : null;
  const step = guide?.steps[run.step];

  const close = useCallback(() => { save(null); setRun(null); setRect(null); }, []);
  const move = useCallback(delta => {
    setRun(current => {
      const g = current && guideById(current.id);
      if (!g) return null;
      const n = current.step + delta;
      if (n < 0 || n >= g.steps.length) { save(null); return null; }
      const next = { ...current, step: n };
      save(next);
      return next;
    });
  }, []);

  // Open the step's page, then look for its target (pages load their data first).
  useEffect(() => {
    if (!step) return;
    setRect(null);
    if (step.href) {
      const [path, query = ''] = step.href.split('?');
      const samePage = window.location.pathname.replace(/\/$/, '') === path;
      if (!samePage || (query && window.location.search.slice(1) !== query)) router.push(step.href);
    }
    if (!step.target) { setSearching(false); return; }
    setSearching(true);
    let tries = 0, timer;
    const look = () => {
      const el = findTarget(step.target);
      if (el) {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        setRect(el.getBoundingClientRect());
        setSearching(false);
        return;
      }
      if (++tries < 25) timer = setTimeout(look, 120); else setSearching(false);
    };
    timer = setTimeout(look, 60);
    return () => clearTimeout(timer);
  }, [run?.id, run?.step, step, pathname, router]);

  // Keep the ring on its target as the page scrolls or resizes.
  useEffect(() => {
    if (!step?.target) return;
    const update = () => { const el = findTarget(step.target); setRect(el ? el.getBoundingClientRect() : null); };
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [step]);

  // Put the card beside the target, inside the screen; in the middle when there's none.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    if (!rect || window.innerWidth < 640) { setCardPos(null); return; }
    const w = card.offsetWidth, h = card.offsetHeight, gap = 14, vw = window.innerWidth, vh = window.innerHeight;
    const clampX = x => Math.max(12, Math.min(vw - w - 12, x));
    const clampY = y => Math.max(12, Math.min(vh - h - 12, y));
    let pos;
    if (rect.right + gap + w < vw) pos = { left: rect.right + gap, top: clampY(rect.top) };
    else if (rect.bottom + gap + h < vh) pos = { left: clampX(rect.left), top: rect.bottom + gap };
    else if (rect.left - gap - w > 0) pos = { left: rect.left - gap - w, top: clampY(rect.top) };
    else pos = { left: clampX(rect.left), top: clampY(rect.top - gap - h) };
    setCardPos(pos);
  }, [rect, run?.step]);

  useEffect(() => {
    if (!run) return;
    const key = e => {
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') move(1);
      if (e.key === 'ArrowLeft') move(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [run, close, move]);

  if (!guide || !step) return null;
  const last = run.step === guide.steps.length - 1;
  const pad = 6;

  return (
    <div className={st.layer} role="dialog" aria-modal="false" aria-labelledby="guide-title">
      {rect
        ? <div className={st.ring} style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} aria-hidden="true" />
        : <div className={st.dim} aria-hidden="true" />}
      <div ref={cardRef} className={st.card} data-placed={cardPos ? '' : undefined} style={cardPos || undefined} key={`${run.id}-${run.step}`}>
        <p className={st.kicker}>{guide.title} · {run.step + 1} of {guide.steps.length}</p>
        <h2 id="guide-title" className={st.title}>{step.title}</h2>
        <p className={st.body}>{step.body}</p>
        {searching && <p className={st.hint} role="status">Finding it on this page…</p>}
        <div className={st.actions}>
          <button type="button" className="studio-button studio-button--ghost studio-button--sm" onClick={close}>{last ? 'Close' : 'End guide'}</button>
          <span className={st.spacer} />
          {run.step > 0 && <button type="button" className="studio-button studio-button--secondary studio-button--sm" onClick={() => move(-1)}>Back</button>}
          <button type="button" className="studio-button studio-button--sm" onClick={() => move(1)} autoFocus>{last ? 'Done' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}
