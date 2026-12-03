'use client';

import { useState, useEffect } from 'react';
import { getSupabase } from '@/lib/supabase';
import { completeStudioSignup, getMyStudioAccount } from '@/lib/api';
import SignUpFlow from '@/components/SignUpFlow';
import Button from '@/components/ui/Button';
import Field from '@/components/ui/Field';
import StatePanel from '@/components/ui/StatePanel';
import SpaceAccent from '@/components/SpaceAccent';
import styles from './StudioAuth.module.css';
import { validEmail, EMAIL_ERROR } from '@/lib/email.mjs';
const marketing = (process.env.NEXT_PUBLIC_MARKETING_URL || 'https://vanta.tattoo').replace(/\/$/, '');


export default function StudioAuth({ initialTab = 'signin', mode = initialTab }) {
  const [tab, setTab] = useState(mode);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    async function initialize() {
      if (mode === 'reset') {
        // The reset email lands here with the recovery session in the URL hash.
        const hash = new URLSearchParams(window.location.hash.slice(1));
        const { data: { session } } = await getSupabase().auth.getSession();
        if (!session || hash.get('error')) {
          setTab('forgot');
          setError('This reset link has expired or was already used. Send yourself a new one.');
        }
        window.history.replaceState(null, '', window.location.pathname);
        setChecking(false);
        return;
      }
      const params = new URLSearchParams(window.location.search);
      if (params.get('signup') === 'complete') {
        setTab('signin');
        const sessionId = params.get('session_id');
        try {
          if (!sessionId) throw new Error('Missing Stripe checkout session');
          await completeStudioSignup(sessionId);
          const saved = JSON.parse(window.sessionStorage.getItem('vanta-pending-signup') || 'null');
          if (!saved?.email || !saved?.password) throw new Error('Your studio is ready — sign in with the email and password you chose.');
          const { error: signInError } = await getSupabase().auth.signInWithPassword(saved);
          if (signInError) throw signInError;
          window.sessionStorage.removeItem('vanta-pending-signup');
          // Load a document after auth so static-export navigation cannot expose RSC data.
          window.location.replace('/dashboard/schedule');
          return;
        } catch (err) {
          setNotice(err.message || 'Payment setup is complete. Please sign in to continue.');
        }
      } else if (params.has('signup')) {
        setTab('signup');
      }
      const { data: { session } } = await getSupabase().auth.getSession();
      if (session) window.location.replace('/dashboard/schedule');
      else setChecking(false);
    }
    initialize();
  }, []);

  async function handleSignIn(e) {
    e.preventDefault();
    setError('');
    if (!validEmail(email)) { setError(EMAIL_ERROR); return; }
    setLoading(true);
    const supabase = getSupabase();
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
    if (authError) {
      setError(authError.message);
      setLoading(false);
      return;
    }
    // Verify this is a studio account
    try {
      await getMyStudioAccount();
      window.location.replace('/dashboard/schedule');
    } catch {
      // No studio account — sign them out and block access
      await supabase.auth.signOut();
      setError('This account doesn\'t have studio access. Sign up below to apply.');
      setLoading(false);
    }
  }

  async function handleForgot(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!validEmail(email)) { setError(EMAIL_ERROR); return; }
    setLoading(true);
    const address = email.trim();
    const { error: resetError } = await getSupabase().auth.resetPasswordForEmail(address, { redirectTo: `${window.location.origin}/reset-password` });
    setLoading(false);
    if (resetError) { setError(resetError.message); return; }
    setNotice(`If ${address} has a Vanta account, a reset link is on its way. Open it on this computer or phone to choose a new password.`);
  }

  async function handleReset(e) {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) { setError('Password must be at least 8 characters'); return; }
    if (newPassword !== confirmPassword) { setError('Passwords do not match'); return; }
    setLoading(true);
    const { error: updateError } = await getSupabase().auth.updateUser({ password: newPassword });
    if (updateError) { setError(updateError.message); setLoading(false); return; }
    window.location.replace('/dashboard/schedule');
  }

  function showSignIn() { setTab('signin'); setError(''); setNotice(''); }

  if (checking) return <StatePanel title="Loading your studio…" busy />;

  return (
    <div className={styles.page}>
      {/* The same wordmark and colours as the dashboard (light or dark, as chosen there). */}
      <header className={styles.header}>
        <a className={styles.brand} href={marketing} aria-label="Vanta home">
          <SpaceAccent />
          <span className={styles.brandMark}>vanta</span><span className={styles.brandSub}>studio</span>
        </a>
        <a className={styles.returnLink} href={`${marketing}/studio`}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="m10 5-7 7 7 7M3 12h18" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          vanta.tattoo
        </a>
      </header>
      <main className={styles.main}>
      <section className={styles.card} data-tab={tab} aria-label={tab === 'signup' ? 'Create your Vanta account' : 'Sign in to Vanta'}>
        {tab === 'forgot' ? (
          <>
            <h1 style={s.authHeading}>Reset your password</h1>
            <p style={s.authSubheading}>Enter your studio email and we'll send you a link to choose a new password.</p>
            {notice && <p role="status" style={s.noticeBox}>{notice}</p>}
            <form onSubmit={handleForgot} style={s.form}>
              <Field label="Email" id="forgot-email" required>
                <InputWithIcon id="forgot-email" icon={<MailIcon size={15} />} type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" placeholder="you@studio.com" />
              </Field>
              {error && <p role="alert" style={s.errorBox}>{error}</p>}
              <Button type="submit" loading={loading} loadingLabel="Sending…" fullWidth>
                Send reset link
              </Button>
            </form>
            <p style={s.switchLine}>
              <button type="button" onClick={showSignIn} className="vanta-link" style={s.switchLink}>Back to sign in</button>
            </p>
          </>
        ) : tab === 'reset' ? (
          <>
            <h1 style={s.authHeading}>Choose a new password</h1>
            <p style={s.authSubheading}>You'll use it to sign in to Vanta Studio and the Vanta app.</p>
            <form onSubmit={handleReset} style={s.form}>
              <Field label="New password" id="reset-password" required>
                <InputWithIcon id="reset-password" icon={<LockIcon size={15} />} type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required autoComplete="new-password" placeholder="Minimum 8 characters" />
              </Field>
              <Field label="Confirm password" id="reset-confirm" required>
                <InputWithIcon id="reset-confirm" icon={<LockIcon size={15} />} type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required autoComplete="new-password" placeholder="Re-enter password" />
              </Field>
              {error && <p role="alert" style={s.errorBox}>{error}</p>}
              <Button type="submit" loading={loading} loadingLabel="Saving…" fullWidth>
                Save and sign in
              </Button>
            </form>
          </>
        ) : tab === 'signin' ? (

          <>
            <h1 style={s.authHeading}>Welcome back</h1>
            <p style={s.authSubheading}>Sign in to manage your studio.</p>
            {notice && <p role="status" style={s.noticeBox}>{notice}</p>}
            <form onSubmit={handleSignIn} style={s.form}>
              <Field label="Email" id="signin-email" required>
                <InputWithIcon
                  id="signin-email"
                  icon={<MailIcon size={15} />}
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  placeholder="you@studio.com"
                />
              </Field>
              <Field label="Password" id="signin-password" required>
                <InputWithIcon
                  id="signin-password"
                  icon={<LockIcon size={15} />}
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                />
              </Field>
              <button type="button" onClick={() => { setTab('forgot'); setError(''); setNotice(''); }} className="vanta-link" style={s.forgotLink}>
                Forgot password?
              </button>
              {error && <p role="alert" style={s.errorBox}>{error}</p>}
              <Button type="submit" loading={loading} loadingLabel="Signing in…" fullWidth>
                Sign in
              </Button>
            </form>
            <p style={s.switchLine}>
              New to Vanta?{' '}
              <button type="button" onClick={() => { setTab('signup'); setError(''); }} className="vanta-link" style={s.switchLink}>
                Create account
              </button>
            </p>
          </>
        ) : (
          <SignUpFlow onSwitchToSignIn={() => { setTab('signin'); setError(''); }} />
        )}
      </section>
      </main>
    </div>
  );
}

