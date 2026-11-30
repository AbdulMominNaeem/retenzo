import { useEffect, useState } from 'react';
import { api } from '../api';

export default function Deals({ owner }) {
  const [deals, setDeals] = useState([]);
  const [menu, setMenu] = useState([]);
  const [form, setForm] = useState({ name: '', description: '', dealType: 'party', value: '', minPartySize: 2, maxPartySize: 4, minSpend: '', startAt: '', endAt: '', active: true, menuItemIds: [] });
  const [msg, setMsg] = useState('');

  const load = () => {
    api('/deals').then(setDeals).catch((e) => setMsg(e.message));
    api('/menu').then(setMenu).catch(() => {});
  };
  useEffect(load, []);

  async function create(e) {
    e.preventDefault(); setMsg('');
    try {
      await api('/deals', { method: 'POST', body: form });
      setForm({ name: '', description: '', dealType: 'party', value: '', minPartySize: 2, maxPartySize: 4, minSpend: '', startAt: '', endAt: '', active: true, menuItemIds: [] });
      setMsg('Deal created'); load();
    } catch (e) { setMsg(e.message); }
  }

  async function toggle(deal) {
    try { await api(`/deals/${deal._id}`, { method: 'PATCH', body: { active: !deal.active } }); load(); }
    catch (e) { setMsg(e.message); }
  }

  async function remove(deal) {
    if (!confirm(`Delete ${deal.name}?`)) return;
    try { await api(`/deals/${deal._id}`, { method: 'DELETE' }); load(); }
    catch (e) { setMsg(e.message); }
  }

  async function sendRecommendations() {
    setMsg('');
    try {
      const result = await api('/deals/send-recommendations', { method: 'POST' });
      setMsg(`Smart follow-ups: ${result.sent} sent, ${result.failed} failed, ${result.skipped} skipped, ${result.eligible} eligible`);
    } catch (e) { setMsg(e.message); }
  }

  return (
    <>
      <div className="page-heading"><div><p className="eyebrow">Promotions</p><h2>Deals & party offers</h2></div>{owner && <button onClick={sendRecommendations}>Send smart follow-ups</button>}</div>
      {msg && <p className={msg.includes('sent') || msg.includes('created') ? 'ok notice' : 'err notice'}>{msg}</p>}

      {owner && <form className="card admin-create" onSubmit={create}>
        <div className="section-heading"><div><p className="eyebrow">New promotion</p><h3>Create deal</h3></div></div>
        <div className="admin-form-grid">
          <label>Deal name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Family dinner for 4" required /></label>
          <label>Deal type<select value={form.dealType} onChange={(e) => setForm({ ...form, dealType: e.target.value })}><option value="party">Party deal</option><option value="percentage">Percentage discount</option><option value="fixed">Fixed discount</option></select></label>
          <label>{form.dealType === 'percentage' ? 'Percentage' : 'Discount value'}<input type="number" min="0" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} required /></label>
          <label>Minimum guests<input type="number" min="1" value={form.minPartySize} onChange={(e) => setForm({ ...form, minPartySize: e.target.value })} /></label>
          <label>Maximum guests<input type="number" min="1" value={form.maxPartySize} onChange={(e) => setForm({ ...form, maxPartySize: e.target.value })} /></label>
          <label>Minimum spend<input type="number" min="0" value={form.minSpend} onChange={(e) => setForm({ ...form, minSpend: e.target.value })} /></label>
          <label>Start date<input type="datetime-local" value={form.startAt} onChange={(e) => setForm({ ...form, startAt: e.target.value })} /></label>
          <label>End date<input type="datetime-local" value={form.endAt} onChange={(e) => setForm({ ...form, endAt: e.target.value })} /></label>
          <label>Included products<select multiple value={form.menuItemIds} onChange={(e) => setForm({ ...form, menuItemIds: [...e.target.selectedOptions].map((option) => option.value) })}>{menu.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
        </div>
        <label style={{ display: 'grid', gap: 5 }}><span>Description</span><textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Four mains, two sides and a shared dessert" /></label>
        <div className="row"><label><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Active</label><button>Create deal</button></div>
      </form>}

      <section className="card"><div className="table-wrap"><table>
        <thead><tr><th>Deal</th><th>Type</th><th>Party</th><th>Offer</th><th>Validity</th><th>Status</th>{owner && <th>Actions</th>}</tr></thead>
        <tbody>{deals.map((deal) => (
          <tr key={deal._id}><td><strong>{deal.name}</strong><br /><span className="mute">{deal.description}</span></td><td>{deal.dealType}</td><td>{deal.minPartySize}–{deal.maxPartySize}</td><td>{deal.dealType === 'percentage' ? `${deal.value}%` : deal.dealType === 'fixed' ? `${deal.value.toFixed(2)} off` : 'Party offer'}</td><td>{deal.startAt ? new Date(deal.startAt).toLocaleDateString() : 'Anytime'} – {deal.endAt ? new Date(deal.endAt).toLocaleDateString() : 'No end'}</td><td><span className={deal.active ? 'tag active-tag' : 'tag'}>{deal.active ? 'Active' : 'Paused'}</span></td>{owner && <td><div className="row"><button className="ghost" onClick={() => toggle(deal)}>{deal.active ? 'Pause' : 'Activate'}</button><button className="ghost danger-button" onClick={() => remove(deal)}>Delete</button></div></td>}</tr>
        ))}{!deals.length && <tr><td colSpan="7" className="mute">No deals created yet.</td></tr>}</tbody>
      </table></div></section>
    </>
  );
}
