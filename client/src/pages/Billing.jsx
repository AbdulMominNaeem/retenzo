// The owner pays for a plan. Payment happens on Safepay's own page.
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Loading, PageHead, Toast } from '../ui.jsx';

const INCLUDES = { loyalty: 'Stamp card', automations: 'Automatic messages', deals: 'Deals', integrations: 'Integrations' };
const rupees = (n) => `Rs ${n.toLocaleString('en-PK')}`;
const name = (plan) => plan.slice(0, 1).toUpperCase() + plan.slice(1);
const date = (d) => new Date(d).toLocaleDateString();

export default function Billing({ onChanged }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  // Loading also confirms any payment just made, so refresh the rest of the app after it.
  useEffect(() => { api('/billing').then((d) => { setData(d); if (d.paidUntil) onChanged?.(); }).catch((e) => setErr(e.message)); }, []);
  if (!data) return err ? <p className="notice err">{err}</p> : <Loading />;

  async function pay(plan) {
    setBusy(plan); setErr('');
    try { window.location.assign((await api('/billing/checkout', { method: 'POST', body: { plan } })).url); }
    catch (e) { setErr(e.message); setBusy(''); }
  }

  return (
    <div className="narrow">
      <PageHead title="Plan and payment" sub={data.paidUntil ? `${name(data.plan)} plan, paid until ${date(data.paidUntil)}` : `You are on the ${name(data.plan || 'pro')} plan`} />
      {!data.enabled && <section className="card"><p>Online payment is not available yet. Contact us to change your plan.</p></section>}
      {data.enabled && data.test && <p className="notice">Test mode: no real money is taken.</p>}
      {data.enabled && data.plans.map((p) => (
        <section className="card" key={p.id}>
          <div className="section-heading"><h3>{name(p.id)}</h3><strong>{rupees(p.price)}</strong></div>
          <p className="mute">{Object.keys(INCLUDES).filter((k) => p.services[k]).map((k) => INCLUDES[k]).join(' · ')}</p>
          <button className="big wide" disabled={!!busy} onClick={() => pay(p.id)}>{busy === p.id ? 'Opening Safepay…' : `Pay for ${data.days} days`}</button>
        </section>
      ))}
      {data.payments.length > 0 && (
        <section className="card">
          <h3>Payments</h3>
          <ul className="list">
            {data.payments.map((p) => <li className="item" key={p.id}><span className="item-main"><strong>{rupees(p.amount)}</strong><small>{name(p.plan)} · {date(p.paidAt)}</small></span><span className="tag good">Paid</span></li>)}
          </ul>
        </section>
      )}
      <Toast message={err} error onClose={() => setErr('')} />
    </div>
  );
}
