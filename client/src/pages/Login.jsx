import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, setToken } from '../api';
import { Choice } from '../ui.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

const CLAIM = 'retenzo_signup';
const name = (plan) => plan.slice(0, 1).toUpperCase() + plan.slice(1);

export default function Login({ onAuth, initialRegister = false, theme, onToggleTheme }) {
  const [reg, setReg] = useState(initialRegister);
  const [f, setF] = useState({ restaurantName: '', email: '', password: '', mode: 'automation_only' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [codeStep, setCodeStep] = useState(false);
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [params] = useSearchParams();
  const [sale, setSale] = useState(null);
  const [planId, setPlanId] = useState(params.get('plan') || '');
  const [returned, setReturned] = useState(params.get('paid') === '1' && !!localStorage.getItem(CLAIM));
  const [waiting, setWaiting] = useState('checking');
  const plan = reg ? sale?.plans.find((p) => p.id === planId) : undefined;
  useEffect(() => { api('/signup-pay/plans').then(setSale).catch(() => {}); }, []);

  // Back from Safepay: ask the server until it has seen the payment.
  async function confirm(tries = 5) {
    setWaiting('checking'); setErr('');
    for (let i = 0; i < tries; i++) {
      try {
        const r = await api('/signup-pay/confirm', { method: 'POST', body: { claim: localStorage.getItem(CLAIM) } });
        if (r.token) { localStorage.removeItem(CLAIM); setToken(r.token); return onAuth(); }
      } catch (e) { setErr(e.message); break; }
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    setWaiting('not yet');
  }
  useEffect(() => { if (returned) confirm(); }, []);

  async function create(withCode) {
    if (plan) {
      const r = await api('/signup-pay/checkout', { method: 'POST', body: { ...f, plan: plan.id, code: withCode } });
      localStorage.setItem(CLAIM, r.claim);
      window.location.assign(r.url);
      return;
    }
    const r = await api('/auth/register-restaurant', { method: 'POST', body: { ...f, code: withCode } });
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
      if (f.password.length < 8) throw new Error('That password is too short.');
      if ((await sendCode()).required) { setCode(''); setCodeStep(true); } else await create();
    });
  }

  // The account is created as soon as the sixth digit is in.
  function typeCode(e) {
    const value = e.target.value.replace(/\D/g, '').slice(0, 6);
    setCode(value);
    if (value.length === 6 && !busy && !plan) run(() => create(value));
  }
  const resend = () => run(async () => { await sendCode(); setCode(''); setNotice('We sent a new code.'); });
  const mode = (value) => () => { setReg(value); setErr(''); setCodeStep(false); };

  if (returned) {
    return (
      <main className="auth-page">
        <div className="card auth form">
          <span className="brand-mark">R</span>
          <h2>{waiting === 'checking' ? 'Checking your payment…' : 'Payment not confirmed yet'}</h2>
          {waiting !== 'checking' && <>
            <p className="mute">If you paid, wait a minute and check again. Your account is created as soon as Safepay confirms it.</p>
            {err && <p className="notice err">{err}</p>}
            <button type="button" className="big" onClick={() => confirm()}>Check again</button>
            <button type="button" className="link-button" onClick={() => { setReturned(false); setErr(''); }}>Back to sign up</button>
          </>}
        </div>
      </main>
    );
  }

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
          <button className="big" disabled={busy || code.length !== 6}>{busy ? 'One moment…' : plan ? 'Verify and pay' : 'Verify and create account'}</button>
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
        {reg && sale?.plans.length > 0 && (
          <Choice label="Plan" value={planId} onChange={setPlanId} options={[['', 'Free start'], ...sale.plans.map((p) => [p.id, `${name(p.id)} · Rs ${p.price.toLocaleString('en-PK')}`])]} />
        )}
        {plan && <p className="notice">You pay on Safepay for {sale.days} days. Your account is created once the payment is confirmed.{sale.test && ' Test mode: no real money is taken.'}</p>}
        {reg && <label>Restaurant or café name<input autoComplete="organization" value={f.restaurantName} onChange={set('restaurantName')} required /></label>}
        <label>Email<input type="email" autoComplete="email" autoCapitalize="none" value={f.email} onChange={set('email')} required /></label>
        <label>{reg ? 'Password (8+ characters)' : 'Password'}
          <span className="password">
            <input type={show ? 'text' : 'password'} autoComplete={reg ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} required />
            <button type="button" onClick={() => setShow((v) => !v)}>{show ? 'Hide' : 'Show'}</button>
          </span>
        </label>
        {reg && (
          <Choice stacked label="How will you take orders?" value={f.mode} onChange={(mode) => setF({ ...f, mode })} options={[['automation_only', 'Keep my POS, just follow up'], ['external_pos', 'Connect my existing POS'], ['builtin_pos', 'Use Retenzo POS']]} />
        )}
        {err && <p className="notice err">{err}</p>}
        <button className="big" disabled={busy}>{busy ? 'One moment…' : plan ? 'Continue to payment' : reg ? 'Create account' : 'Log in'}</button>
      </form>
    </main>
  );
}
