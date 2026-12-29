import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import Retention from '../components/Retention.jsx';
import { BrandMark, Icon, Loading } from '../ui.jsx';

const money = (value) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(value || 0);

function RevenueChart({ trend }) {
  if (!trend.length) return <div className="empty-state">Sales will show here after your first order.</div>;
  const max = Math.max(...trend.map((row) => Number(row.revenue) || 0), 1);
  const slot = 600 / Math.max(trend.length, 7);
  return (
    <div className="chart">
      <svg viewBox="0 0 600 180" preserveAspectRatio="none" role="img" aria-label="Revenue per day">
        {trend.map((row, i) => {
          const h = Math.max(4, ((Number(row.revenue) || 0) / max) * 170);
          return <rect key={row._id} x={i * slot + slot * 0.15} y={180 - h} width={slot * 0.7} height={h} rx={Math.min(6, slot * 0.3)} fill="var(--accent)"><title>{row._id}: {money(row.revenue)}</title></rect>;
        })}
      </svg>
      <div className="chart-labels"><span>{trend[0]._id}</span>{trend.length > 1 && <span>{trend[trend.length - 1]._id}</span>}</div>
    </div>
  );
}

export default function Dashboard({ restaurant }) {
  const services = restaurant?.services;
  const has = (service) => services?.[service] !== false;
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/dashboard').then(setD).catch((e) => setErr(e.message)); }, []);
  if (err) return <p className="notice err">{err}</p>;
  if (!d) return <Loading />;
  const stat = (v, l, extra = '') => <div className={`stat ${extra}`}><b>{v}</b><span>{l}</span></div>;
  const quick = (to, label, icon) => <Link to={to}><Icon name={icon} />{label}</Link>;
  return (
    <>
      <header className="welcome">
        {!d.admin && <BrandMark restaurant={restaurant} />}
        <div><h2>{d.admin ? 'All restaurants' : restaurant?.name}</h2><p className="mute">The last 30 days</p></div>
      </header>
      <div className="stats">
        {stat(money(d.revenue30d), 'Revenue', 'hero-stat')}
        {d.admin && stat(d.restaurants, 'Restaurants')}
        {d.admin && stat(d.users, 'Users')}
        {stat(d.orders30d, 'Orders')}
        {stat(d.customers, 'Customers')}
        {stat(`${d.repeatRate}%`, 'Come back again')}
        {stat(money(d.averageOrderValue), 'Average order')}
      </div>
      <div className="quick">
        {d.admin ? quick('/dashboard/admin', 'Manage restaurants', 'store') : <>
          {has('loyalty') && quick('/dashboard/scan', 'Scan a card', 'scan')}
          {quick('/dashboard/customers', 'Customers', 'users')}
          {has('automations') && quick('/dashboard/automations', 'Messages', 'bolt')}
          {quick('/dashboard/orders', 'Orders', 'receipt')}
        </>}
      </div>

      {d.admin && (
        <section className="card">
          <h3>Restaurant performance</h3>
          <ul className="list">
            {(d.restaurantRows || []).map((r) => (
              <li key={r.id} className="item">
                <span className="avatar">{r.name.slice(0, 1)}</span>
                <span className="item-main"><strong>{r.name}</strong><small>{r.customers} customers · {r.orders30d} orders</small></span>
                <span className="item-end"><strong>{money(r.revenue30d)}</strong>{r.status !== 'active' && <span className="tag bad">{r.status}</span>}</span>
              </li>
            ))}
          </ul>
          {!(d.restaurantRows || []).length && <div className="empty-state">No restaurants yet.</div>}
        </section>
      )}

      {!d.admin && (
        <>
          <Retention />
          <section className="card">
            <h3>Daily revenue</h3>
            <RevenueChart trend={d.trend || []} />
          </section>
          <section className="card">
            <h3>Best sellers</h3>
            <ul className="list">
              {(d.topItems || []).map((item, i) => (
                <li key={item.name} className="item">
                  <span className="avatar">{i + 1}</span>
                  <span className="item-main"><strong>{item.name}</strong><small>{item.quantity} sold</small></span>
                  <strong>{money(item.revenue)}</strong>
                </li>
              ))}
            </ul>
            {!(d.topItems || []).length && <div className="empty-state">No sales in this period.</div>}
          </section>
          <section className="card">
            <h3>Messages and money</h3>
            <div className="facts">
              <div><b>{d.messages30d?.sent || 0}</b><span>Messages sent</span></div>
              <div><b>{(d.messages30d?.skipped || 0) + (d.messages30d?.failed || 0)}</b><span>Skipped or failed</span></div>
              <div><b>{money(d.discount)}</b><span>Discounts</span></div>
              <div><b>{money(d.tax)}</b><span>Tax</span></div>
            </div>
          </section>
        </>
      )}
    </>
  );
}
