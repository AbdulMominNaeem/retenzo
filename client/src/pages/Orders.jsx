import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';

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
  useEffect(() => { load(); api('/orders/summary').then(setSummary).catch(() => {}); }, []);
  useEffect(() => { const timer = setTimeout(load, 250); return () => clearTimeout(timer); }, [q, status, source]);

  const money = (value) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(value || 0);
  const revenue = useMemo(() => summary.statusRows.reduce((sum, row) => sum + (row.revenue || 0), 0), [summary]);

  function exportCsv() {
    const headers = ['Order','Date','Customer','Email','Status','Source','Subtotal','Discount','Tax','Total','Items','Payment','Loyalty Earned','Loyalty Redeemed'];
    const rows = data.items.map((order) => [order.code || order._id, order.placedAt, order.customerId?.name || '', order.customerId?.email || '', order.status, order.source, order.subtotal, order.discount, order.tax, order.total, (order.items || []).map((item) => `${item.qty}x ${item.name}`).join('; '), order.paymentMethod || '', order.loyaltyEarned || 0, order.loyaltyRedeemed || 0]);
    const csv = [headers, ...rows].map((row) => row.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(url);
  }

  return (
    <>
      <div className="page-heading"><div><p className="eyebrow">Sales history</p><h2>Orders</h2></div><button className="ghost" onClick={exportCsv}>Export CSV</button></div>
      {msg && <p className="err notice">{msg}</p>}

      <div className="grid admin-summary">
        <div className="card stat"><b>{data.total}</b><span>Total matching orders</span></div>
        <div className="card stat"><b>{money(revenue)}</b><span>Order value</span></div>
        <div className="card stat"><b>{summary.statusRows.find((row) => row._id === 'completed')?.count || 0}</b><span>Completed orders</span></div>
      </div>

      <div className="card admin-toolbar">
        <input placeholder="Search order, code or item" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option><option value="open">Open</option><option value="preparing">Preparing</option><option value="ready">Ready</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>
        <select value={source} onChange={(e) => setSource(e.target.value)}><option value="">All sources</option><option value="builtin_pos">Built-in POS</option><option value="external_pos">External POS</option><option value="manual">Manual</option><option value="import">Import</option></select>
        <span className="count-badge">{data.total}</span>
      </div>

      <section className="card"><div className="table-wrap"><table>
        <thead><tr><th>Order</th><th>Placed</th><th>Customer</th><th>Items</th><th>Status</th><th>Source</th><th>Total</th><th /></tr></thead>
        <tbody>{data.items.map((order) => (
          <tr key={order._id}><td><strong>{order.code || order._id.slice(-6)}</strong></td><td>{new Date(order.placedAt).toLocaleString()}</td><td>{order.customerId?.name || order.customerId?.email || 'Guest'}</td><td>{order.items?.reduce((sum, item) => sum + (item.qty || 1), 0) || 0} items</td><td><span className="tag">{order.status}</span></td><td>{order.source}</td><td><strong>{money(order.total)}</strong></td><td><button className="ghost" onClick={() => setSelected(order)}>Details</button></td></tr>
        ))}{!data.items.length && <tr><td colSpan="8" className="mute">No orders found.</td></tr>}</tbody>
      </table></div></section>

      {selected && <section className="card admin-detail"><div className="section-heading"><div><p className="eyebrow">Order details</p><h3>{selected.code || selected._id}</h3></div><button className="ghost" onClick={() => setSelected(null)}>Close</button></div><div className="detail-stat-grid"><div><b>{money(selected.total)}</b><span>Total</span></div><div><b>{selected.loyaltyEarned || 0}</b><span>Loyalty earned</span></div><div><b>{selected.loyaltyRedeemed || 0}</b><span>Loyalty redeemed</span></div></div><div className="table-wrap"><table><thead><tr><th>Item</th><th>Quantity</th><th>Price</th><th>Line total</th></tr></thead><tbody>{(selected.items || []).map((item, index) => <tr key={index}><td>{item.name}</td><td>{item.qty}</td><td>{money(item.price)}</td><td>{money(item.qty * item.price)}</td></tr>)}</tbody></table></div></section>}
    </>
  );
}
