import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Choice, Icon, PageHead, Sheet, Toast } from '../ui.jsx';

export default function Admin() {
  const [rs, setRs] = useState([]);
  const [audit, setAudit] = useState([]);
  const [revenue, setRevenue] = useState(null);
  const [selected, setSelected] = useState(null);
  const [users, setUsers] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [myId, setMyId] = useState('');
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showCreate, setShowCreate] = useState(false);
  const [showAdminCreate, setShowAdminCreate] = useState(false);
  const [tab, setTab] = useState('settings');
  const [form, setForm] = useState({ name: '', slug: '', mode: 'automation_only', ownerEmail: '', ownerPassword: '' });
  const [adminForm, setAdminForm] = useState({ email: '', password: '' });
  const [edit, setEdit] = useState(null);
  const [newUser, setNewUser] = useState({ email: '', password: '', role: 'staff' });

  const load = useCallback(() => {
    api('/admin/restaurants').then(setRs).catch((e) => setErr(e.message));
    api('/admin/audit').then(setAudit).catch(() => {});
    api('/admin/dashboard/revenue').then(setRevenue).catch(() => {});
    api('/admin/admins').then(setAdmins).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api('/auth/me').then((me) => setMyId(me.user.id)).catch(() => {}); }, []);

  const patch = async (id, body) => {
    try { await api(`/admin/restaurants/${id}`, { method: 'PATCH', body }); setSaved('Business updated'); setErr(''); load(); return true; }
    catch (e) { setErr(e.message); return false; }
  };

  async function openRestaurant(r) {
    setSelected(r);
    if (r._id !== selected?._id) { setTab('settings'); setUsers([]); }
    setEdit({ name: r.name, slug: r.slug, mode: r.mode, status: r.status });
    setErr(''); setSaved('');
    try {
      const [detail, staff] = await Promise.all([api(`/admin/restaurants/${r._id}`), api(`/admin/restaurants/${r._id}/users`)]);
      setSelected(detail); setUsers(staff);
    } catch (e) { setErr(e.message); }
  }

  async function saveRestaurant() {
    if (await patch(selected._id, edit)) setSaved('Business settings updated');
  }

  async function createRestaurant(e) {
    e.preventDefault(); setErr(''); setSaved('');
    try {
      const body = { name: form.name, slug: form.slug, mode: form.mode, owner: form.ownerEmail ? { email: form.ownerEmail, password: form.ownerPassword } : undefined };
      await api('/admin/restaurants', { method: 'POST', body });
      setSaved(`${form.name} created successfully`);
      setForm({ name: '', slug: '', mode: 'automation_only', ownerEmail: '', ownerPassword: '' });
      setShowCreate(false); load();
    } catch (e) { setErr(e.message); }
  }

  async function addUser(e) {
    e.preventDefault();
    try {
      await api(`/admin/restaurants/${selected._id}/users`, { method: 'POST', body: newUser });
      setNewUser({ email: '', password: '', role: 'staff' }); setSaved('User created');
      setUsers(await api(`/admin/restaurants/${selected._id}/users`)); load();
    } catch (e) { setErr(e.message); }
  }

  async function changeUserRole(user, role) {
    try {
      await api(`/admin/users/${user._id}`, { method: 'PATCH', body: { role } });
      setSaved('User role updated'); setUsers(await api(`/admin/restaurants/${selected._id}/users`));
    } catch (e) { setErr(e.message); }
  }

  async function resetPassword(user) {
    const password = window.prompt(`Enter a new password for ${user.email} (8+ characters)`);
    if (!password) return;
    try {
      await api(`/admin/users/${user._id}`, { method: 'PATCH', body: { password } }); setSaved('Password reset');
    } catch (e) { setErr(e.message); }
  }

  async function deleteUser(user) {
    if (!window.confirm(`Delete ${user.email}?`)) return;
    try { await api(`/admin/users/${user._id}`, { method: 'DELETE' }); setUsers(await api(`/admin/restaurants/${selected._id}/users`)); setSaved('User deleted'); load(); }
    catch (e) { setErr(e.message); }
  }

  async function deleteRestaurant(r) {
    if (!window.confirm(`Suspend ${r.name}? Data will be preserved.`)) return;
    await patch(r._id, { status: 'suspended' });
  }

  async function removeRestaurant() {
    const name = window.prompt(`This deletes ${selected.name} for good: its logins, customers, cards, menu and orders. It cannot be undone.\n\nType the name to confirm.`);
    if (name === null) return;
    try {
      await api(`/admin/restaurants/${selected._id}/delete`, { method: 'POST', body: { confirmName: name } });
      setSelected(null); setErr(''); setSaved('Business deleted'); load();
    } catch (e) { setErr(e.message); }
  }

  async function deleteAdmin(a) {
    if (!window.confirm(`Delete the Super Admin ${a.email}?`)) return;
    try { await api(`/admin/users/${a._id}`, { method: 'DELETE' }); setSaved('Admin deleted'); setErr(''); load(); }
    catch (e) { setErr(e.message); }
  }

  const visible = useMemo(() => rs.filter((r) => {
    const matchesStatus = statusFilter === 'all' || r.status === statusFilter;
    const q = query.trim().toLowerCase();
    return matchesStatus && (!q || r.name.toLowerCase().includes(q) || r.slug?.toLowerCase().includes(q));
  }), [rs, query, statusFilter]);

  // Channel switches act on the open restaurant and show the new state straight away.
  async function toggleChannel(c, enabled) {
    const flip = (value) => setSelected((r) => ({ ...r, channels: { ...r.channels, [c]: { ...r.channels?.[c], enabled: value } } }));
    flip(enabled);
    if (!await patch(selected._id, { channels: { [c]: { enabled } } })) flip(!enabled);
  }

  async function changePlan(body) {
    setErr('');
    try {
      const r = await api(`/admin/restaurants/${selected._id}`, { method: 'PATCH', body });
      setSelected((s) => ({ ...s, plan: r.plan, services: r.services })); setSaved('Services updated'); load();
    } catch (e) { setErr(e.message); }
  }

  async function createAdmin(e) {
    e.preventDefault(); setErr(''); setSaved('');
    try {
      await api('/admin/admins', { method: 'POST', body: adminForm });
      setSaved('Admin account created');
      setAdminForm({ email: '', password: '' }); setShowAdminCreate(false); load();
    } catch (e) { setErr(e.message); }
  }

  const money = (value) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(value || 0);
  const activeCount = rs.filter((r) => r.status === 'active').length;
  const sheetOpen = !!selected || showCreate || showAdminCreate;
  const error = err && <p className="notice err">{err}</p>;
  const modes = [['automation_only', 'Follow-ups only'], ['external_pos', 'External POS'], ['builtin_pos', 'Retenzo POS']];
  const roles = [['staff', 'Staff'], ['owner', 'Owner']];
  const close = () => { setSelected(null); setShowCreate(false); setShowAdminCreate(false); setErr(''); };

  return (
    <>
      <PageHead title="Businesses" sub="Every restaurant and café on the platform">
        <button onClick={() => setShowCreate(true)}><Icon name="plus" size={18} />New business</button>
      </PageHead>

      <div className="stats">
        <div className="stat hero-stat"><b>{money(revenue?.totalRevenue)}</b><span>Platform revenue, last 30 days</span></div>
        <div className="stat"><b>{rs.length}</b><span>Businesses</span></div>
        <div className="stat"><b>{activeCount}</b><span>Active</span></div>
      </div>

      <div className="search"><Icon name="search" size={20} /><input type="search" placeholder="Search businesses" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
      <div className="chips" style={{ margin: '10px 0 12px' }}>
        {[['all', 'All'], ['active', 'Active'], ['suspended', 'Suspended']].map(([value, text]) => <button key={value} className={statusFilter === value ? 'active' : ''} onClick={() => setStatusFilter(value)}>{text}</button>)}
      </div>

      <section className="card">
        <ul className="list">
          {visible.map((r) => (
            <li key={r._id}>
              <button className="item" onClick={() => openRestaurant(r)}>
                <span className="avatar">{r.name.slice(0, 1)}</span>
                <span className="item-main"><strong>{r.name}</strong><small>{r.usage?.customers || 0} customers · {r.usage?.orders || 0} orders</small></span>
                <span className={r.status === 'active' ? 'tag good' : 'tag bad'}>{r.status}</span>
                <Icon name="chevron" size={18} />
              </button>
            </li>
          ))}
        </ul>
        {!visible.length && <div className="empty-state">No matching businesses.</div>}
      </section>

      <section className="card">
        <div className="section-heading"><h3>Administrators</h3><button className="ghost" onClick={() => setShowAdminCreate(true)}><Icon name="plus" size={18} />Add</button></div>
        <ul className="list">
          {admins.map((a) => <li key={a._id} className="item"><span className="avatar">{a.email.slice(0, 1)}</span><span className="item-main"><strong>{a.email}</strong><small>{a.createdAt ? `Since ${new Date(a.createdAt).toLocaleDateString()}` : 'Super Admin'}</small></span>{a._id === myId ? <span className="tag">You</span> : myId && <button className="ghost danger-button" onClick={() => deleteAdmin(a)}>Delete</button>}</li>)}
        </ul>
      </section>

      <details className="card">
        <summary><h3>Audit log</h3></summary>
        <ul className="list">
          {audit.map((a) => <li key={a._id} className="item"><span className="item-main"><strong>{a.action}</strong><small>{new Date(a.createdAt).toLocaleString()}</small><small>{Object.entries(a.meta || {}).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ')}</small></span></li>)}
        </ul>
        {!audit.length && <div className="empty-state">No activity yet.</div>}
      </details>

      <Sheet open={!!selected} onClose={close} title={selected?.name || ''}>
        {selected && edit && <>
          {error}
          {saved && <p className="notice ok">{saved}</p>}
          <div className="facts">
            <div><b>{selected.usage?.customers || 0}</b><span>Customers</span></div>
            <div><b>{selected.usage?.orders || 0}</b><span>Orders</span></div>
            <div><b>{selected.usage?.messagesSent || 0}</b><span>Messages</span></div>
          </div>
          {selected.paidUntil && <p className="mute">Paid until {new Date(selected.paidUntil).toLocaleDateString()}{new Date(selected.paidUntil) < new Date() ? ' (expired)' : ''}</p>}
          <div className="segmented">
            {['settings', 'team', 'services'].map((t) => <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{t}</button>)}
          </div>

          {tab === 'settings' && <div className="form">
            <label>Business name<input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
            <label>Address slug<input autoCapitalize="none" value={edit.slug} onChange={(e) => setEdit({ ...edit, slug: e.target.value })} /></label>
            <Choice label="How they take orders" options={modes} value={edit.mode} onChange={(mode) => setEdit({ ...edit, mode })} />
            <Choice label="Account status" options={[['active', 'Active'], ['suspended', 'Suspended']]} value={edit.status} onChange={(status) => setEdit({ ...edit, status })} />
            <button className="big" onClick={saveRestaurant}>Save settings</button>
            {selected.status === 'active' && <button className="ghost danger-button" onClick={async () => { await deleteRestaurant(selected); setSelected(null); }}>Suspend business</button>}
            <button className="ghost danger-button" onClick={removeRestaurant}>Delete business permanently</button>
          </div>}

          {tab === 'services' && <div className="form">
            <Choice label="Plan" value={selected.plan || 'pro'} onChange={(plan) => changePlan({ plan })} options={[['basic', 'Basic'], ['standard', 'Standard'], ['pro', 'Pro'], ['custom', 'Custom', true]]} />
            <div>
              {[['loyalty', 'Stamp card and scanning'], ['automations', 'Automatic messages'], ['deals', 'Deals'], ['integrations', 'Integrations and API']].map(([key, text]) => (
                <label key={key} className="check"><input type="checkbox" checked={selected.services?.[key] !== false} onChange={(e) => changePlan({ services: { [key]: e.target.checked } })} />{text}</label>
              ))}
            </div>
            <strong>Ways to message customers</strong>
            <div>
            {['email', 'whatsapp', 'sms', 'push'].map((c) => (
              <label key={c} className="check"><input type="checkbox" checked={!!selected.channels?.[c]?.enabled} onChange={(e) => toggleChannel(c, e.target.checked)} />{{ email: 'Email', whatsapp: 'WhatsApp', sms: 'SMS', push: 'Card notifications' }[c]}</label>
            ))}
            </div>
          </div>}

          {tab === 'team' && <>
            <ul className="list">
              {users.map((u) => (
                <li key={u._id}>
                  <div className="item">
                    <span className="item-main"><strong>{u.email}</strong></span>
                    <Choice options={roles} value={u.role} onChange={(role) => role !== u.role && changeUserRole(u, role)} />
                  </div>
                  <div className="item-actions"><button className="ghost" onClick={() => resetPassword(u)}>Reset password</button><button className="ghost danger-button" onClick={() => deleteUser(u)}>Delete</button></div>
                </li>
              ))}
            </ul>
            {!users.length && <div className="empty-state">No users yet.</div>}
            <form className="form" onSubmit={addUser}>
              <label>New user email<input type="email" required value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} /></label>
              <label>Temporary password<input type="password" autoComplete="new-password" required minLength="8" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} /></label>
              <Choice label="Role" options={roles} value={newUser.role} onChange={(role) => setNewUser({ ...newUser, role })} />
              <button className="big">Add user</button>
            </form>
          </>}
        </>}
      </Sheet>

      <Sheet open={showCreate} onClose={close} title="New business">
        {error}
        <form className="form" onSubmit={createRestaurant}>
          <label>Business name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
          <Choice label="How they take orders" options={modes} value={form.mode} onChange={(mode) => setForm({ ...form, mode })} />
          <label>Owner email (optional)<input type="email" value={form.ownerEmail} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} /></label>
          <label>Owner password (optional)<input type="password" autoComplete="new-password" minLength="8" value={form.ownerPassword} onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })} placeholder="At least 8 characters" /></label>
          <button className="big">Create business</button>
        </form>
      </Sheet>

      <Sheet open={showAdminCreate} onClose={close} title="New Super Admin">
        {error}
        <form className="form" onSubmit={createAdmin}>
          <label>Admin email<input type="email" value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} required /></label>
          <label>Password<input type="password" autoComplete="new-password" minLength="10" value={adminForm.password} onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })} placeholder="At least 10 characters" required /></label>
          <button className="big">Create Super Admin</button>
        </form>
      </Sheet>

      {!sheetOpen && <Toast message={err || saved} error={!!err} onClose={() => { setErr(''); setSaved(''); }} />}
    </>
  );
}
