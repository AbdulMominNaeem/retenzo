import { useEffect, useState } from 'react';
import { api } from '../api';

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
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Orders</th>
                    <th>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {(d.trend || []).map((row) => (
                    <tr key={row._id}>
                      <td>{row._id}</td>
                      <td>{row.orders}</td>
                      <td>{money(row.revenue)}</td>
                    </tr>
                  ))}
                  {!(d.trend || []).length && <tr><td colSpan="3" className="mute">No trend data in this period.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
