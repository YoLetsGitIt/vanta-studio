'use client';

// A phone number with its country code: a picker for the code (every country) beside the
// local number. value is the whole number ("+64211234567"); onChange gets it back joined
// ('' while the number is empty, a leading 0 dropped). The code starts from the value, or
// else the studio's own country. A whole number typed or pasted with its + sets the code.
// Field can wrap it: the id and aria props go to the number box.
//
// The picker changes only on 'change' (iPhone's wheel fires 'input' first, and re-rendering
// on it snaps the wheel back).
import { forwardRef, useEffect, useRef, useState } from 'react';
import { COUNTRIES, splitPhone, joinPhone } from '@/lib/phoneCountries';

const joined = (country, number) => {
  const typed = String(number ?? '').trim();
  if (typed.startsWith('+')) {
    const digits = typed.replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }
  return joinPhone(country, typed);
};

const PhoneInput = forwardRef(function PhoneInput({
  value = '', onChange, id, defaultCountry, countryLabel = 'Phone country code',
  className = 'studio-control', selectClassName = 'studio-control', style, inputStyle, selectStyle,
  placeholder, autoComplete = 'off', disabled, invalid, onBlur, ...rest
}, ref) {
  const [parts, setParts] = useState(() => splitPhone(value, defaultCountry));
  const last = useRef(value || '');
  // Set from outside (a client picked, the form cleared): show that number.
  useEffect(() => {
    if ((value || '') === last.current) return;
    last.current = value || '';
    setParts(current => splitPhone(value, current.country));
  }, [value]);

  function emit(country, number) {
    setParts({ country, number });
    const next = joined(country, number);
    last.current = next;
    onChange?.(next);
  }

  return (
    <div style={{ display: 'flex', gap: '0.5rem', minWidth: 0, ...style }}>
      <select aria-label={countryLabel} className={selectClassName} disabled={disabled}
        style={{ width: 'auto', flex: '0 0 auto', paddingRight: '1.8rem', ...selectStyle }}
        value={parts.country} onChange={e => emit(e.target.value, parts.number)}>
        {COUNTRIES.map(c => <option key={c.id} value={c.id}>{c.flag} {c.dial}</option>)}
      </select>
      <input {...rest} ref={ref} id={id} type="tel" inputMode="tel" className={className} disabled={disabled}
        aria-invalid={invalid || rest['aria-invalid']}
        style={{ flex: 1, minWidth: 0, ...inputStyle }}
        value={parts.number} autoComplete={autoComplete}
        placeholder={placeholder ?? (parts.country === 'AU' ? '0412 345 678' : 'Phone number')}
        onChange={e => emit(parts.country, e.target.value)}
        onBlur={e => {
          // "+44 7700 900123" typed in the box: show it as its country and the local number.
          if (parts.number.trim().startsWith('+')) setParts(splitPhone(parts.number.trim(), parts.country));
          onBlur?.(e);
        }} />
    </div>
  );
});

export default PhoneInput;
