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
// The parent or guardian form: no address or photo ID questions (the guardian's ID photo
// is always asked for, below the studio's questions).
export const GUARDIAN_BLOCK_TYPES = BLOCK_TYPES.filter(b => b.type !== 'address' && b.type !== 'photo_id');
const typeName = type => BLOCK_TYPES.find(b => b.type === type)?.label ?? type;
const hasRequired = type => !['heading', 'paragraph'].includes(type);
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
function Inserter({ index, open, onOpen, onClose, onPick, hasAddress, last, empty, shown, types = BLOCK_TYPES, acceptsMinors, minorsOnly, onMinorsOnly }) {
  if (open) {
    return (
      <div className={st.menu} role="group" aria-label="Add to the form" data-minors={(acceptsMinors && minorsOnly) || undefined}>
        <div className={st.menuHead}>
          <span>Add</span>
          {acceptsMinors && <Switch on={!!minorsOnly} onChange={onMinorsOnly} label="For minors only" />}
          <button type="button" className={st.menuClose} onClick={onClose}>Cancel</button>
        </div>
        <div className={st.menuGrid}>
          {types.map(b => {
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
        <Icon d={ICONS.plus} /> {empty ? 'Add your first question' : 'Add to the form'}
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

function BlockBody({ f, idx, update, inputRef }) {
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

function LabelLine({ f, idx, set, star, inputRef, placeholder, optional }) {
  return (
    <div className={st.labelRow}>
      <GrowText inputRef={inputRef} className={st.label} value={f.label} onChange={set} placeholder={placeholder} aria-label={`Question ${idx + 1}`} />
      {star}
      {optional && <span className={st.optional}>(optional)</span>}
    </div>
  );
}

// variant 'guardian' edits the parent or guardian form instead: the studio's own questions
// above the fixed guardian details, ID photo and signature, with no form name, agreement
// tick or signature switch of its own.
// acceptsMinors: the form takes under-18 clients. Questions can then be "For minors only"
// (asked only when the client is under 18), shown highlighted, and the parent's fixed
// part (first and last name, photo ID, signature) is shown at the end, highlighted too.
export default function ConsentFormEditor({ variant = 'consent', name, onName, fields, onFields, requiresSig, onRequiresSig, acceptsMinors = false, bg: bgIn, accent: accentIn, studioName }) {
  const guardian = variant === 'guardian';
  const types = guardian ? GUARDIAN_BLOCK_TYPES : BLOCK_TYPES;
  const { bg, accent, mode } = previewColours(bgIn, accentIn);
  const accentText = isLightColor(accent) ? '#11151b' : '#ffffff';
  const [selected, setSelected] = useState(null);
  const [menuAt, setMenuAt] = useState(null);
  const [addForMinors, setAddForMinors] = useState(false);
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
    // A click whose target React just replaced (the + turning into the menu) isn't outside.
    const down = e => { if (e.target.isConnected && rootRef.current && !rootRef.current.contains(e.target)) { setSelected(null); setMenuAt(null); } };
    const key = e => { if (e.key === 'Escape') { setMenuAt(null); setSelected(null); } };
    // On click, not pointerdown: closing the toolbar shrinks the form, and the page under the
    // pointer (the Save bar, the other form) mustn't move before the button is released.
    document.addEventListener('click', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('click', down); document.removeEventListener('keydown', key); };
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
    if (!types.some(b => b.type === type)) return;
    const block = newBlock(type);
    if (acceptsMinors && addForMinors) block.minors_only = true;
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
        {guardian ? (
          <div className={st.guardianHead}>
            <span className={st.guardianTitle}>Parent / guardian consent</span>
            <span className={st.guardianIntro}>The client is under 18. A parent or legal guardian fills in this part and signs.</span>
          </div>
        ) : (<>
          <input className={st.title} value={name} onChange={e => onName(e.target.value)} placeholder="Name this form" aria-label="Form name" required />
          <div className={st.defaults} aria-label="Always asked" role="group">
            <div className={st.fixedGrid} aria-hidden="true">
              {['First name *', 'Last name *', 'Date of birth *', 'Email *', 'Phone *'].map(l => (
                <div key={l} className={st.fixedField}><span>{l}</span><div className={st.box} /></div>
              ))}
            </div>
            <span className={st.fixedNote} style={{ paddingLeft: 0 }}>Always asked. On the walk-in form these come from the walk-in details.</span>
          </div>
        </>)}

        {fields.length > 0 && (
          <Inserter index={0} open={menuAt === 0} onOpen={setMenuAt} onClose={() => setMenuAt(null)} onPick={insert} hasAddress={hasAddress} types={types} acceptsMinors={acceptsMinors} minorsOnly={addForMinors} onMinorsOnly={setAddForMinors}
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
                data-minors={f.minors_only || undefined}
                data-minors-off={(f.minors_only && !acceptsMinors) || undefined}
                onPointerDown={e => { holdStart(e, f.id); if (!on) { setSelected(f.id); setMenuAt(null); } }}
                onFocusCapture={() => { if (!on) { setSelected(f.id); setMenuAt(null); } }}
              >
                <button type="button" className={st.gutter} tabIndex={-1} aria-hidden="true"
                  title={f.type === 'heading' ? 'Drag to move this section' : 'Drag to move'}
                  onPointerDown={e => startDrag(e, f.id)}><Grip /></button>
                {f.minors_only && (
                  <span className={st.minorsBadge}>{acceptsMinors ? 'Under 18 only' : 'Under 18 only · hidden while you don’t accept clients under 18'}</span>
                )}
                <BlockBody f={f} idx={idx} update={c => update(f.id, c)} inputRef={el => { inputRefs.current[f.id] = el; }} />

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
                    {(acceptsMinors || f.minors_only) && <Switch on={!!f.minors_only} onChange={v => update(f.id, { minors_only: v || undefined })} label="Minors only" />}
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
                onPick={insert} hasAddress={hasAddress} types={types} acceptsMinors={acceptsMinors} minorsOnly={addForMinors} onMinorsOnly={setAddForMinors} shown={on} />
            </div>
          );
        })}
        {dropBefore === 'end' && <div className={st.drop} aria-hidden="true" />}
        {drag && createPortal(
          <div className={st.ghost} style={{ transform: `translate(${drag.x + 14}px, ${drag.y - 18}px)`, '--cfe-accent': accent, '--cfe-accent-text': accentText }} aria-hidden="true">
            <Grip />{dragLabel}
          </div>, document.body)}

        {fields.length === 0 && (
          <Inserter index={0} last empty open={menuAt === 0} onOpen={setMenuAt} onClose={() => setMenuAt(null)} onPick={insert} hasAddress={hasAddress} types={types} acceptsMinors={acceptsMinors} minorsOnly={addForMinors} onMinorsOnly={setAddForMinors} />
        )}

        {guardian ? (
          <div className={st.fixed}>
            <span className={st.fixedNote} style={{ paddingLeft: 0 }}>Always asked</span>
            <div className={st.fixedGrid} aria-hidden="true">
              {['Parent first name *', 'Parent last name *'].map(l => (
                <div key={l} className={st.fixedField}><span>{l}</span><div className={st.box} /></div>
              ))}
            </div>
            <div className={st.fixedField} aria-hidden="true"><span>Parent photo ID *</span><div className={st.upload}>Take or choose a photo of their ID</div></div>
            <div className={st.sign}>
              <span className={st.signLabel}>Parent signature<span className={st.star}> *</span></span>
              <div className={st.signPad} aria-hidden="true">Sign here</div>
            </div>
          </div>
        ) : (<>
        {/* Always on the form. */}
        <div className={st.fixed}>
          <div className={st.tick}>
            <span className={st.tickBox} aria-hidden="true" />
            <span className={st.tickFixed}>I have read and agreed to the above <span className={st.star}>*</span></span>
          </div>
          <span className={st.fixedNote}>Always on the form</span>
        </div>

        <div className={st.sign} data-off={!requiresSig || undefined}>
          <div className={st.signHead}>
            <span className={st.signLabel}>Signature{requiresSig && <span className={st.star}> *</span>}</span>
            <Switch on={requiresSig} onChange={onRequiresSig} label="Ask for a signature" />
          </div>
          {requiresSig && <div className={st.signPad} aria-hidden="true">Sign here</div>}
        </div>

        </>)}

        {!guardian && acceptsMinors && (
          <div className={st.minorsPart} aria-label="Parent or guardian part" role="group">
            <span className={st.minorsBadge}>Under 18 only · always asked</span>
            <span className={st.guardianTitle}>Parent / guardian consent</span>
            <span className={st.guardianIntro}>The client is under 18. A parent or legal guardian must give their name and a photo of their ID, and sign below.</span>
            <div className={st.fixedGrid} aria-hidden="true">
              {['Parent first name *', 'Parent last name *'].map(l => (
                <div key={l} className={st.fixedField}><span>{l}</span><div className={st.box} /></div>
              ))}
            </div>
            <div className={st.fixedField} aria-hidden="true"><span>Parent photo ID *</span><div className={st.upload}>Take or choose a photo of their ID</div></div>
            <div className={st.fixedField} aria-hidden="true"><span>Parent signature *</span><div className={st.signPad}>Sign here</div></div>
          </div>
        )}

        {!guardian && <div className={st.submit} aria-hidden="true">Submit</div>}
      </div>
    </div>
  );
}
