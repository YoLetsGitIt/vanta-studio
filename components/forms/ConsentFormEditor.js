'use client';
// Settings → Consent form. The form is edited where it's shown: it looks like the form
// clients fill in (the studio's colours), every piece is typed into in place, a + between
// pieces adds one there, and the selected piece gets a small toolbar (drag to move,
// Required, move up/down, duplicate, delete). The fields saved are the same list as before.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { previewColours, isLightColor } from './FormPreviews';
import st from './ConsentFormEditor.module.css';

export const BLOCK_TYPES = [
  { type: 'heading', label: 'Heading', hint: 'Starts a section' },
  { type: 'paragraph', label: 'Paragraph', hint: 'Text clients read' },
  { type: 'checkbox', label: 'Tick box', hint: 'I agree to…' },
  { type: 'yesno', label: 'Yes / No', hint: 'A health question' },
  { type: 'text', label: 'Short answer', hint: 'One line' },
  { type: 'textarea', label: 'Long answer', hint: 'A few lines' },
  { type: 'photo_id', label: 'Photo ID', hint: 'Photo of their ID' },
  { type: 'address', label: 'Address', hint: 'Saved to the client' },
];
// Aftercare pages (Settings → After appointment) use the same editor with these pieces.
export const AFTERCARE_BLOCK_TYPES = [
  { type: 'heading', label: 'Heading', hint: 'Starts a section' },
  { type: 'paragraph', label: 'Paragraph', hint: 'Instructions' },
  { type: 'note', label: 'Note', hint: 'Stands out, e.g. a warning' },
  { type: 'image', label: 'Image', hint: 'A photo or diagram' },
];
const typeName = type => [...BLOCK_TYPES, ...AFTERCARE_BLOCK_TYPES].find(b => b.type === type)?.label ?? type;
const hasRequired = type => !['heading', 'paragraph', 'note', 'image'].includes(type);
const newId = () => `f_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

export function newBlock(type) {
  // Photo ID and Address start labelled (Photo ID also required); studios can change both.
  const label = { photo_id: 'Photo ID', address: 'Address' }[type] ?? '';
  return { id: newId(), type, label, required: type === 'photo_id' };
}

// A textarea that grows with its text, so long paragraphs read like the real form.
function GrowText({ value, onChange, className, inputRef, ...rest }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  const setRef = el => { ref.current = el; inputRef?.(el); };
  return <textarea ref={setRef} rows={1} className={className} value={value} onChange={e => onChange(e.target.value)} {...rest} />;
}

function Icon({ d, size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const ICONS = {
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  plus: 'M12 5v14M5 12h14',
};
function Grip() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="currentColor">
      {[3, 7, 11].flatMap(y => [4.5, 9.5].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" />))}
    </svg>
  );
}

function Switch({ on, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={st.switch} onClick={() => onChange(!on)}>
      <span className={st.switchTrack} aria-hidden="true"><span className={st.switchThumb} /></span>
      <span>{label}</span>
    </button>
  );
}

// Where a new piece goes: a + on the line between two pieces, or the "Add" button at the end.
function Inserter({ index, open, onOpen, onClose, onPick, hasAddress, last, empty, shown, blockTypes = BLOCK_TYPES, noun = 'form', firstLabel = 'Add your first question' }) {
  if (open) {
    return (
      <div className={st.menu} role="group" aria-label={`Add to the ${noun}`}>
        <div className={st.menuHead}>
          <span>Add</span>
          <button type="button" className={st.menuClose} onClick={onClose}>Cancel</button>
        </div>
        <div className={st.menuGrid}>
          {blockTypes.map(b => {
            const off = b.type === 'address' && hasAddress;
            return (
              <button key={b.type} type="button" className={st.menuItem} disabled={off} onClick={() => onPick(b.type, index)}
                title={off ? 'This form already asks for the address' : undefined}>
                <strong>{b.label}</strong>
                <span>{off ? 'Already on the form' : b.hint}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  if (last) {
    return (
      <button type="button" className={st.addEnd} onClick={() => onOpen(index)}>
        <Icon d={ICONS.plus} /> {empty ? firstLabel : `Add to the ${noun}`}
      </button>
    );
  }
  return (
    <div className={st.ins} data-shown={shown || undefined}>
      <button type="button" className={st.insBtn} aria-label={`Add here (position ${index + 1})`} onClick={() => onOpen(index)}>
        <span className={st.insDot}><Icon d={ICONS.plus} size={14} /></span>
      </button>
    </div>
  );
}

function BlockBody({ f, idx, update, inputRef, onUpload }) {
  const set = label => update({ label });
  const star = f.required && hasRequired(f.type) ? <span className={st.star} aria-hidden="true">*</span> : null;
  switch (f.type) {
    case 'heading':
      return <input ref={inputRef} className={st.heading} value={f.label} onChange={e => set(e.target.value)} placeholder="Section heading" aria-label={`Heading ${idx + 1}`} />;
    case 'paragraph':
      return <GrowText inputRef={inputRef} className={st.para} value={f.label} onChange={set} placeholder="Write what clients should read…" aria-label={`Paragraph ${idx + 1}`} />;
    case 'checkbox':
      return (
        <div className={st.tick}>
          <span className={st.tickBox} aria-hidden="true" />
          <GrowText inputRef={inputRef} className={st.tickText} value={f.label} onChange={set} placeholder="I agree to…" aria-label={`Tick box ${idx + 1}`} />
          {star}
        </div>
      );
    case 'yesno':
      return (
        <>
          <LabelLine f={f} idx={idx} set={set} star={star} inputRef={inputRef} placeholder="Ask a yes or no question" />
          <div className={st.pills} aria-hidden="true">
            {['Yes', 'No'].map(o => <span key={o} className={st.pill} data-expected={f.expected === o.toLowerCase() || undefined}>{o}</span>)}
          </div>
        </>
      );
    case 'note':
      return (
        <div className={st.note}>
          <GrowText inputRef={inputRef} className={st.para} value={f.label} onChange={set} placeholder="Something clients mustn't miss…" aria-label={`Note ${idx + 1}`} />
        </div>
      );
    case 'image':
      return <ImageBlock f={f} idx={idx} update={update} inputRef={inputRef} onUpload={onUpload} />;
    case 'photo_id':
      return (
        <>
          <LabelLine f={f} idx={idx} set={set} star={star} inputRef={inputRef} placeholder="Photo ID" />
          <span className={st.help}>A clear photo of your driver’s licence, passport or other photo ID. Only the studio can see it.</span>
          <div className={st.upload} aria-hidden="true">Take or choose a photo of your ID</div>
        </>
      );
    case 'address':
      return (
        <>
          <LabelLine f={f} idx={idx} set={set} star={star} inputRef={inputRef} placeholder="Address" optional={!f.required} />
          <div className={st.box} aria-hidden="true" />
          <div className={st.addrRow} aria-hidden="true"><div className={st.box} /><div className={st.box} /><div className={st.box} /></div>
        </>
      );
    case 'textarea':
      return <><LabelLine f={f} idx={idx} set={set} star={star} inputRef={inputRef} placeholder="Ask a question" /><div className={`${st.box} ${st.boxTall}`} aria-hidden="true" /></>;
    default:
      return <><LabelLine f={f} idx={idx} set={set} star={star} inputRef={inputRef} placeholder="Ask a question" /><div className={st.box} aria-hidden="true" /></>;
  }
}

// An image piece: pick a photo (uploaded straight away), then an optional caption.
function ImageBlock({ f, idx, update, inputRef, onUpload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUpload) return;
    setBusy(true); setError('');
    try { update({ url: await onUpload(file) }); }
    catch (err) { setError(err.message || 'The image didn’t upload. Try again.'); }
    finally { setBusy(false); }
  }
  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={pick} />
      {f.url ? (
        <div className={st.imageWrap}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={f.url} alt={f.label || ''} className={st.image} draggable={false} />
          <button type="button" className={st.imageSwap} onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? 'Uploading…' : 'Replace'}</button>
        </div>
      ) : (
        <button type="button" className={st.upload} onClick={() => fileRef.current?.click()} disabled={busy} aria-label={`Choose image ${idx + 1}`}>
          {busy ? 'Uploading…' : 'Choose a photo'}
        </button>
      )}
      {error && <span role="alert" className={st.imageError}>{error}</span>}
      <GrowText inputRef={inputRef} className={st.caption} value={f.label} onChange={v => update({ label: v })} placeholder="Caption (optional)" aria-label={`Image ${idx + 1} caption`} />
    </>
  );
}

function LabelLine({ f, idx, set, star, inputRef, placeholder, optional }) {
  return (
    <div className={st.labelRow}>
      <GrowText inputRef={inputRef} className={st.label} value={f.label} onChange={set} placeholder={placeholder} aria-label={`Question ${idx + 1}`} />
      {star}
      {optional && <span className={st.optional}>(optional)</span>}
    </div>
  );
}

// variant 'aftercare' edits an aftercare page instead: its own pieces (with images, via
// onUpload) and none of the consent form's fixed parts (agreement, guardian, signature).
export default function ConsentFormEditor({ name, onName, fields, onFields, requiresSig, onRequiresSig, requiresGuardian, bg: bgIn, accent: accentIn, studioName, variant = 'consent', onUpload }) {
  const aftercare = variant === 'aftercare';
  const pieces = aftercare
    ? { blockTypes: AFTERCARE_BLOCK_TYPES, noun: 'page', firstLabel: 'Add your first instruction' }
    : {};
  const { bg, accent, mode } = previewColours(bgIn, accentIn);
  const accentText = isLightColor(accent) ? '#11151b' : '#ffffff';
  const [selected, setSelected] = useState(null);
  const [menuAt, setMenuAt] = useState(null);
  const [focusId, setFocusId] = useState(null);
  const [drag, setDrag] = useState(null); // { ids, to, x, y }
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;
  const rootRef = useRef(null);
  const blockRefs = useRef({});
  const inputRefs = useRef({});
  const hasAddress = fields.some(f => f.type === 'address');

  // Clicking outside the form or pressing Escape puts the form back to reading.
  useEffect(() => {
    const down = e => { if (rootRef.current && !rootRef.current.contains(e.target)) { setSelected(null); setMenuAt(null); } };
    const key = e => { if (e.key === 'Escape') { setMenuAt(null); setSelected(null); } };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, []);

  // A piece just added: start typing in it.
  useEffect(() => {
    if (!focusId) return;
    const el = inputRefs.current[focusId];
    if (el) { el.focus({ preventScroll: false }); el.scrollIntoView?.({ block: 'nearest' }); }
    setFocusId(null);
  }, [focusId, fields]);

  const update = (id, changes) => onFields(fields.map(f => f.id === id ? { ...f, ...changes } : f));
  // Moves one piece, or a group of pieces kept together, to a place among the rest.
  const moveGroup = (ids, to) => {
    const list = fieldsRef.current;
    const group = list.filter(f => ids.includes(f.id));
    const rest = list.filter(f => !ids.includes(f.id));
    const at = Math.max(0, Math.min(to, rest.length));
    if (list.findIndex(f => f.id === ids[0]) === at) return;
    onFields([...rest.slice(0, at), ...group, ...rest.slice(at)]);
  };
  const moveTo = (id, to) => moveGroup([id], to);
  // A heading carries its section: everything under it up to the next heading.
  const sectionOf = id => {
    const list = fieldsRef.current;
    const i = list.findIndex(f => f.id === id);
    if (list[i]?.type !== 'heading') return [id];
    const ids = [id];
    for (let j = i + 1; j < list.length && list[j].type !== 'heading'; j++) ids.push(list[j].id);
    return ids;
  };
  const insert = (type, at) => {
    if (type === 'address' && hasAddress) return;
    const block = newBlock(type);
    onFields([...fields.slice(0, at), block, ...fields.slice(at)]);
    setMenuAt(null);
    setSelected(block.id);
    setFocusId(block.id);
  };
  const duplicate = f => {
    const at = fields.findIndex(x => x.id === f.id) + 1;
    const copy = { ...f, id: newId() };
    onFields([...fields.slice(0, at), copy, ...fields.slice(at)]);
    setSelected(copy.id);
  };
  const remove = f => {
    const idx = fields.findIndex(x => x.id === f.id);
    onFields(fields.filter(x => x.id !== f.id));
    setSelected(fields[idx + 1]?.id ?? fields[idx - 1]?.id ?? null);
  };

  // Dragging: by a grip straight away, or by pressing and holding anywhere on a piece.
  // Mouse and touch alike. A line shows where it lands and a label follows the pointer.
  function scrollParent(el) {
    for (let p = el?.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    }
    return document.scrollingElement;
  }
  function beginDrag(ids, pointerId, x, y) {
    const scroller = scrollParent(rootRef.current);
    const others = fieldsRef.current.filter(f => !ids.includes(f.id));
    const target = py => others.filter(f => {
      const r = blockRefs.current[f.id]?.getBoundingClientRect();
      return r && r.top + r.height / 2 < py;
    }).length;
    document.activeElement?.blur?.();
    window.getSelection?.()?.removeAllRanges();
    setSelected(null);
    setMenuAt(null);
    setDrag({ ids, to: target(y), x, y });
    const move = ev => {
      if (ev.pointerId !== pointerId) return;
      const edge = 70;
      const top = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
      const bottom = scroller === document.scrollingElement ? innerHeight : scroller.getBoundingClientRect().bottom;
      if (ev.clientY < top + edge) scroller.scrollBy(0, -12);
      else if (ev.clientY > bottom - edge) scroller.scrollBy(0, 12);
      setDrag({ ids, to: target(ev.clientY), x: ev.clientX, y: ev.clientY });
    };
    const stopScroll = ev => ev.preventDefault();
    const end = ev => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      document.removeEventListener('touchmove', stopScroll);
      document.removeEventListener('contextmenu', stopScroll);
      if (ev.type === 'pointerup') moveGroup(ids, target(ev.clientY));
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    // While dragging by touch the page mustn't scroll or open the long-press menu.
    document.addEventListener('touchmove', stopScroll, { passive: false });
    document.addEventListener('contextmenu', stopScroll);
  }
  function startDrag(e, id) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    beginDrag(sectionOf(id), e.pointerId, e.clientX, e.clientY);
  }
  // Press and hold (still) on a piece picks it up; moving first is typing or scrolling.
  function holdStart(e, id) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('button, [role="toolbar"], [role="radiogroup"]')) return;
    const { pointerId, clientX: sx, clientY: sy } = e;
    let last = { x: sx, y: sy };
    const timer = setTimeout(() => {
      cancel();
      navigator.vibrate?.(8);
      beginDrag(sectionOf(id), pointerId, last.x, last.y);
    }, 380);
    const moved = ev => {
      if (ev.pointerId !== pointerId) return;
      last = { x: ev.clientX, y: ev.clientY };
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) cancel();
    };
    const lifted = ev => { if (ev.pointerId === pointerId) cancel(); };
    function cancel() {
      clearTimeout(timer);
      window.removeEventListener('pointermove', moved);
      window.removeEventListener('pointerup', lifted);
      window.removeEventListener('pointercancel', lifted);
    }
    window.addEventListener('pointermove', moved);
    window.addEventListener('pointerup', lifted);
    window.addEventListener('pointercancel', lifted);
  }
  // The grip also moves with the arrow keys.
  function gripKey(e, idx, id) {
    if (e.key === 'ArrowUp' && idx > 0) { e.preventDefault(); moveTo(id, idx - 1); }
    if (e.key === 'ArrowDown' && idx < fields.length - 1) { e.preventDefault(); moveTo(id, idx + 1); }
  }

  // Where the drop line goes, counted among the pieces that aren't being dragged.
  const dropBefore = drag ? fields.filter(f => !drag.ids.includes(f.id))[drag.to]?.id ?? 'end' : null;
  const dragLabel = (() => {
    if (!drag) return '';
    const first = fields.find(f => f.id === drag.ids[0]);
    const text = (first?.label || typeName(first?.type)).split('\n')[0];
    const short = text.length > 42 ? `${text.slice(0, 40)}…` : text;
    const more = drag.ids.length - 1;
    return more ? `${short} + ${more} more` : short;
  })();

  return (
    <div ref={rootRef} className={st.wrap}>
      <div data-theme={mode} className={st.page} style={{ background: bg, '--cfe-accent': accent, '--cfe-accent-text': accentText }} data-dragging={drag ? true : undefined}>
        {studioName && <span className={st.studio}>{studioName}</span>}
        <input className={st.title} value={name} onChange={e => onName(e.target.value)} placeholder={aftercare ? 'Title, e.g. Caring for your new tattoo' : 'Name this form'} aria-label={aftercare ? 'Page title' : 'Form name'} required={!aftercare} />

        {fields.length > 0 && (
          <Inserter index={0} open={menuAt === 0} onOpen={setMenuAt} onClose={() => setMenuAt(null)} onPick={insert} hasAddress={hasAddress} {...pieces}
            shown={selected === fields[0]?.id} />
        )}

        {fields.map((f, idx) => {
          const on = selected === f.id;
          return (
            <div key={f.id} className={st.slot}>
              {dropBefore === f.id && <div className={st.drop} aria-hidden="true" />}
              <div
                ref={el => { blockRefs.current[f.id] = el; }}
                className={st.block}
                data-selected={on || undefined}
                data-dragged={drag?.ids.includes(f.id) || undefined}
                data-type={f.type}
                onPointerDown={e => { holdStart(e, f.id); if (!on) { setSelected(f.id); setMenuAt(null); } }}
                onFocusCapture={() => { if (!on) { setSelected(f.id); setMenuAt(null); } }}
              >
                <button type="button" className={st.gutter} tabIndex={-1} aria-hidden="true"
                  title={f.type === 'heading' ? 'Drag to move this section' : 'Drag to move'}
                  onPointerDown={e => startDrag(e, f.id)}><Grip /></button>
                <BlockBody f={f} idx={idx} update={c => update(f.id, c)} inputRef={el => { inputRefs.current[f.id] = el; }} onUpload={onUpload} />

                {!on && f.type === 'yesno' && f.expected && (
                  <span className={st.flagNote}>Answering {f.expected === 'yes' ? 'No' : 'Yes'} flags the booking</span>
                )}

                {on && f.type === 'yesno' && (
                  <div className={st.expect} role="radiogroup" aria-label={`Question ${idx + 1} expected answer`}>
                    <span>Expected answer</span>
                    {[['', 'Any'], ['yes', 'Yes'], ['no', 'No']].map(([value, text]) => (
                      <button key={text} type="button" role="radio" aria-checked={(f.expected ?? '') === value} className={st.seg}
                        onClick={() => update(f.id, { expected: value })}>{text}</button>
                    ))}
                    {f.expected && <em>Answering {f.expected === 'yes' ? 'No' : 'Yes'} flags the booking.</em>}
                  </div>
                )}

                {on && (
                  <div className={st.tools} role="toolbar" aria-label={`${typeName(f.type)} ${idx + 1} options`}>
                    <span className={st.kind}>{typeName(f.type)}</span>
                    {hasRequired(f.type) && <Switch on={!!f.required} onChange={v => update(f.id, { required: v })} label="Required" />}
                    <span className={st.spacer} />
                    <button type="button" className={`${st.grip} ${st.move}`} title={f.type === 'heading' ? 'Drag to move this section (or press and hold anywhere on it)' : 'Drag to move (or press and hold anywhere on it)'}
                      aria-label={f.type === 'heading' ? `Drag to move section ${idx + 1}` : `Drag to move ${typeName(f.type)} ${idx + 1}`}
                      onPointerDown={e => startDrag(e, f.id)} onKeyDown={e => gripKey(e, idx, f.id)}>
                      <Grip /><span>{f.type === 'heading' ? 'Move section' : 'Move'}</span>
                    </button>
                    <button type="button" className={st.tool} aria-label="Duplicate" title={f.type === 'address' ? 'A form asks for the address once' : 'Duplicate'} disabled={f.type === 'address'} onClick={() => duplicate(f)}><Icon d={ICONS.copy} /></button>
                    <button type="button" className={`${st.tool} ${st.danger}`} aria-label="Delete" title="Delete" onClick={() => remove(f)}><Icon d={ICONS.trash} /></button>
                  </div>
                )}
              </div>
              <Inserter index={idx + 1} last={idx === fields.length - 1} open={menuAt === idx + 1} onOpen={setMenuAt} onClose={() => setMenuAt(null)}
                onPick={insert} hasAddress={hasAddress} {...pieces} shown={on} />
            </div>
          );
        })}
        {dropBefore === 'end' && <div className={st.drop} aria-hidden="true" />}
        {drag && createPortal(
          <div className={st.ghost} style={{ transform: `translate(${drag.x + 14}px, ${drag.y - 18}px)`, '--cfe-accent': accent, '--cfe-accent-text': accentText }} aria-hidden="true">
            <Grip />{dragLabel}
          </div>, document.body)}

        {fields.length === 0 && (
          <Inserter index={0} last empty open={menuAt === 0} onOpen={setMenuAt} onClose={() => setMenuAt(null)} onPick={insert} hasAddress={hasAddress} {...pieces} />
        )}

        {/* Always on the form. */}
        {!aftercare && <>
        <div className={st.fixed}>
          <div className={st.tick}>
            <span className={st.tickBox} aria-hidden="true" />
            <span className={st.tickFixed}>I have read and agreed to the above <span className={st.star}>*</span></span>
          </div>
          <span className={st.fixedNote}>Always on the form</span>
        </div>

        {requiresGuardian && (
          <div className={st.guardian}>
            <span>Guardian details</span>
            <em>Shown only when the client is under 18</em>
            <div className={st.box} aria-hidden="true" />
            <div className={st.box} aria-hidden="true" />
          </div>
        )}

        <div className={st.sign} data-off={!requiresSig || undefined}>
          <div className={st.signHead}>
            <span className={st.signLabel}>Signature{requiresSig && <span className={st.star}> *</span>}</span>
            <Switch on={requiresSig} onChange={onRequiresSig} label="Ask for a signature" />
          </div>
          {requiresSig && <div className={st.signPad} aria-hidden="true">Sign here</div>}
        </div>

        <div className={st.submit} aria-hidden="true">Submit</div>
        </>}
      </div>
    </div>
  );
}
