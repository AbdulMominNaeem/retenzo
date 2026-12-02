import { useEffect, useState } from 'react';
import { api } from '../api';

function RevenueChart({ trend, money }) {
  const max = Math.max(...trend.map((row) => Number(row.revenue) || 0), 1);
  const points = trend.map((row, index) => {
    const x = trend.length === 1 ? 340 : (index / (trend.length - 1)) * 680;
    const y = 170 - ((Number(row.revenue) || 0) / max) * 130;
    return `${x},${y}`;
  }).join(' ');
  if (!trend.length) return <div className="chart-empty">No trend data in this period.</div>;
  return (
    <div className="dashboard-chart">
      <svg viewBox="0 0 680 180" role="img" aria-label="Daily revenue chart">
        <defs><linearGradient id="dashboardFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c79a68" stopOpacity=".38"/><stop offset="1" stopColor="#c79a68" stopOpacity="0"/></linearGradient></defs>
        {[40,85,130,175].map((y) => <line key={y} x1="0" y1={y} x2="680" y2={y} stroke="#e9dfd1" strokeWidth="1" />)}
        <polygon points={`0,180 ${points} 680,180`} fill="url(#dashboardFill)" />
        <polyline points={points} fill="none" stroke="#a66f3d" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        {trend.map((row, index) => <circle key={row._id} cx={trend.length === 1 ? 340 : (index / (trend.length - 1)) * 680} cy={170 - ((Number(row.revenue) || 0) / max) * 130} r="4" fill="#fff" stroke="#a66f3d" strokeWidth="3"><title>{row._id}: {money(row.revenue)}</title></circle>)}
      </svg>
    </div>
  );
}

export default function Dashboard() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/dashboard').then(setD).catch((e) => setErr(e.message)); }, []);
  if (err) return <p className="err">{err}</p>;
  if (!d) return <p>Loading…</p>;
  const stat = (v, l) => <div className="card stat"><b>{v}</b><span>{l}</span></div>;
  const money = (value) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(value || 0);
  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">{d.admin ? 'Platform overview' : 'Business overview'}</p><h2>{d.admin ? 'All restaurants' : 'Good to see you'}</h2></div>
        <span className="date-pill">Last 30 days</span>
      </div>
      <div className="grid">
        {d.admin && stat(d.restaurants, 'Restaurants')}
        {d.admin && stat(d.users, 'Users')}
        {stat(d.customers, d.admin ? 'Total customers' : 'Customers')}
        {stat(`${d.repeatRate}%`, 'Repeat customers')}
        {stat(d.orders30d, 'Orders')}
        {stat(money(d.revenue30d), 'Revenue')}
        {stat(d.messages30d?.sent || 0, 'Messages sent')}
        {stat((d.messages30d?.skipped || 0) + (d.messages30d?.failed || 0), 'Skipped / failed')}
        {stat(money(d.averageOrderValue), 'Average order value')}
        {stat(money(d.tax), 'Tax collected')}
        {stat(money(d.discount), 'Discounts given')}
      </div>
      {d.admin && (
        <section className="card restaurant-performance">
          <div className="section-heading"><div><p className="eyebrow">Restaurant performance</p><h3>Revenue and activity</h3></div></div>
          <div className="table-wrap"><table>
            <thead><tr><th>Restaurant</th><th>Status</th><th>Customers</th><th>Repeat</th><th>Orders (30d)</th><th>Revenue (30d)</th></tr></thead>
            <tbody>{(d.restaurantRows || []).map((r) => (
              <tr key={r.id}><td><strong>{r.name}</strong><br /><span className="mute">{r.slug}</span></td><td><span className={r.status === 'active' ? 'tag active-tag' : 'tag'}>{r.status}</span></td><td>{r.customers}</td><td>{r.repeatCustomers}</td><td>{r.orders30d}</td><td><strong>{money(r.revenue30d)}</strong></td></tr>
            ))}{!(d.restaurantRows || []).length && <tr><td colSpan="6" className="mute">No restaurants found.</td></tr>}</tbody>
          </table></div>
        </section>
      )}
      {!d.admin && (
        <>
          <section className="card">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Product performance</p>
                <h3>Top-selling items</h3>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Quantity</th>
                    <th>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {(d.topItems || []).map((item) => (
                    <tr key={item.name}>
                      <td><strong>{item.name}</strong></td>
                      <td>{item.quantity}</td>
                      <td>{money(item.revenue)}</td>
                    </tr>
                  ))}
                  {!(d.topItems || []).length && <tr><td colSpan="3" className="mute">No sales in this period.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Sales trend</p>
                <h3>Daily revenue</h3>
              </div>
            </div>
            <RevenueChart trend={d.trend || []} money={money} />
          </section>
        </>
      )}
    </>
  );
}
