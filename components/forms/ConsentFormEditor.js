'use client';
// Settings → Consent form. The form is edited where it's shown: it looks like the form
// clients fill in (the studio's colours), every piece is typed into in place, a + between
// pieces adds one there, and the selected piece gets a small toolbar (drag to move,
// Required, move up/down, duplicate, delete). The fields saved are the same list as before.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  up: 'M12 19V5M5 12l7-7 7 7',
  down: 'M12 5v14M19 12l-7 7-7-7',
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
function Inserter({ index, open, onOpen, onClose, onPick, hasAddress, last, empty, shown }) {
  if (open) {
    return (
      <div className={st.menu} role="group" aria-label="Add to the form">
        <div className={st.menuHead}>
          <span>Add</span>
          <button type="button" className={st.menuClose} onClick={onClose}>Cancel</button>
        </div>
        <div className={st.menuGrid}>
          {BLOCK_TYPES.map(b => {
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

export default function ConsentFormEditor({ name, onName, fields, onFields, requiresSig, onRequiresSig, requiresGuardian, bg: bgIn, accent: accentIn, studioName }) {
  const { bg, accent, mode } = previewColours(bgIn, accentIn);
  const accentText = isLightColor(accent) ? '#11151b' : '#ffffff';
  const [selected, setSelected] = useState(null);
  const [menuAt, setMenuAt] = useState(null);
  const [focusId, setFocusId] = useState(null);
  const [drag, setDrag] = useState(null); // { id, to }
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
  const moveTo = (id, to) => {
    const from = fields.findIndex(f => f.id === id);
    if (from < 0) return;
    const rest = fields.filter(f => f.id !== id);
    const at = Math.max(0, Math.min(to, rest.length));
    if (at === from) return;
    onFields([...rest.slice(0, at), fields[from], ...rest.slice(at)]);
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

  // Dragging by the grip: works for mouse and touch. The drop line shows where it lands.
  function scrollParent(el) {
    for (let p = el?.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    }
    return document.scrollingElement;
  }
  function startDrag(e, id) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture?.(e.pointerId);
    const scroller = scrollParent(rootRef.current);
    const others = fields.filter(f => f.id !== id);
    const target = y => others.filter(f => {
      const r = blockRefs.current[f.id]?.getBoundingClientRect();
      return r && r.top + r.height / 2 < y;
    }).length;
    setDrag({ id, to: fields.findIndex(f => f.id === id) });
    const move = ev => {
      const edge = 70;
      const top = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
      const bottom = scroller === document.scrollingElement ? innerHeight : scroller.getBoundingClientRect().bottom;
      if (ev.clientY < top + edge) scroller.scrollBy(0, -12);
      else if (ev.clientY > bottom - edge) scroller.scrollBy(0, 12);
      setDrag({ id, to: target(ev.clientY) });
    };
    const up = ev => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      if (ev.type === 'pointerup') moveTo(id, target(ev.clientY));
      setDrag(null);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }
  // The grip also moves with the arrow keys.
  function gripKey(e, idx, id) {
    if (e.key === 'ArrowUp' && idx > 0) { e.preventDefault(); moveTo(id, idx - 1); }
    if (e.key === 'ArrowDown' && idx < fields.length - 1) { e.preventDefault(); moveTo(id, idx + 1); }
  }

  // Where the drop line goes, counted among the pieces that aren't being dragged.
  const dropBefore = drag ? fields.filter(f => f.id !== drag.id)[drag.to]?.id ?? 'end' : null;

  return (
    <div ref={rootRef} className={st.wrap}>
      <div data-theme={mode} className={st.page} style={{ background: bg, '--cfe-accent': accent, '--cfe-accent-text': accentText }} data-dragging={drag ? true : undefined}>
        {studioName && <span className={st.studio}>{studioName}</span>}
        <input className={st.title} value={name} onChange={e => onName(e.target.value)} placeholder="Name this form" aria-label="Form name" required />

        {fields.length > 0 && (
          <Inserter index={0} open={menuAt === 0} onOpen={setMenuAt} onClose={() => setMenuAt(null)} onPick={insert} hasAddress={hasAddress}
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
                data-dragged={drag?.id === f.id || undefined}
                data-type={f.type}
                onPointerDown={() => { if (!on) { setSelected(f.id); setMenuAt(null); } }}
                onFocusCapture={() => { if (!on) { setSelected(f.id); setMenuAt(null); } }}
              >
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
                    <button type="button" className={st.grip} aria-label={`Drag to move ${typeName(f.type)} ${idx + 1}`}
                      onPointerDown={e => startDrag(e, f.id)} onKeyDown={e => gripKey(e, idx, f.id)}>
                      <Grip />
                    </button>
                    <span className={st.kind}>{typeName(f.type)}</span>
                    {hasRequired(f.type) && <Switch on={!!f.required} onChange={v => update(f.id, { required: v })} label="Required" />}
                    <span className={st.spacer} />
                    <button type="button" className={st.tool} aria-label="Move up" title="Move up" disabled={idx === 0} onClick={() => moveTo(f.id, idx - 1)}><Icon d={ICONS.up} /></button>
                    <button type="button" className={st.tool} aria-label="Move down" title="Move down" disabled={idx === fields.length - 1} onClick={() => moveTo(f.id, idx + 1)}><Icon d={ICONS.down} /></button>
                    <button type="button" className={st.tool} aria-label="Duplicate" title={f.type === 'address' ? 'A form asks for the address once' : 'Duplicate'} disabled={f.type === 'address'} onClick={() => duplicate(f)}><Icon d={ICONS.copy} /></button>
                    <button type="button" className={`${st.tool} ${st.danger}`} aria-label="Delete" title="Delete" onClick={() => remove(f)}><Icon d={ICONS.trash} /></button>
                  </div>
                )}
              </div>
              <Inserter index={idx + 1} last={idx === fields.length - 1} open={menuAt === idx + 1} onOpen={setMenuAt} onClose={() => setMenuAt(null)}
                onPick={insert} hasAddress={hasAddress} shown={on} />
            </div>
          );
        })}
        {dropBefore === 'end' && <div className={st.drop} aria-hidden="true" />}

        {fields.length === 0 && (
          <Inserter index={0} last empty open={menuAt === 0} onOpen={setMenuAt} onClose={() => setMenuAt(null)} onPick={insert} hasAddress={hasAddress} />
        )}

        {/* Always on the form. */}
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
      </div>
    </div>
  );
}
