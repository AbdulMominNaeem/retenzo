import { useState } from 'react';
import { api, setToken } from '../api';
import { Choice } from '../ui.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

export default function Login({ onAuth, initialRegister = false, theme, onToggleTheme }) {
  const [reg, setReg] = useState(initialRegister);
  const [accountType, setAccountType] = useState('restaurant');
  const [f, setF] = useState({ restaurantName: '', email: '', password: '', mode: 'automation_only' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [codeStep, setCodeStep] = useState(false);
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function create(withCode) {
    const path = accountType === 'superadmin' ? '/auth/register-admin' : '/auth/register-restaurant';
    const r = await api(path, { method: 'POST', body: { ...f, code: withCode } });
    setToken(r.token); onAuth();
  }
  const sendCode = () => api('/auth/send-code', { method: 'POST', body: { email: f.email } });

  async function run(action) {
    setErr(''); setNotice(''); setBusy(true);
    try { await action(); } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  function submit(e) {
    e.preventDefault();
    run(async () => {
      if (!reg) {
        const r = await api('/auth/login', { method: 'POST', body: f });
        setToken(r.token); return onAuth();
      }
      if (codeStep) return create(code);
      if (f.password.length < (accountType === 'superadmin' ? 10 : 8)) throw new Error('That password is too short.');
      if ((await sendCode()).required) { setCode(''); setCodeStep(true); } else await create();
    });
  }

  // The account is created as soon as the sixth digit is in.
  function typeCode(e) {
    const value = e.target.value.replace(/\D/g, '').slice(0, 6);
    setCode(value);
    if (value.length === 6 && !busy) run(() => create(value));
  }
  const resend = () => run(async () => { await sendCode(); setCode(''); setNotice('We sent a new code.'); });
  const mode = (value) => () => { setReg(value); setErr(''); setCodeStep(false); };

  if (codeStep) {
    return (
      <main className="auth-page">
        <ThemeToggle className="auth-theme-toggle" theme={theme} onToggle={onToggleTheme} />
        <form className="card auth form" onSubmit={submit}>
          <span className="brand-mark">R</span>
          <h2>Check your email</h2>
          <p className="mute">We sent a 6-digit code to <strong>{f.email}</strong>. It works for 10 minutes. Look in spam if you don’t see it.</p>
          <label>Code<input className="code-input" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={typeCode} required /></label>
          {err && <p className="notice err">{err}</p>}
          {notice && <p className="notice ok">{notice}</p>}
          <button className="big" disabled={busy || code.length !== 6}>{busy ? 'One moment…' : 'Verify and create account'}</button>
          <button type="button" className="link-button" disabled={busy} onClick={resend}>Send the code again</button>
          <button type="button" className="link-button" onClick={() => { setCodeStep(false); setErr(''); }}>Change email</button>
        </form>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <a className="auth-back" href="/">← Retenzo</a>
      <ThemeToggle className="auth-theme-toggle" theme={theme} onToggle={onToggleTheme} />
      <form className="card auth form" onSubmit={submit}>
        <span className="brand-mark">R</span>
        <h2>{reg ? 'Create your account' : 'Welcome back'}</h2>
        <div className="segmented">
          <button type="button" className={reg ? '' : 'active'} onClick={mode(false)}>Log in</button>
          <button type="button" className={reg ? 'active' : ''} onClick={mode(true)}>Sign up</button>
        </div>
        {reg && (
          <Choice label="Account type" value={accountType} onChange={setAccountType} options={[['restaurant', 'Restaurant'], ['superadmin', 'Super Admin']]} />
        )}
        {reg && accountType === 'restaurant' && <label>Restaurant name<input autoComplete="organization" value={f.restaurantName} onChange={set('restaurantName')} required /></label>}
        <label>Email<input type="email" autoComplete="email" autoCapitalize="none" value={f.email} onChange={set('email')} required /></label>
        <label>{reg && accountType === 'superadmin' ? 'Password (10+ characters)' : reg ? 'Password (8+ characters)' : 'Password'}
          <span className="password">
            <input type={show ? 'text' : 'password'} autoComplete={reg ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} required />
            <button type="button" onClick={() => setShow((v) => !v)}>{show ? 'Hide' : 'Show'}</button>
          </span>
        </label>
        {reg && accountType === 'restaurant' && (
          <Choice stacked label="How will you take orders?" value={f.mode} onChange={(mode) => setF({ ...f, mode })} options={[['automation_only', 'Keep my POS, just follow up'], ['external_pos', 'Connect my existing POS'], ['builtin_pos', 'Use Retenzo POS']]} />
        )}
        {err && <p className="notice err">{err}</p>}
        <button className="big" disabled={busy}>{busy ? 'One moment…' : reg ? 'Create account' : 'Log in'}</button>
      </form>
    </main>
  );
}
