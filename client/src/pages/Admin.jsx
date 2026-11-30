import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';

export default function Admin() {
  const [rs, setRs] = useState([]);
  const [audit, setAudit] = useState([]);
  const [revenue, setRevenue] = useState(null);
  const [selected, setSelected] = useState(null);
  const [users, setUsers] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showCreate, setShowCreate] = useState(false);
  const [showAdminCreate, setShowAdminCreate] = useState(false);
  const [form, setForm] = useState({ name: '', slug: '', mode: 'automation_only', ownerEmail: '', ownerPassword: '' });
  const [adminForm, setAdminForm] = useState({ email: '', password: '' });
  const [edit, setEdit] = useState(null);
  const [newUser, setNewUser] = useState({ email: '', password: '', role: 'staff' });

  const load = useCallback(() => {
    api('/admin/restaurants').then(setRs).catch((e) => setErr(e.message));
    api('/admin/audit').then(setAudit).catch(() => {});
    api('/admin/dashboard/revenue').then(setRevenue).catch(() => {});
    api('/admin/users').then(setAdmins).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  const patch = async (id, body) => {
    try { await api(`/admin/restaurants/${id}`, { method: 'PATCH', body }); setSaved('Restaurant updated'); setErr(''); load(); }
    catch (e) { setErr(e.message); }
  };

  async function openRestaurant(r) {
    setSelected(r);
    setEdit({ name: r.name, slug: r.slug, mode: r.mode, status: r.status });
    setErr(''); setSaved('');
    try {
      const [detail, staff] = await Promise.all([api(`/admin/restaurants/${r._id}`), api(`/admin/restaurants/${r._id}/users`)]);
      setSelected(detail); setUsers(staff);
    } catch (e) { setErr(e.message); }
  }

  async function saveRestaurant() {
    await patch(selected._id, edit);
    setSaved('Restaurant settings updated');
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

  const visible = useMemo(() => rs.filter((r) => {
    const matchesStatus = statusFilter === 'all' || r.status === statusFilter;
    const q = query.trim().toLowerCase();
    return matchesStatus && (!q || r.name.toLowerCase().includes(q) || r.slug?.toLowerCase().includes(q));
  }), [rs, query, statusFilter]);

  const ch = (r, c) => (
    <label key={c}><input type="checkbox" checked={!!r.channels?.[c]?.enabled} onChange={(e) => patch(r._id, { channels: { [c]: { enabled: e.target.checked } } })} /> {c}</label>
  );

  const money = (value) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(value || 0);
  const activeCount = rs.filter((r) => r.status === 'active').length;

  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">Super administrator</p><h2>Platform control center</h2></div>
        <button onClick={() => setShowCreate((v) => !v)}>{showCreate ? 'Close' : 'Create restaurant'}</button>
      </div>

      {err && <p className="err notice">{err}</p>}
      {saved && <p className="ok notice">{saved}</p>}

      <div className="grid admin-summary">
        <div className="card stat"><b>{rs.length}</b><span>Total restaurants</span></div>
        <div className="card stat"><b>{activeCount}</b><span>Active accounts</span></div>
        <div className="card stat"><b>{money(revenue?.totalRevenue)}</b><span>Revenue · 30 days</span></div>
      </div>

      {showCreate && (
        <form className="card admin-create" onSubmit={createRestaurant}>
          <div className="section-heading"><div><p className="eyebrow">New account</p><h3>Create restaurant</h3></div></div>
          <div className="admin-form-grid">
            <label>Restaurant name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Restaurant name" required /></label>
            <label>Address slug<input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="restaurant-name" /></label>
            <label>POS mode<select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}><option value="automation_only">Automation only</option><option value="external_pos">External POS</option><option value="builtin_pos">Built-in POS</option></select></label>
            <label>Owner email (optional)<input type="email" value={form.ownerEmail} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} placeholder="owner@example.com" /></label>
            <label>Owner password (optional)<input type="password" minLength="8" value={form.ownerPassword} onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })} placeholder="Minimum 8 characters" /></label>
          </div>
          <div className="row"><button type="button" className="ghost" onClick={() => setShowCreate(false)}>Cancel</button><button>Create restaurant</button></div>
        </form>
      )}

      {selected && (
        <section className="card admin-detail">
          <div className="section-heading"><div><p className="eyebrow">Account controls</p><h3>{selected.name}</h3></div><button type="button" className="ghost" onClick={() => setSelected(null)}>Close</button></div>
          <div className="admin-detail-grid">
            <label>Restaurant name<input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
            <label>Slug<input value={edit.slug} onChange={(e) => setEdit({ ...edit, slug: e.target.value })} /></label>
            <label>POS mode<select value={edit.mode} onChange={(e) => setEdit({ ...edit, mode: e.target.value })}><option value="automation_only">Automation only</option><option value="external_pos">External POS</option><option value="builtin_pos">Built-in POS</option></select></label>
            <label>Account status<select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
          </div>
          <div className="row"><button onClick={saveRestaurant}>Save account settings</button><button className="ghost" onClick={() => openRestaurant(selected)}>Refresh details</button></div>

          <div className="detail-stat-grid">
            <div><b>{selected.usage?.customers || 0}</b><span>Customers</span></div>
            <div><b>{selected.usage?.orders || 0}</b><span>Orders</span></div>
            <div><b>{selected.usage?.messagesSent || 0}</b><span>Sent messages</span></div>
          </div>

          <div className="section-heading"><div><p className="eyebrow">Team</p><h3>Restaurant users</h3></div></div>
          <div className="table-wrap"><table><thead><tr><th>Email</th><th>Role</th><th>Actions</th></tr></thead><tbody>
            {users.map((u) => <tr key={u._id}><td>{u.email}</td><td><select value={u.role} onChange={(e) => changeUserRole(u, e.target.value)}><option value="owner">Owner</option><option value="staff">Staff</option></select></td><td><div className="row"><button className="ghost" onClick={() => resetPassword(u)}>Reset password</button><button className="ghost danger-button" onClick={() => deleteUser(u)}>Delete</button></div></td></tr>)}
            {!users.length && <tr><td colSpan="3" className="mute">No restaurant users yet.</td></tr>}
          </tbody></table></div>

          <form className="admin-user-form" onSubmit={addUser}>
            <input type="email" required placeholder="New user email" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} />
            <input type="password" required minLength="8" placeholder="Temporary password" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} />
            <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}><option value="staff">Staff</option><option value="owner">Owner</option></select>
            <button>Add user</button>
          </form>
        </section>
      )}

      <div className="card admin-toolbar">
        <input placeholder="Search restaurant or slug" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option></select>
        <span className="count-badge">{visible.length}</span>
      </div>

      <section className="card">
        <div className="table-wrap"><table>
          <thead><tr><th>Restaurant</th><th>Mode</th><th>Customers</th><th>Orders</th><th>Messages sent</th><th>Channels</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>{visible.map((r) => (
            <tr key={r._id}>
              <td><strong>{r.name}</strong><br /><span className="mute">{r.slug}</span></td>
              <td>{r.mode.replaceAll('_', ' ')}</td>
              <td>{r.usage?.customers || 0}</td><td>{r.usage?.orders || 0}</td><td>{r.usage?.messagesSent || 0}</td>
              <td><div className="channel-controls">{ch(r, 'email')}{ch(r, 'whatsapp')}{ch(r, 'sms')}</div></td>
              <td><span className={r.status === 'active' ? 'tag active-tag' : 'tag'}>{r.status}</span></td>
              <td><div className="row"><button className="ghost" onClick={() => openRestaurant(r)}>Manage</button><button className={r.status === 'active' ? 'ghost danger-button' : 'ghost'} onClick={() => r.status === 'active' ? deleteRestaurant(r) : patch(r._id, { status: 'active' })}>{r.status === 'active' ? 'Suspend' : 'Activate'}</button></div></td>
            </tr>
          ))}{!visible.length && <tr><td colSpan="8" className="mute">No matching restaurants.</td></tr>}</tbody>
        </table></div>
      </section>

      <section className="card"><div className="section-heading"><div><p className="eyebrow">Security</p><h3>Audit log</h3></div></div><div className="table-wrap"><table><tbody>
        {audit.map((a) => <tr key={a._id}><td>{new Date(a.createdAt).toLocaleString()}</td><td><strong>{a.action}</strong></td><td className="mute">{JSON.stringify(a.meta)}</td></tr>)}
        {!audit.length && <tr><td className="mute">No audit activity.</td></tr>}
      </tbody></table></div></section>

      <section className="card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Admin accounts</p>
            <h3>Platform administrators</h3>
          </div>
          <button type="button" className="ghost" onClick={() => setShowAdminCreate((v) => !v)}>{showAdminCreate ? 'Close admin form' : 'Create Super Admin'}</button>
        </div>

        {showAdminCreate && (
          <form className="card admin-create" onSubmit={async (e) => {
            e.preventDefault(); setErr(''); setSaved('');
            try {
              await api('/admin/users', { method: 'POST', body: adminForm });
              setSaved('Admin account created');
              setAdminForm({ email: '', password: '' }); setShowAdminCreate(false); load();
            } catch (e) { setErr(e.message); }
          }}>
            <div className="section-heading"><div><p className="eyebrow">Platform access</p><h3>Create Super Admin</h3></div></div>
            <div className="admin-form-grid">
              <label>Admin email<input type="email" value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} placeholder="admin@example.com" required /></label>
              <label>Admin password<input type="password" minLength="10" value={adminForm.password} onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })} placeholder="Minimum 10 characters" required /></label>
            </div>
            <div className="row"><button type="button" className="ghost" onClick={() => setShowAdminCreate(false)}>Cancel</button><button>Create Super Admin</button></div>
          </form>
        )}

        {!!admins.length && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Email</th><th>Role</th><th>Created</th></tr></thead>
              <tbody>
                {admins.map((admin) => <tr key={admin._id}><td><strong>{admin.email}</strong></td><td><span className="tag active-tag">Super Admin</span></td><td className="mute">{admin.createdAt ? new Date(admin.createdAt).toLocaleDateString() : '—'}</td></tr>)}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
