import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { money } from '../money.js';
import { Choice, Icon, PageHead, Sheet } from '../ui.jsx';

const tone = (status) => (status === 'cancelled' ? 'tag bad' : status === 'completed' ? 'tag good' : 'tag warm');
const NEXT = { open: 'preparing', preparing: 'ready', ready: 'completed' };
const STEP = { preparing: 'Start preparing', ready: 'Mark ready', completed: 'Mark done' };
const html = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const itemList = (order) => (order.items || []).map((i) => `${i.qty}× ${i.name}`).join(', ');

function receipt(o, business) {
  const w = window.open('', '_blank', 'width=320,height=480');
  if (!w) return alert('Allow pop-ups to print the receipt.');
  w.document.write(`<pre style="font:13px monospace">${business ? `${html(business)}\n` : ''}ORDER ${html(o.code || o._id)}\n${new Date(o.placedAt).toLocaleString()}\n--------------------\n${(o.items || []).map((i) => `${i.qty} x ${html(i.name)}  ${money(i.qty * i.price)}`).join('\n')}\n--------------------\nTOTAL ${money(o.total)}\nPaid: ${html(o.paymentMethod || '')}\n--------------------\nPowered by Retenzo</pre>`);
  w.print();
}

const sources = { builtin_pos: 'Retenzo POS', external_pos: 'External POS', manual: 'Manual', import: 'Import' };

export default function Orders({ restaurant }) {
  const [data, setData] = useState({ items: [], total: 0 });
  const [summary, setSummary] = useState({ statusRows: [], sourceRows: [], recent: [] });
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [selected, setSelected] = useState(null);
  const [msg, setMsg] = useState('');
  const [active, setActive] = useState([]); // being made right now
  const [busy, setBusy] = useState('');

  const load = () => {
    const params = new URLSearchParams({ ...(q && { q }), ...(status && { status }), ...(source && { source }) });
    api(`/orders?${params}`).then(setData).catch((e) => setMsg(e.message));
  };
  const loadSummary = () => api('/orders/summary').then(setSummary).catch(() => {});
  const loadActive = () => api('/orders?status=active').then((r) => setActive([...r.items].reverse())).catch(() => {}); // oldest first
  useEffect(() => {
    loadSummary(); loadActive();
    const timer = setInterval(loadActive, 15000); // new orders from the till appear by themselves
    return () => clearInterval(timer);
  }, []);
  useEffect(() => { const timer = setTimeout(load, 250); return () => clearTimeout(timer); }, [q, status, source]);

  const revenue = useMemo(() => summary.statusRows.reduce((sum, row) => sum + (row.revenue || 0), 0), [summary]);
  const who = (order) => order.customerId?.name || order.customerId?.email || 'Guest';

  async function move(order, next) {
    if (next === 'cancelled' && !confirm('Cancel this order?')) return;
    setBusy(order._id); setMsg('');
    try { await api(`/pos/orders/${order._id}/status`, { method: 'PATCH', body: { status: next } }); } catch (e) { setMsg(e.message); }
    await loadActive(); load(); loadSummary(); setBusy('');
  }
  // With no status chosen, the history leaves out what is already listed above it.
  const history = status ? data.items : data.items.filter((order) => !NEXT[order.status]);

  function exportCsv() {
    const headers = ['Order','Date','Customer','Email','Status','Source','Subtotal','Discount','Tax','Total','Items','Payment','Loyalty Earned','Loyalty Redeemed'];
    const rows = data.items.map((order) => [order.code || order._id, order.placedAt, order.customerId?.name || '', order.customerId?.email || '', order.status, order.source, order.subtotal, order.discount, order.tax, order.total, (order.items || []).map((item) => `${item.qty}x ${item.name}`).join('; '), order.paymentMethod || '', order.loyaltyEarned || 0, order.loyaltyRedeemed || 0]);
    const csv = [headers, ...rows].map((row) => row.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(url);
  }

  return (
    <>
      <PageHead title="Orders" sub={`${data.total} matching`}><button className="ghost" onClick={exportCsv}>Export CSV</button></PageHead>
      {msg && <p className="notice err">{msg}</p>}

      {!!active.length && (
        <section className="card">
          <div className="section-heading"><h3>In progress</h3><span className="count-badge">{active.length}</span></div>
          <ul className="list">
            {active.map((order) => (
              <li key={order._id}>
                <div className="item">
                  <span className="item-main wrap"><strong>{order.code || order._id.slice(-6)} · {who(order)}</strong><small>{itemList(order)}</small></span>
                  <span className="item-end"><strong>{money(order.total)}</strong><span className={tone(order.status)}>{order.status}</span></span>
                </div>
                <div className="item-actions">
                  <button disabled={busy === order._id} onClick={() => move(order, NEXT[order.status])}>{STEP[NEXT[order.status]]}</button>
                  <button className="ghost danger-button" disabled={busy === order._id} onClick={() => move(order, 'cancelled')}>Cancel</button>
                  <button className="ghost" onClick={() => receipt(order, restaurant?.name)}>Receipt</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="stats">
        <div className="stat"><b>{money(revenue)}</b><span>Order value</span></div>
        <div className="stat"><b>{summary.statusRows.find((row) => row._id === 'completed')?.count || 0}</b><span>Completed</span></div>
      </div>

      <div className="form" style={{ marginBottom: 12 }}>
        <div className="search"><Icon name="search" size={20} /><input type="search" placeholder="Search order code or item" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Choice label="Status" value={status} onChange={setStatus} options={[['', 'All'], ['open', 'Open'], ['preparing', 'Preparing'], ['ready', 'Ready'], ['completed', 'Done'], ['cancelled', 'Cancelled']]} />
        <Choice label="From" value={source} onChange={setSource} options={[['', 'Anywhere'], ...Object.entries(sources)]} />
      </div>

      <section className="card">
        <ul className="list">
          {history.map((order) => (
            <li key={order._id}>
              <button className="item" onClick={() => setSelected(order)}>
                <span className="item-main"><strong>{order.code || order._id.slice(-6)} · {who(order)}</strong><small>{new Date(order.placedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
                <span className="item-end"><strong>{money(order.total)}</strong><span className={tone(order.status)}>{order.status}</span></span>
              </button>
            </li>
          ))}
        </ul>
        {!history.length && <div className="empty-state">No orders found.</div>}
      </section>

      <Sheet open={!!selected} onClose={() => setSelected(null)} title={selected ? `Order ${selected.code || selected._id.slice(-6)}` : ''}>
        {selected && <>
          <p className="mute">{who(selected)} · {sources[selected.source] || selected.source} · {new Date(selected.placedAt).toLocaleString()}</p>
          <ul className="list">
            {(selected.items || []).map((item, index) => (
              <li key={index} className="item"><span className="item-main"><strong>{item.name}</strong><small>{item.qty} × {money(item.price)}</small></span><strong>{money(item.qty * item.price)}</strong></li>
            ))}
          </ul>
          <div className="facts">
            <div><b>{money(selected.total)}</b><span>Total</span></div>
            <div><b>{selected.loyaltyEarned || 0}</b><span>Points earned</span></div>
            <div><b>{selected.loyaltyRedeemed || 0}</b><span>Points used</span></div>
          </div>
          <button type="button" className="ghost" onClick={() => receipt(selected, restaurant?.name)}>Print receipt</button>
        </>}
      </Sheet>
    </>
  );
}
