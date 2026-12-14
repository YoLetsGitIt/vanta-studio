'use client';
// One area of a settings view: a label column (title, what it's for, and what's set
// right now in a plain sentence) beside a panel holding the controls. Rows are split by
// a rule; on narrow screens the label column stacks above the panel.
import st from './SettingsRow.module.css';

export default function SettingsRow({ id, title, description, summary, summaryTone, aside, children, footer, first }) {
  return (
    <section className={st.row} data-first={first || undefined} aria-labelledby={`${id}-title`} id={id}>
      <div className={st.label}>
        <h2 id={`${id}-title`} className={st.title}>{title}</h2>
        {description && <p className={st.desc}>{description}</p>}
        {summary && (
          <div className={st.summary} data-tone={summaryTone || undefined} role="status">
            <span className={st.summaryLead}>Right now</span>
            {summary}
          </div>
        )}
        {aside}
      </div>
      <div className={st.panel}>
        {children}
        {footer && <div className={st.footer}>{footer}</div>}
      </div>
    </section>
  );
}

// A line inside a panel: a title and its explanation on the left, the control on the right.
export function SettingLine({ title, htmlFor, children, control, first }) {
  return (
    <div className={st.line} data-first={first || undefined}>
      <div className={st.lineText}>
        {htmlFor ? <label htmlFor={htmlFor} className={st.lineTitle}>{title}</label> : <span className={st.lineTitle}>{title}</span>}
        {children && <p className={st.lineDesc}>{children}</p>}
      </div>
      {control && <div className={st.lineControl}>{control}</div>}
    </div>
  );
}

// "Right now" as short label / value lines instead of a sentence.
export function Facts({ items }) {
  return (
    <dl className={st.facts}>
      {items.map(([label, value]) => [<dt key={`${label}-t`}>{label}</dt>, <dd key={`${label}-d`}>{value}</dd>])}
    </dl>
  );
}
