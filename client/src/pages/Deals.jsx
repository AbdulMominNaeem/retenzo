import { useEffect, useState } from 'react';
import { api } from '../api';
import { money } from '../money.js';
import { Choice, Icon, PageHead, Sheet, Stepper, Toast } from '../ui.jsx';

export default function Deals({ owner }) {
  const [deals, setDeals] = useState([]);
  const [menu, setMenu] = useState([]);
  const [form, setForm] = useState({ name: '', description: '', dealType: 'party', value: '', minPartySize: 2, maxPartySize: 4, minSpend: '', startAt: '', endAt: '', active: true, menuItemIds: [] });
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(false);

  const load = () => {
    api('/deals').then(setDeals).catch((e) => setMsg(e.message));
    api('/menu').then(setMenu).catch(() => {});
  };
  useEffect(load, []);

  async function create(e) {
    e.preventDefault(); setMsg('');
    try {
      await api('/deals', { method: 'POST', body: { ...form, value: form.value || 0 } });
      setForm({ name: '', description: '', dealType: 'party', value: '', minPartySize: 2, maxPartySize: 4, minSpend: '', startAt: '', endAt: '', active: true, menuItemIds: [] });
      setMsg('Deal created'); setOpen(false); load();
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

  const good = msg.startsWith('Smart') || msg === 'Deal created';
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const offer = (d) => (d.dealType === 'percentage' ? `${d.value}% off` : d.dealType === 'fixed' ? `${money(d.value)} off` : 'Party offer');
  const day = (v) => new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  // An item appears in menuItemIds once for every unit, so two lattes are listed twice.
  const qtyIn = (ids, id) => (ids || []).filter((x) => x === id).length;
  const chosen = menu.filter((m) => form.menuItemIds.includes(m._id));
  const namesIn = (deal) => menu.map((m) => [m.name, qtyIn(deal.menuItemIds, m._id)]).filter(([, n]) => n).map(([name, n]) => (n > 1 ? `${n}× ${name}` : name)).join(', ');
  const setQty = (id, qty) => setForm((f) => ({ ...f, menuItemIds: [...f.menuItemIds.filter((x) => x !== id), ...Array(Math.max(0, Math.min(50, qty))).fill(id)] }));

  return (
    <>
      <PageHead title="Deals" sub="Offers and party packages">
        {owner && <button className="ghost" onClick={sendRecommendations}><Icon name="mail" size={18} />Send follow-ups</button>}
        {owner && <button onClick={() => { setMsg(''); setOpen(true); }}><Icon name="plus" size={18} />New deal</button>}
      </PageHead>

      <section className="card">
        <ul className="list">
          {deals.map((deal) => (
            <li key={deal._id}>
              <div className="item">
                <span className="avatar"><Icon name="gift" /></span>
                <span className="item-main"><strong>{deal.name}</strong><small>{offer(deal)} · {deal.minPartySize}–{deal.maxPartySize} guests</small>{namesIn(deal) && <small>{namesIn(deal)}</small>}<small>{deal.startAt ? day(deal.startAt) : 'Anytime'} – {deal.endAt ? day(deal.endAt) : 'no end date'}</small></span>
                {owner
                  ? <input type="checkbox" aria-label={`${deal.name} is active`} checked={!!deal.active} onChange={() => toggle(deal)} />
                  : <span className={deal.active ? 'tag good' : 'tag'}>{deal.active ? 'Active' : 'Paused'}</span>}
              </div>
              {deal.description && <p className="mute">{deal.description}</p>}
              {owner && <div className="item-actions"><button className="ghost danger-button" onClick={() => remove(deal)}>Delete</button></div>}
            </li>
          ))}
        </ul>
        {!deals.length && <div className="empty-state">No deals yet.</div>}
      </section>

      <Sheet open={open} onClose={() => setOpen(false)} title="New deal">
        {msg && !good && <p className="notice err">{msg}</p>}
        <form className="form" onSubmit={create}>
          <label>Deal name<input value={form.name} onChange={set('name')} placeholder="Family dinner for 4" required /></label>
          <Choice label="Kind of deal" value={form.dealType} onChange={(dealType) => setForm({ ...form, dealType })} options={[['party', 'Party package'], ['percentage', '% off'], ['fixed', 'Money off']]} />
          {form.dealType === 'percentage' && <Choice label="How much off" value={Number(form.value)} onChange={(value) => setForm({ ...form, value })} options={[5, 10, 15, 20, 25, 50].map((n) => [n, `${n}%`])} />}
          {form.dealType === 'fixed' && <label>Amount off<input type="number" inputMode="decimal" min="0" value={form.value} onChange={set('value')} required /></label>}
          <Stepper label="Guests, at least" min={1} max={50} value={form.minPartySize} onChange={(minPartySize) => setForm({ ...form, minPartySize, maxPartySize: Math.max(minPartySize, form.maxPartySize) })} />
          <Stepper label="Guests, at most" min={1} max={50} value={form.maxPartySize} onChange={(maxPartySize) => setForm({ ...form, maxPartySize, minPartySize: Math.min(maxPartySize, form.minPartySize) })} />
          <label>Add items from your menu<select value="" onChange={(e) => e.target.value && setQty(e.target.value, 1)}>
            <option value="">{menu.length ? 'Choose an item…' : 'Your menu is empty: add items under Sell'}</option>
            {[...new Set(menu.map((m) => m.category || 'General'))].map((category) => (
              <optgroup key={category} label={category}>
                {menu.filter((m) => (m.category || 'General') === category && !form.menuItemIds.includes(m._id)).map((m) => <option key={m._id} value={m._id}>{m.name} · {money(m.price)}</option>)}
              </optgroup>
            ))}
          </select></label>
          {!!chosen.length && (
            <ul className="list">
              {chosen.map((m) => (
                <li className="item" key={m._id}>
                  {m.imageUrl && <img className="product-image" src={m.imageUrl} alt="" />}
                  <span className="item-main"><strong>{m.name}</strong><small>{money(m.price * qtyIn(form.menuItemIds, m._id))}</small></span>
                  <div className="stepper">
                    <button type="button" className="ghost" onClick={() => setQty(m._id, qtyIn(form.menuItemIds, m._id) - 1)} aria-label={`One less ${m.name}`}><Icon name="minus" size={18} /></button>
                    <b>{qtyIn(form.menuItemIds, m._id)}</b>
                    <button type="button" className="ghost" onClick={() => setQty(m._id, qtyIn(form.menuItemIds, m._id) + 1)} aria-label={`One more ${m.name}`}><Icon name="plus" size={18} /></button>
                  </div>
                </li>
              ))}
              <li className="item"><span className="item-main"><strong>Menu price together</strong></span><strong>{money(chosen.reduce((sum, m) => sum + m.price * qtyIn(form.menuItemIds, m._id), 0))}</strong></li>
            </ul>
          )}
          <details><summary><strong>Dates, minimum spend and description</strong></summary><div className="form">
          <label>Minimum spend<input type="number" inputMode="decimal" min="0" value={form.minSpend} onChange={set('minSpend')} /></label>
          <label>Starts<input type="datetime-local" value={form.startAt} onChange={set('startAt')} /></label>
          <label>Ends<input type="datetime-local" value={form.endAt} onChange={set('endAt')} /></label>
          <label>Description<textarea value={form.description} onChange={set('description')} placeholder="Four mains, two sides and a shared dessert" /></label>
          </div></details>
          <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Active now</label>
          <button className="big">Create deal</button>
        </form>
      </Sheet>

      {!open && <Toast message={msg} error={!good} onClose={() => setMsg('')} />}
    </>
  );
}
