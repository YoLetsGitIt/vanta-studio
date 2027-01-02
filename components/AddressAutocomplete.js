'use client';

// The studio's address, searched with Apple Maps: suggestions as you type, and the chosen
// place's full address and map position. Used by Settings → Studio and guided setup.
import { useEffect, useRef, useState } from 'react';

export default function AddressAutocomplete({ value, onChange, onSelect, inputStyle, id, className }) {
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const mapkitRef = useRef(null);
  const searchRef = useRef(null);
  const debounceRef = useRef(null);
  const containerRef = useRef(null);
  const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.mapkit && mapkitRef.current) return;
    if (window.mapkit) { initMapKit(window.mapkit); return; }

    const script = document.createElement('script');
    script.src = 'https://cdn.apple-mapkit.com/mk/5.x.x/mapkit.js';
    script.crossOrigin = 'anonymous';
    script.async = true;
    script.onerror = () => console.error('[MapKit] Failed to load MapKit JS script');
    script.onload = () => initMapKit(window.mapkit);
    document.head.appendChild(script);
  }, []);

  function initMapKit(mk) {
    if (!mk || mapkitRef.current) return;
    mapkitRef.current = mk;
    mk.init({
      authorizationCallback: (done) => {
        fetch(`${BACKEND}/api/mapkit-token`)
          .then(r => { if (!r.ok) throw new Error(`token endpoint ${r.status}`); return r.json(); })
          .then(d => { done(d.token); })
          .catch(() => { done(''); });
      },
    });
    try {
      searchRef.current = new mk.Search({ language: 'en-GB', getsUserLocation: false });
    } catch (e) {
      console.error('[MapKit] Search init error:', e);
    }
  }

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleInput(e) {
    const q = e.target.value;
    onChange(q);
    clearTimeout(debounceRef.current);
    if (!q.trim() || q.length < 3) { setSuggestions([]); setOpen(false); return; }
    debounceRef.current = setTimeout(() => runAutocomplete(q), 300);
  }

  function runAutocomplete(q) {
    if (!searchRef.current) return;
    searchRef.current.autocomplete(q, (err, data) => {
      if (err) { setSuggestions([]); setOpen(false); return; }
      if (!data?.results?.length) { setSuggestions([]); setOpen(false); return; }
      setSuggestions(data.results.slice(0, 5));
      setOpen(true);
    });
  }

  function handleSelect(result) {
    setOpen(false);
    setSuggestions([]);
    const label = result.displayLines?.join(', ') ?? result.completionDescription ?? '';
    onChange(label);
    if (!searchRef.current) { onSelect(label, null, null); return; }
    searchRef.current.search(result, (err, data) => {
      if (!err && data?.places?.length) {
        const place = data.places[0];
        const addr = place.formattedAddress ?? label;
        onSelect(addr, place.coordinate?.latitude ?? null, place.coordinate?.longitude ?? null);
      } else {
        onSelect(label, null, null);
      }
    });
  }

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <input
        id={id}
        className={className}
        style={inputStyle}
        value={value}
        onChange={handleInput}
        onFocus={() => suggestions.length > 0 && setOpen(true)}
        placeholder="Search address"
        autoComplete="off"
      />
      {open && suggestions.length > 0 && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 300,
          background: 'color-mix(in srgb, var(--bg-base) 88%, white 12%)',
          border: '1px solid var(--border-faint)',
          borderRadius: 10,
          overflow: 'hidden',
          boxShadow: '0 8px 32px rgba(0,0,0,0.55)',
        }}>
          {suggestions.map((s, i) => (
            <button
              key={i}
              type="button"
              onMouseDown={() => handleSelect(s)}
              style={{
                display: 'block', width: '100%', textAlign: 'left',
                padding: '0.55rem 0.9rem',
                background: 'none', border: 'none',
                borderBottom: i < suggestions.length - 1 ? '1px solid var(--border-faint)' : 'none',
                cursor: 'pointer', color: 'var(--text)',
              }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.04)'}
              onMouseLeave={e => e.currentTarget.style.background = 'none'}
            >
              <span style={{ fontSize: '0.82rem', fontWeight: 500, display: 'block', lineHeight: 1.3 }}>
                {s.displayLines?.[0] ?? s.completionDescription}
              </span>
              {s.displayLines?.[1] && (
                <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.3 }}>
                  {s.displayLines[1]}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
