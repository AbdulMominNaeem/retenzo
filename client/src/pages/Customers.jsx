import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

export default function Customers() {
  const [data, setData] = useState({ items: [], total: 0 });
  const [q, setQ] = useState('');
  const [segment, setSegment] = useState('');
  const [msg, setMsg] = useState('');
  const [f, setF] = useState({ name: '', email: '', phone: '', consentEmail: false });
  const [followup, setFollowup] = useState({ subject: '', text: '' });
  const [showFollowup, setShowFollowup] = useState(false);

  const load = useCallback(() => {
    const p = new URLSearchParams({ ...(q && { q }), ...(segment && { segment }) });
    api(`/customers?${p}`).then(setData).catch((e) => setMsg(e.message));
  }, [q, segment]);
  useEffect(() => { load(); }, [load]);

  async function add(e) {
    e.preventDefault(); setMsg('');
    try {
      await api('/customers', { method: 'POST', body: { name: f.name, email: f.email || undefined, phone: f.phone || undefined, consent: { email: f.consentEmail } } });
      setF({ name: '', email: '', phone: '', consentEmail: false }); load();
    } catch (e) { setMsg(e.message); }
  }
  async function importCsv(e) {
    const file = e.target.files[0]; if (!file) return;
    try { const r = await api('/customers/import', { method: 'POST', csv: await file.text() }); setMsg(`Imported: ${r.created} new, ${r.updated} updated, ${r.skipped} skipped`); load(); }
    catch (er) { setMsg(er.message); }
    e.target.value = '';
  }
  async function remove(id) {
    if (!confirm('Delete this customer and their message history?')) return;
    await api(`/customers/${id}`, { method: 'DELETE' }); load();
  }
  async function exportData(id) {
    const d = await api(`/customers/${id}/export`);
    const customer = d.customer || {};
    const headers = ['Record','Date','Name','Email','Phone','Visits','Total Spend','Loyalty Points','Status','Amount','Items','Channel','Details'];
    const rows = [[ 'Customer', customer.createdAt || '', customer.name || '', customer.email || '', customer.phone || '', customer.stats?.visits || 0, customer.stats?.totalSpend || 0, customer.loyalty?.points || 0, customer.unsubscribedAt ? 'Unsubscribed' : 'Active', '', '', '', '' ]];
    (d.orders || []).forEach((order) => rows.push(['Order', order.placedAt || '', customer.name || '', customer.email || '', customer.phone || '', '', '', '', order.status || '', order.total || 0, (order.items || []).map((item) => `${item.qty}x ${item.name}`).join('; '), '', '']));
    (d.messages || []).forEach((message) => rows.push(['Message', message.sentAt || message.createdAt || '', customer.name || '', customer.email || '', customer.phone || '', '', '', '', message.status || '', '', '', message.channel || '', message.error || '']));
    const csv = [headers, ...rows].map((row) => row.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `customer-${customer.name || id}.csv`; link.click(); URL.revokeObjectURL(url);
  }
  async function toggleEmailConsent(customer) {
    setMsg('');
    try {
      await api(`/customers/${customer._id}`, {
        method: 'PATCH',
        body: { consent: { email: !customer.consent?.email } },
      });
      load();
    } catch (e) { setMsg(e.message); }
  }

  async function sendFollowup(e) {
    e.preventDefault(); setMsg('');
    try {
      const result = await api('/customers/send-followup', { method: 'POST', body: followup });
      setMsg(`Follow-up complete: ${result.sent} sent, ${result.failed} failed, ${result.skipped} skipped, ${result.eligible} eligible`);
      setShowFollowup(false);
    } catch (e) { setMsg(e.message); }
  }

  return (
    <>
      <h2>Customers <span className="mute">({data.total})</span></h2>
      <div className="card">
        <form className="row" onSubmit={add}>
          <input placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input placeholder="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <input placeholder="Phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          <label><input type="checkbox" checked={f.consentEmail} onChange={(e) => setF({ ...f, consentEmail: e.target.checked })} /> agrees to emails</label>
          <button>Add</button>
        </form>
        <div className="row">
          <label className="mute">Import CSV (name,email,phone,birthday,consent_email,consent_sms,consent_whatsapp):</label>
          <input type="file" accept=".csv,text/csv" onChange={importCsv} />
        </div>
        {msg && <p className={msg.startsWith('Imported') ? 'ok' : 'err'}>{msg}</p>}
      </div>
      <div className="card">
        <div className="row">
          <input placeholder="Search name, email, phone" value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={segment} onChange={(e) => setSegment(e.target.value)}>
            <option value="">All</option><option value="new">New (≤1 visit)</option><option value="loyal">Loyal (3+ visits)</option>
            <option value="lapsed">Lapsed (30+ days)</option><option value="vip">VIP (500+ spend)</option>
          </select>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 10 }}>
          <button type="button" onClick={() => setShowFollowup((value) => !value)}>{showFollowup ? 'Close follow-up' : 'Send email follow-up'}</button>
        </div>

        {showFollowup && (
          <form className="card" onSubmit={sendFollowup}>
            <div className="section-heading"><div><p className="eyebrow">Consent-based email</p><h3>Message all eligible customers</h3></div></div>
            <div className="customer-fields">
              <input placeholder="Email subject" value={followup.subject} onChange={(e) => setFollowup({ ...followup, subject: e.target.value })} required />
              <textarea placeholder="Write your follow-up message" value={followup.text} onChange={(e) => setFollowup({ ...followup, text: e.target.value })} required />
              <button>Send to consenting customers</button>
            </div>
          </form>
        )}
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Visits</th><th>Spend</th><th>Loyalty points</th><th>Last visit</th><th>Status</th><th /></tr></thead>
            <tbody>
              {data.items.map((c) => (
                <tr key={c._id}>
                  <td>{c.name || '—'}</td><td>{c.email || '—'}</td><td>{c.phone || '—'}</td>
                  <td>{c.stats?.visits}</td><td>{c.stats?.totalSpend?.toFixed(2)}</td><td><strong>{c.loyalty?.points || 0}</strong></td>
                  <td>{c.stats?.lastVisitAt ? new Date(c.stats.lastVisitAt).toLocaleDateString() : '—'}</td>
                  <td>{c.unsubscribedAt ? <span className="tag">unsubscribed</span> : <button type="button" className="ghost" onClick={() => toggleEmailConsent(c)}>{c.consent?.email ? 'Email consent: yes' : 'Email consent: no'}</button>}</td>
                  <td><button className="ghost" onClick={() => exportData(c._id)}>Export</button> <button className="ghost" onClick={() => remove(c._id)}>Delete</button></td>
                </tr>
              ))}
              {!data.items.length && <tr><td colSpan="9" className="mute">No customers yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
