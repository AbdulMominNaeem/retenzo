import { useState } from 'react';
import { api, setToken } from '../api';
import ThemeToggle from '../components/ThemeToggle.jsx';

export default function Login({ onAuth, initialRegister = false, theme, onToggleTheme }) {
  const [reg, setReg] = useState(initialRegister);
  const [accountType, setAccountType] = useState('restaurant');
  const [f, setF] = useState({ restaurantName: '', email: '', password: '', mode: 'automation_only' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault(); setErr('');
    try {
      let path = '/auth/login';
      if (reg) path = accountType === 'superadmin' ? '/auth/register-admin' : '/auth/register-restaurant';
      const r = await api(path, { method: 'POST', body: f });
      setToken(r.token); onAuth();
    } catch (e) { setErr(e.message); }
  }

  return (
    <main className="auth-page">
      <a className="auth-back" href="/">← Back to Retenzo</a>
      <ThemeToggle className="auth-theme-toggle" theme={theme} onToggle={onToggleTheme} />
      <form className="card auth" onSubmit={submit}>
        <h2>Retenzo</h2>
        <p className="mute">{reg ? (accountType === 'superadmin' ? 'Create a Super Admin account' : 'Create your restaurant account') : 'Log in to your account'}</p>
        {reg && (
          <select value={accountType} onChange={(e) => setAccountType(e.target.value)} style={{ width: '100%', marginBottom: 8 }}>
            <option value="restaurant">Restaurant account</option>
            <option value="superadmin">Super Admin account</option>
          </select>
        )}
        {reg && accountType === 'restaurant' && <input placeholder="Restaurant name" value={f.restaurantName} onChange={set('restaurantName')} required />}
        <input type="email" placeholder="Email" value={f.email} onChange={set('email')} required />
        <input type="password" placeholder={reg ? 'Password (10+ characters for admin)' : 'Password'} value={f.password} onChange={set('password')} required />
        {reg && accountType === 'restaurant' && (
          <select value={f.mode} onChange={set('mode')} style={{ width: '100%', marginBottom: 8 }}>
            <option value="automation_only">Keep my POS: CRM + follow-ups only</option>
            <option value="external_pos">Connect my existing POS (API/webhook)</option>
            <option value="builtin_pos">Use Retenzo POS</option>
          </select>
        )}
        {err && <p className="err">{err}</p>}
        <button style={{ width: '100%' }}>{reg ? 'Create account' : 'Log in'}</button>
        <p><a href="#" onClick={(e) => { e.preventDefault(); setReg(!reg); setErr(''); }}>{reg ? 'Have an account? Log in' : 'New account? Sign up'}</a></p>
      </form>
    </main>
  );
}
