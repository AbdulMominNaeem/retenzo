import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Choice, Icon, PageHead, Sheet } from '../ui.jsx';

const money = (value) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(value || 0);
const tone = (status) => (status === 'cancelled' ? 'tag bad' : status === 'completed' ? 'tag good' : 'tag warm');
const sources = { builtin_pos: 'Retenzo POS', external_pos: 'External POS', manual: 'Manual', import: 'Import' };

export default function Orders() {
  const [data, setData] = useState({ items: [], total: 0 });
  const [summary, setSummary] = useState({ statusRows: [], sourceRows: [], recent: [] });
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [selected, setSelected] = useState(null);
  const [msg, setMsg] = useState('');

  const load = () => {
    const params = new URLSearchParams({ ...(q && { q }), ...(status && { status }), ...(source && { source }) });
    api(`/orders?${params}`).then(setData).catch((e) => setMsg(e.message));
  };
  useEffect(() => { api('/orders/summary').then(setSummary).catch(() => {}); }, []);
  useEffect(() => { const timer = setTimeout(load, 250); return () => clearTimeout(timer); }, [q, status, source]);

  const revenue = useMemo(() => summary.statusRows.reduce((sum, row) => sum + (row.revenue || 0), 0), [summary]);
  const who = (order) => order.customerId?.name || order.customerId?.email || 'Guest';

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
          {data.items.map((order) => (
            <li key={order._id}>
              <button className="item" onClick={() => setSelected(order)}>
                <span className="item-main"><strong>{order.code || order._id.slice(-6)} · {who(order)}</strong><small>{new Date(order.placedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
                <span className="item-end"><strong>{money(order.total)}</strong><span className={tone(order.status)}>{order.status}</span></span>
              </button>
            </li>
          ))}
        </ul>
        {!data.items.length && <div className="empty-state">No orders found.</div>}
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
        </>}
      </Sheet>
    </>
  );
}
