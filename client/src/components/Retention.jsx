import { useEffect, useState } from 'react';
import { api } from '../api';

function List({ title, total, rows, empty, tone }) {
  return (
    <section className="card">
      <div className="section-heading"><h3>{title}</h3><span className="count-badge">{total}</span></div>
      <ul className="list">
        {rows.map((c) => {
          const name = c.name || c.phone || c.email || 'Guest';
          return (
            <li key={c._id} className="item">
              <span className="avatar">{name.slice(0, 1)}</span>
              <span className="item-main"><strong>{name}</strong><small>{c.stats.visits} {c.stats.visits === 1 ? 'visit' : 'visits'}</small></span>
              <span className={`tag ${tone}`}>{new Date(c.stats.lastVisitAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
            </li>
          );
        })}
      </ul>
      {!rows.length && <div className="empty-state">{empty}</div>}
    </section>
  );
}

export default function Retention() {
  const [d, setD] = useState(null);
  useEffect(() => { api('/loyalty/retention').then(setD).catch(() => {}); }, []);
  if (!d) return null;
  return (
    <div className="retention">
      <List title="Coming back" total={d.comingBackCount} rows={d.comingBack} empty="No repeat visitors yet." tone="good" />
      <List title={`Away ${d.days}+ days`} total={d.stoppedCount} rows={d.stopped} empty="Nobody has stopped coming." tone="bad" />
    </div>
  );
}
