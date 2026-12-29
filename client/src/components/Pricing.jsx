// Plans on the landing page. Choosing one starts sign-up with payment.
import { Link } from 'react-router-dom';

const FEATURES = { loyalty: 'Digital stamp card and scanner', automations: 'Automatic messages', deals: 'Deals', integrations: 'WhatsApp and POS integrations' };

export default function Pricing({ sale }) {
  return (
    <section className="pricing-section" id="pricing">
      <h2>Simple plans, <em>paid in rupees.</em></h2>
      <p>Pay securely with Safepay. Each payment covers {sale.days} days.{sale.test && ' Test mode: no real money is taken.'}</p>
      <div className="pricing-grid">
        {sale.plans.map((p) => (
          <article key={p.id}>
            <h3>{p.id}</h3>
            <strong>Rs {p.price.toLocaleString('en-PK')}</strong>
            <ul>{Object.keys(FEATURES).filter((k) => p.services[k]).map((k) => <li key={k}>✓ {FEATURES[k]}</li>)}</ul>
            <Link className="cta-primary" to={`/register?plan=${p.id}`}>Choose {p.id}</Link>
          </article>
        ))}
      </div>
    </section>
  );
}
