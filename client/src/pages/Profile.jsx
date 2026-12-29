// Your own account. Owners also manage the restaurant name and their staff here.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, setToken } from '../api';
import { toLogo } from '../logo.js';
import { BrandMark, Icon, Loading, PageHead, Sheet, Toast } from '../ui.jsx';

const titles = { superadmin: 'Super Admin', owner: 'Owner', staff: 'Staff' };

export default function Profile({ restaurant, theme, onToggleTheme, onLogout, onChanged }) {
  const [me, setMe] = useState(null);
  const [team, setTeam] = useState([]);
  const [sheet, setSheet] = useState(null); // 'details' | 'email' | 'password' | 'restaurant' | 'staff'
  const [f, setF] = useState({});
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({});
  const owner = me?.role === 'owner';
  const has = (service) => restaurant?.services?.[service] !== false;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const loadTeam = useCallback(() => api('/staff').then(setTeam).catch(() => {}), []);
  useEffect(() => { api('/profile').then(setMe).catch((e) => setMsg({ text: e.message, error: true })); }, []);
  useEffect(() => { if (owner) loadTeam(); }, [owner, loadTeam]);

  const open = (name, values = {}) => () => { setF(values); setCodeSent(false); setMsg({}); setSheet(name); };
  const close = () => { setSheet(null); setMsg({}); };
  async function run(action, done) {
    setBusy(true); setMsg({});
    try { if (await action() !== false) { setSheet(null); setMsg({ text: done }); } }
    catch (e) { setMsg({ text: e.message, error: true }); }
    setBusy(false);
  }
  const submit = (action, done) => (e) => { e.preventDefault(); run(action, done); };

  const saveDetails = submit(async () => { setMe(await api('/profile', { method: 'PATCH', body: f })); onChanged(); }, 'Saved');
  const savePassword = submit(async () => { setToken((await api('/profile/password', { method: 'POST', body: f })).token); }, 'Password changed');
  const saveEmail = submit(async () => {
    if (!codeSent && (await api('/profile/email-code', { method: 'POST', body: f })).required) { setCodeSent(true); return false; }
    setMe(await api('/profile/email', { method: 'POST', body: f })); onChanged(); return true;
  }, 'Email changed');
  const saveRestaurant = submit(async () => { await api('/profile/restaurant', { method: 'PATCH', body: f }); onChanged(); }, 'Saved');
  const addStaff = submit(async () => { await api('/staff', { method: 'POST', body: f }); loadTeam(); }, 'Staff member added');
  async function pickLogo(e) {
    const file = e.target.files[0];
    if (!file) return;
    run(async () => {
      const logo = await toLogo(file).catch(() => { throw new Error('That file is not an image.'); });
      await api('/profile/restaurant', { method: 'PATCH', body: { logo } });
      onChanged();
    }, 'Logo updated');
  }
  function resetPassword(u) {
    const password = prompt(`New password for ${u.email} (8+ characters)`);
    if (password) run(() => api(`/staff/${u._id}/password`, { method: 'POST', body: { password } }), 'Password changed');
  }
  async function removeStaff(u) {
    if (!confirm(`Remove ${u.email}? They will no longer be able to log in.`)) return;
    run(async () => { await api(`/staff/${u._id}`, { method: 'DELETE' }); loadTeam(); }, 'Removed');
  }

  if (!me) return msg.text ? <p className="notice err">{msg.text}</p> : <Loading />;
  const name = me.name || me.email;
  const error = msg.error && <p className="notice err">{msg.text}</p>;
  const row = (icon, title, sub, onClick) => (
    <li><button className="item" onClick={onClick}><span className="avatar"><Icon name={icon} /></span><span className="item-main"><strong>{title}</strong>{sub && <small>{sub}</small>}</span><Icon name="chevron" size={18} /></button></li>
  );
  const go = (to, icon, title) => (
    <li><Link className="item plain-link" to={to}><span className="avatar"><Icon name={icon} /></span><span className="item-main"><strong>{title}</strong></span><Icon name="chevron" size={18} /></Link></li>
  );

  return (
    <div className="narrow">
      <PageHead title="Profile" />
      <section className="card guest">
        <span className="avatar">{name.slice(0, 1)}</span>
        <div className="item-main"><h3>{name}</h3><small>{me.email}</small></div>
        <span className="tag warm">{titles[me.role]}</span>
      </section>

      <section className="card">
        <h3>Your account</h3>
        <ul className="list">
          {row('users', 'Name and phone', [me.name, me.phone].filter(Boolean).join(' · ') || 'Not added yet', open('details', { name: me.name, phone: me.phone }))}
          {row('mail', 'Change email', me.email, open('email', { email: '', current: '', code: '' }))}
          {row('check', 'Change password', 'Signs out your other devices', open('password', { current: '', password: '' }))}
          {row(theme === 'dark' ? 'sun' : 'moon', theme === 'dark' ? 'Use light theme' : 'Use dark theme', null, onToggleTheme)}
        </ul>
      </section>

      {owner && (
        <>
          <section className="card">
            <div className="section-heading"><h3>Your business</h3><span className="tag">{restaurant?.plan || 'pro'} plan</span></div>
            <ul className="list">
              {row('store', 'Business name', restaurant?.name, open('restaurant', { name: restaurant?.name }))}
              <li>
                <label className="item upload"><BrandMark restaurant={restaurant} /><span className="item-main"><strong>{restaurant?.logo ? 'Change logo' : 'Add your logo'}</strong><small>Shown to your staff and customers</small></span><Icon name="chevron" size={18} /><input type="file" accept="image/*" onChange={pickLogo} /></label>
              </li>
              {go('/dashboard/billing', 'store', 'Plan and payment')}
              {has('loyalty') && go('/dashboard/loyalty', 'heart', 'Loyalty card and counter poster')}
              {has('integrations') && go('/dashboard/integrations', 'link', 'WhatsApp and integrations')}
              {has('automations') && go('/dashboard/automations', 'bolt', 'Automatic messages')}
              {has('deals') && go('/dashboard/deals', 'gift', 'Deals')}
            </ul>
          </section>
          <section className="card">
            <div className="section-heading"><h3>Staff</h3><button className="ghost" onClick={open('staff', { email: '', password: '' })}><Icon name="plus" size={18} />Add</button></div>
            <ul className="list">
              {team.filter((u) => u.role === 'staff').map((u) => (
                <li key={u._id} className="item"><span className="avatar">{(u.name || u.email).slice(0, 1)}</span><span className="item-main"><strong>{u.name || u.email}</strong>{u.name && <small>{u.email}</small>}</span><button className="ghost" onClick={() => resetPassword(u)}>Password</button><button className="ghost danger-button" onClick={() => removeStaff(u)}>Remove</button></li>
              ))}
            </ul>
            {!team.some((u) => u.role === 'staff') && <div className="empty-state">Add staff so they can scan cards with their own login.</div>}
          </section>
        </>
      )}

      {me.role === 'superadmin' && <section className="card"><h3>Platform</h3><ul className="list">{go('/dashboard/admin', 'store', 'Businesses and administrators')}</ul></section>}

      <button className="ghost wide danger-button" onClick={onLogout}><Icon name="logout" size={18} />Log out</button>

      <Sheet open={sheet === 'details'} onClose={close} title="Name and phone">
        {error}
        <form className="form" onSubmit={saveDetails}>
          <label>Your name<input autoComplete="name" value={f.name || ''} onChange={set('name')} /></label>
          <label>Phone<input type="tel" autoComplete="tel" value={f.phone || ''} onChange={set('phone')} /></label>
          <button className="big" disabled={busy}>Save</button>
        </form>
      </Sheet>
      <Sheet open={sheet === 'email'} onClose={close} title="Change email">
        {error}
        <form className="form" onSubmit={saveEmail}>
          <label>New email<input type="email" autoCapitalize="none" value={f.email || ''} onChange={set('email')} disabled={codeSent} required /></label>
          <label>Current password<input type="password" autoComplete="current-password" value={f.current || ''} onChange={set('current')} disabled={codeSent} required /></label>
          {codeSent && <><p className="notice ok">We sent a 6-digit code to {f.email}.</p><label>Code<input className="code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={f.code || ''} onChange={set('code')} required /></label></>}
          <button className="big" disabled={busy}>{codeSent ? 'Confirm new email' : 'Continue'}</button>
        </form>
      </Sheet>
      <Sheet open={sheet === 'password'} onClose={close} title="Change password">
        {error}
        <form className="form" onSubmit={savePassword}>
          <label>Current password<input type="password" autoComplete="current-password" value={f.current || ''} onChange={set('current')} required /></label>
          <label>New password<input type="password" autoComplete="new-password" minLength={me.role === 'superadmin' ? 10 : 8} value={f.password || ''} onChange={set('password')} required /></label>
          <button className="big" disabled={busy}>Change password</button>
        </form>
      </Sheet>
      <Sheet open={sheet === 'restaurant'} onClose={close} title="Business name">
        {error}
        <form className="form" onSubmit={saveRestaurant}>
          <label>Name customers see<input value={f.name || ''} onChange={set('name')} required /></label>
          <button className="big" disabled={busy}>Save</button>
        </form>
      </Sheet>
      <Sheet open={sheet === 'staff'} onClose={close} title="Add a staff member">
        {error}
        <form className="form" onSubmit={addStaff}>
          <label>Email<input type="email" autoCapitalize="none" value={f.email || ''} onChange={set('email')} required /></label>
          <label>Temporary password<input type="password" autoComplete="new-password" minLength={8} value={f.password || ''} onChange={set('password')} required /></label>
          <button className="big" disabled={busy}>Add staff member</button>
        </form>
      </Sheet>

      {!sheet && <Toast message={msg.text} error={msg.error} onClose={() => setMsg({})} />}
    </div>
  );
}