// A password field gets a Show / Hide button, so people can check what they typed.
function InputWithIcon({ icon, style, type, ...props }) {
  const [shown, setShown] = useState(false);
  const isPassword = type === 'password';
  return (
    <div style={{ position: 'relative' }}>
      <span aria-hidden="true" style={s.inputIcon}>{icon}</span>
      <input {...props} type={isPassword && shown ? 'text' : type} className="vanta-input"
        style={{ ...s.input, ...style, paddingLeft: '2.3rem', ...(isPassword ? { paddingRight: '4.2rem' } : null) }}
        {...(isPassword ? { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } : null)} />
      {isPassword && (
        <button type="button" className="vanta-password-toggle" aria-pressed={shown}
          aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(v => !v)}>
          {shown ? 'Hide' : 'Show'}
        </button>
      )}
    </div>
  );
}

function MailIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <rect x="1.5" y="3.5" width="13" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M2 4.5l6 4.5 6-4.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LockIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M5 7V5a3 3 0 0 1 6 0v2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

const s = {
  authHeading: {
    fontSize: '1.625rem',
    fontWeight: 700,
    color: 'var(--text)',
    margin: '0 0 0.375rem',
    letterSpacing: '-0.02em',
    lineHeight: 1.2,
  },
  authSubheading: {
    fontSize: '0.9375rem',
    color: 'var(--text-muted)',
    margin: '0 0 1.75rem',
    lineHeight: 1.5,
  },
  inputIcon: {
    position: 'absolute',
    left: '0.75rem',
    top: '50%',
    transform: 'translateY(-50%)',
    color: 'var(--text-secondary)',
    display: 'flex',
    pointerEvents: 'none',
  },
  forgotLink: {
    alignSelf: 'flex-end',
    marginTop: '-0.5rem',
    background: 'none',
    border: 'none',
    color: 'var(--text-muted)',
    fontSize: '0.875rem',
    fontWeight: 500,
    cursor: 'pointer',
    padding: '0.25rem 0',
    minHeight: 32,
  },
  switchLine: {
    fontSize: '0.875rem',
    color: 'var(--text-muted)',
    textAlign: 'center',
    margin: '1.5rem 0 0',
  },
  switchLink: {
    background: 'none',
    border: 'none',
    color: 'var(--text)',
    fontWeight: 650,
    fontSize: 'inherit',
    cursor: 'pointer',
    padding: 0,
    textDecoration: 'underline',
    textUnderlineOffset: 3,
    textDecorationColor: 'var(--border-strong)',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  input: {
    background: 'var(--bg-input)',
    border: '1px solid var(--border)',
    borderRadius: 8,
    minHeight: 44,
    padding: '0.65rem 0.85rem',
    fontSize: '0.9375rem',
    color: 'var(--text)',
    outline: 'none',
    width: '100%',
  },
  errorBox: {
    fontSize: '0.8rem',
    color: 'var(--color-danger)',
    background: 'var(--color-danger-surface)',
    border: '1px solid var(--color-danger-border)',
    borderRadius: 6,
    padding: '0.5rem 0.75rem',
  },
  noticeBox: {
    margin: '0 0 1rem',
    padding: '0.7rem 0.8rem',
    borderRadius: 8,
    fontSize: '0.78rem',
    lineHeight: 1.45,
    color: 'var(--color-success)',
    background: 'var(--color-success-surface)',
    border: '1px solid var(--color-success-border)',
  },
  btn: {
    marginTop: '0.25rem',
    background: 'var(--accent)',
    color: 'var(--accent-contrast)',
    border: 'none',
    borderRadius: 8,
    padding: '0.75rem',
    fontSize: '0.9rem',
    fontWeight: 600,
    cursor: 'pointer',
    width: '100%',
  },
};
