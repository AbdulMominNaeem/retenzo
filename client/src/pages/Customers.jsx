import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { money } from '../money.js';
import { Icon, PageHead, Sheet, Toast } from '../ui.jsx';

const empty = { name: '', email: '', phone: '', consentEmail: false };

export default function Customers() {
  const [data, setData] = useState({ items: [], total: 0 });
  const [q, setQ] = useState('');
  const [segment, setSegment] = useState('');
  const [msg, setMsg] = useState({});
  const [f, setF] = useState(empty);
  const [followup, setFollowup] = useState({ subject: '', text: '' });
  const [sheet, setSheet] = useState(null); // 'add' | 'email' | a customer
  const [log, setLog] = useState(null);
  const openId = sheet?._id;
  useEffect(() => {
    setLog(null);
    if (openId) api(`/customers/${openId}/points`).then(setLog).catch(() => setLog([]));
  }, [openId]);
  const say = (text) => setMsg({ text });
  const fail = (e) => setMsg({ text: e.message, error: true });

  const load = useCallback(() => {
    const p = new URLSearchParams({ ...(q && { q }), ...(segment && { segment }) });
    api(`/customers?${p}`).then(setData).catch(fail);
  }, [q, segment]);
  useEffect(() => { load(); }, [load]);

  const close = () => { setSheet(null); setMsg({}); };

  async function add(e) {
    e.preventDefault();
    try {
      await api('/customers', { method: 'POST', body: { name: f.name, email: f.email || undefined, phone: f.phone || undefined, consent: { email: f.consentEmail } } });
      setF(empty); setSheet(null); say('Customer added'); load();
    } catch (e) { fail(e); }
  }
  async function importCsv(e) {
    const file = e.target.files[0]; if (!file) return;
    try { const r = await api('/customers/import', { method: 'POST', csv: await file.text() }); setSheet(null); say(`Imported: ${r.created} new, ${r.updated} updated, ${r.skipped} skipped`); load(); }
    catch (er) { fail(er); }
    e.target.value = '';
  }
  async function remove(id) {
    if (!confirm('Delete this customer and their message history?')) return;
    try { await api(`/customers/${id}`, { method: 'DELETE' }); setSheet(null); say('Customer deleted'); load(); } catch (e) { fail(e); }
  }
  async function exportData(id) {
    try {
      const d = await api(`/customers/${id}/export`);
      const customer = d.customer || {};
      const headers = ['Record','Date','Name','Email','Phone','Visits','Total Spend','Loyalty Points','Status','Amount','Items','Channel','Details'];
      const rows = [[ 'Customer', customer.createdAt || '', customer.name || '', customer.email || '', customer.phone || '', customer.stats?.visits || 0, customer.stats?.totalSpend || 0, customer.loyalty?.points || 0, customer.unsubscribedAt ? 'Unsubscribed' : 'Active', '', '', '', '' ]];
      (d.orders || []).forEach((order) => rows.push(['Order', order.placedAt || '', customer.name || '', customer.email || '', customer.phone || '', '', '', '', order.status || '', order.total || 0, (order.items || []).map((item) => `${item.qty}x ${item.name}`).join('; '), '', '']));
      (d.messages || []).forEach((message) => rows.push(['Message', message.sentAt || message.createdAt || '', customer.name || '', customer.email || '', customer.phone || '', '', '', '', message.status || '', '', '', message.channel || '', message.error || '']));
      const csv = [headers, ...rows].map((row) => row.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
      const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a'); link.href = url; link.download = `customer-${customer.name || id}.csv`; link.click(); URL.revokeObjectURL(url);
    } catch (e) { fail(e); }
  }
  async function toggleEmailConsent(customer) {
    try {
      await api(`/customers/${customer._id}`, { method: 'PATCH', body: { consent: { email: !customer.consent?.email } } });
      setSheet({ ...customer, consent: { ...customer.consent, email: !customer.consent?.email } });
      load();
    } catch (e) { fail(e); }
  }
  async function sendFollowup(e) {
    e.preventDefault();
    try {
      const r = await api('/customers/send-followup', { method: 'POST', body: followup });
      setSheet(null); say(`Sent ${r.sent}, failed ${r.failed}, skipped ${r.skipped} of ${r.eligible}`);
    } catch (e) { fail(e); }
  }

  const person = sheet && typeof sheet === 'object' ? sheet : null;
  const label = (c) => c.name || c.phone || c.email || 'Guest';
  const seen = (c) => (c.stats?.lastVisitAt ? new Date(c.stats.lastVisitAt).toLocaleDateString() : 'Never');
  const error = msg.error && <p className="notice err">{msg.text}</p>;

  return (
    <>
      <PageHead title="Customers" sub={`${data.total} in total`}>
        <button className="ghost" onClick={() => setSheet('email')}><Icon name="mail" size={18} />Email</button>
        <button onClick={() => setSheet('add')}><Icon name="plus" size={18} />Add</button>
      </PageHead>

      <div className="row"><div className="search"><Icon name="search" size={20} /><input type="search" placeholder="Search name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
      <div className="chips" style={{ margin: '10px 0 12px' }}>
        {[['', 'All'], ['new', 'New'], ['loyal', 'Regulars'], ['lapsed', 'Away 30+ days'], ['vip', 'VIP']].map(([value, text]) => (
          <button key={text} className={segment === value ? 'active' : ''} onClick={() => setSegment(value)}>{text}</button>
        ))}
      </div>

      <section className="card">
        <ul className="list">
          {data.items.map((c) => (
            <li key={c._id}>
              <button className="item" onClick={() => setSheet(c)}>
                <span className="avatar">{label(c).slice(0, 1)}</span>
                <span className="item-main"><strong>{label(c)}</strong><small>{c.phone || c.email || 'No contact details'}</small><small>{c.loyalty?.points || 0} points{c.card?.code ? ` · ${c.card.stamps || 0} stamps` : ''}</small></span>
                <span className="item-end"><strong>{c.stats?.visits || 0} {c.stats?.visits === 1 ? 'visit' : 'visits'}</strong><small className="mute">{seen(c)}</small></span>
                <Icon name="chevron" size={18} />
              </button>
            </li>
          ))}
        </ul>
        {!data.items.length && <div className="empty-state">{q || segment ? 'Nobody matches this search.' : 'No customers yet. Add one, or print your counter QR so they can join.'}</div>}
      </section>

      <Sheet open={!!person} onClose={close} title={person ? label(person) : ''}>
        {person && <>
          {error}
          <p className="mute">{[person.phone, person.email].filter(Boolean).join(' · ') || 'No contact details'}</p>
          <div className="facts">
            <div><b>{person.stats?.visits || 0}</b><span>Visits</span></div>
            <div><b>{money(person.stats?.totalSpend)}</b><span>Spent</span></div>
            <div><b>{person.loyalty?.points || 0}</b><span>Points</span></div>
            {person.card?.code && <div><b>{person.card.stamps || 0}</b><span>Stamps</span></div>}
            {person.card?.rewards > 0 && <div><b>{person.card.rewards}</b><span>Rewards ready</span></div>}
          </div>
          <p className="mute">Last visit: {seen(person)}</p>
          <h3>Points history</h3>
          {log?.length === 0 && <p className="mute">No orders yet.</p>}
          <ul className="list">
            {log?.map((e) => (
              <li className="item" key={e.orderId}>
                <span className="item-main"><strong>Order {e.code}</strong><small>{new Date(e.at).toLocaleString()} · {money(e.total)}{e.cancelled ? ' · cancelled' : ''}</small></span>
                <span className="item-end"><strong>{e.cancelled ? '0' : [e.earned && `+${e.earned}`, e.redeemed && `−${e.redeemed}`].filter(Boolean).join(' ') || '0'} pts</strong><small className="mute">Balance {e.balance}</small></span>
              </li>
            ))}
          </ul>
          {person.unsubscribedAt
            ? <p className="notice">This customer unsubscribed from messages.</p>
            : <label className="check"><input type="checkbox" checked={!!person.consent?.email} onChange={() => toggleEmailConsent(person)} />Agrees to emails</label>}
          <div className="row split">
            <button className="ghost" onClick={() => exportData(person._id)}>Export data</button>
            <button className="ghost danger-button" onClick={() => remove(person._id)}>Delete</button>
          </div>
        </>}
      </Sheet>

      <Sheet open={sheet === 'add'} onClose={close} title="Add a customer">
        {error}
        <form className="form" onSubmit={add}>
          <label>Name<input autoComplete="off" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label>Phone<input type="tel" autoComplete="off" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <label>Email<input type="email" autoComplete="off" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={f.consentEmail} onChange={(e) => setF({ ...f, consentEmail: e.target.checked })} />Agrees to emails</label>
          <button className="big">Add customer</button>
        </form>
        <label>Or import a CSV file<input type="file" accept=".csv,text/csv" onChange={importCsv} /></label>
        <p className="mute">Columns: name, email, phone, birthday, consent_email, consent_sms, consent_whatsapp</p>
      </Sheet>

      <Sheet open={sheet === 'email'} onClose={close} title="Email your customers">
        {error}
        <p className="mute">Goes only to people who agreed to emails.</p>
        <form className="form" onSubmit={sendFollowup}>
          <label>Subject<input value={followup.subject} onChange={(e) => setFollowup({ ...followup, subject: e.target.value })} required /></label>
          <label>Message<textarea value={followup.text} onChange={(e) => setFollowup({ ...followup, text: e.target.value })} required /></label>
          <button className="big">Send email</button>
        </form>
      </Sheet>

      {!sheet && <Toast message={msg.text} error={msg.error} onClose={() => setMsg({})} />}
    </>
  );
}
