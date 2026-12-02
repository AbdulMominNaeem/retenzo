import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ThemeToggle from '../components/ThemeToggle.jsx';

function Icon({ name, size = 20 }) {
  const icons = {
    spark: '✦', chart: '⌁', customers: '◎', automations: '↗', pos: '▣', orders: '▤', shield: '◇', check: '✓', arrow: '→', chat: '◌'
  };
  return <span className="landing-icon" style={{ '--icon-size': `${size}px` }} aria-hidden="true">{icons[name]}</span>;
}

export default function Landing({ theme, onToggleTheme }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState([{ from: 'bot', text: 'Hi! Welcome to Retenzo. How can we help your restaurant grow?' }]);
  const [draft, setDraft] = useState('');
  const chatEnd = useRef(null);

  useEffect(() => {
    const baseUrl = import.meta.env.VITE_CHATWOOT_BASE_URL;
    const websiteToken = import.meta.env.VITE_CHATWOOT_WEBSITE_TOKEN;
    if (!baseUrl || !websiteToken) return;
    const script = document.createElement('script');
    script.src = `${baseUrl.replace(/\/$/, '')}/packs/js/sdk.js`;
    script.defer = true;
    script.async = true;
    script.onload = () => window.chatwootSDK?.run({ websiteToken, baseUrl: baseUrl.replace(/\/$/, '') });
    document.body.appendChild(script);
  }, []);

  useEffect(() => chatEnd.current?.scrollIntoView({ behavior: 'smooth' }), [messages, chatOpen]);

  const sendMessage = (event) => {
    event.preventEvent?.();
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setMessages((current) => [...current, { from: 'user', text }, { from: 'bot', text: 'Thanks — your message has been received. A Retenzo specialist will help you shortly.' }]);
    setDraft('');
  };

  return (
    <div className="landing-page">
      <header className="landing-nav">
        <Link className="landing-brand" to="/" aria-label="Retenzo home"><span className="landing-brand-mark">R</span><span>Retenzo</span></Link>
        <button className="landing-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle menu">☰</button>
        <nav className={menuOpen ? 'open' : ''}>
          <a href="#product" onClick={() => setMenuOpen(false)}>Product</a>
          <a href="#features" onClick={() => setMenuOpen(false)}>Features</a>
          <a href="#overview" onClick={() => setMenuOpen(false)}>Overview</a>
          <a href="#testimonials" onClick={() => setMenuOpen(false)}>Stories</a>
          <a href="#open-source" onClick={() => setMenuOpen(false)}>Open source</a>
        </nav>
        <div className="landing-nav-actions">
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          <Link className="landing-login" to="/login">Log in</Link>
          <Link className="landing-register" to="/register">Start free <span>→</span></Link>
        </div>
      </header>

      <main>
        <section className="landing-hero" id="product">
          <div className="hero-glow hero-glow-one" /><div className="hero-glow hero-glow-two" />
          <div className="hero-copy">
            <div className="hero-kicker"><span />Restaurant growth, beautifully automated</div>
            <h1>Turn every guest into your <em>regular.</em></h1>
            <p>Retenzo brings orders, customers, POS, campaigns, and guest conversations into one calm workspace.</p>
            <div className="hero-actions">
              <Link className="hero-primary" to="/register">Start your restaurant <span>→</span></Link>
              <Link className="hero-secondary" to="/login">Log in to Retenzo</Link>
            </div>
            <div className="hero-proof"><span className="proof-stack"><i>J</i><i>M</i><i>A</i></span><span><b>Built for modern hospitality</b><small>No card required to get started</small></span></div>
          </div>

          <div className="hero-product">
            <div className="floating-pill pill-one"><Icon name="spark" size={16} /> <span><b>Repeat visit</b><small>14 guests today</small></span></div>
            <div className="floating-pill pill-two"><Icon name="chart" size={16} /> <span><b>+18.4%</b><small>Revenue growth</small></span></div>
            <div className="product-window">
              <div className="window-bar"><div><i /><i /><i /></div><span>Retenzo / Overview</span><b>•••</b></div>
              <div className="window-body">
                <aside><span className="mini-logo">R</span>{['⌂','♙','▣','↗','▤'].map((n) => <i key={n}>{n}</i>)}</aside>
                <div className="window-main">
                  <div className="window-heading"><div><small>GOOD MORNING</small><h3>Harbor House</h3></div><button>30 days⌄</button></div>
                  <div className="demo-stats">
                    <div><small>Revenue</small><strong>$24,840</strong><span>↗ 18.4%</span></div>
                    <div><small>Orders</small><strong>1,284</strong><span>↗ 12.1%</span></div>
                    <div><small>Repeat rate</small><strong>68%</strong><span>↗ 8.6%</span></div>
                  </div>
                  <div className="demo-chart">
                    <div className="chart-heading"><span>Revenue</span><small><i /> This period</small></div>
                    <svg viewBox="0 0 520 150" role="img" aria-label="Revenue chart">
                      <defs><linearGradient id="coffeeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c79a68" stopOpacity=".35"/><stop offset="1" stopColor="#c79a68" stopOpacity="0"/></linearGradient></defs>
                      {[30,65,100,135].map((y) => <line key={y} x1="0" y1={y} x2="520" y2={y} stroke="#e5ded4" strokeWidth="1"/>)}
                      <path d="M0 122 C55 118,70 92,120 104 S190 54,240 78 S310 105,350 57 S430 35,520 48 L520 150 L0 150 Z" fill="url(#coffeeFill)"/>
                      <path d="M0 122 C55 118,70 92,120 104 S190 54,240 78 S310 105,350 57 S430 35,520 48" fill="none" stroke="#a66f3d" strokeWidth="4" strokeLinecap="round"/>
                      <circle cx="350" cy="57" r="6" fill="#fff" stroke="#a66f3d" strokeWidth="4"/><circle cx="520" cy="48" r="5" fill="#a66f3d"/>
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="trust-strip"><span>One workspace. Every guest moment.</span><div><b>POS</b><b>CRM</b><b>AUTOMATIONS</b><b>ORDERS</b><b>INSIGHTS</b></div></section>

        <section className="landing-features" id="features">
          <div className="section-copy"><p>Everything in one place</p><h2>Less admin.<br/><em>More hospitality.</em></h2></div>
          <div className="feature-grid">
            {[['customers','Know every guest','A living customer profile, visit history, preferences and lifetime value.'],['automations','Follow up automatically','Turn visits into repeat bookings with perfectly timed campaigns.'],['pos','Move orders faster','A focused POS for menus, carts, payments and kitchen-ready orders.'],['chart','See what grows','Clear revenue, order and customer insights without spreadsheet work.']].map(([icon,title,text]) => <article key={title}><div className="feature-icon"><Icon name={icon}/></div><h3>{title}</h3><p>{text}</p><span>Learn more <b>→</b></span></article>)}
          </div>
        </section>

        <section className="growth-section" id="growth">
          <div className="growth-visual"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="growth-card"><span>Guest lifetime value</span><strong>$1,240</strong><div><i/><i/><i/><i/><i/></div><small>+24% this quarter</small></div></div>
          <div className="growth-copy"><p>Designed to compound</p><h2>Build loyalty one <em>moment</em> at a time.</h2><p>Retenzo remembers the details, sends the right message, and gives your team the context to make every visit feel personal.</p><ul><li><Icon name="check"/> Smart segmentation</li><li><Icon name="check"/> Automated email follow-ups</li><li><Icon name="check"/> Unified order history</li></ul><Link to="/register">Explore Retenzo <span>→</span></Link></div>
        </section>

        <section className="product-overview" id="overview">
          <div className="overview-heading">
            <div><p>Built around the full guest journey</p><h2>One platform.<br/><em>Every working moment.</em></h2></div>
            <p>Retenzo connects the guest-facing, operational, and growth side of your restaurant—without disconnected spreadsheets or complicated setup.</p>
          </div>
          <div className="overview-grid">
            <article className="overview-card overview-card-featured">
              <div className="overview-preview">
                <div className="preview-top"><span>Guest profile</span><b>VIP</b></div>
                <strong>Alex Morgan</strong><small>alex@harborhouse.com · 24 visits</small>
                <div className="guest-timeline"><i/><span><b>Lunch</b><small>Today, 12:42 PM · $68.40</small></span></div>
                <div className="guest-timeline"><i/><span><b>Birthday note</b><small>Prefers window tables</small></span></div>
              </div>
              <div><p>Customer relationships</p><h3>Remember every guest</h3><span>Profiles, visit history, loyalty, preferences, consent, and lifetime value stay in one clear timeline.</span></div>
            </article>
            <article className="overview-card">
              <div className="overview-number">01</div><p>Front counter</p><h3>Fast, focused POS</h3><span>Scan barcodes, build carts, apply discounts, redeem loyalty, accept payments, and print receipts in seconds.</span><ul><li>Menu & category control</li><li>Barcode and SKU search</li><li>Live order queue</li></ul>
            </article>
            <article className="overview-card">
              <div className="overview-number">02</div><p>Automation</p><h3>Follow-ups that feel personal</h3><span>Trigger useful campaigns after visits, periods of inactivity, spend milestones, birthdays, and repeat behavior.</span><ul><li>Ready-made automation presets</li><li>Consent-aware messaging</li><li>Email delivery activity</li></ul>
            </article>
            <article className="overview-card">
              <div className="overview-number">03</div><p>Growth intelligence</p><h3>Know what is working</h3><span>Monitor revenue, daily trends, top-selling products, customer repeat rates, and the health of every guest segment.</span><ul><li>30-day revenue insights</li><li>Repeat-customer reporting</li><li>Restaurant-level comparisons</li></ul>
            </article>
          </div>
        </section>

        <section className="testimonial-section" id="testimonials">
          <div className="testimonial-heading"><p>What thoughtful operators say</p><h2>Built for teams that<br/><em>care about every table.</em></h2></div>
          <div className="testimonial-grid">
            { [
              ['Retenzo replaced the guesswork. We know who to welcome back and why.', 'Maya Collins', 'Owner, Harbor House', 'MC'],
              ['The POS is fast enough for service, and the customer profiles changed our follow-ups.', 'Daniel Reed', 'Director, North Pier', 'DR'],
              ['Our team finally has one calm place for orders, guests, and campaigns.', 'Sofia Laurent', 'Operations Lead, Saffron', 'SL']
            ].map(([quote, name, role, initials]) => (
              <article key={name}>
                <div className="quote-mark">&ldquo;</div>
                <blockquote>&ldquo;{quote}&rdquo;</blockquote>
                <div className="testimonial-person"><span>{initials}</span><div><b>{name}</b><small>{role}</small></div></div>
              </article>
            ))}
          </div>
        </section>

        <section className="open-source-section" id="open-source">
          <div className="open-source-copy">
            <div className="open-source-badge"><span>‹/›</span> Open source</div>
            <p>Open, transparent, extensible</p><h2>Own the platform.<br/><em>Shape it your way.</em></h2>
            <span>Retenzo is designed around an open source architecture and public integration patterns. Extend workflows, connect your POS, or customize the experience for your restaurant.</span>
            <div className="open-source-actions"><Link to="/register">Build with Retenzo <b>→</b></Link><a href="#overview">Explore the platform</a></div>
          </div>
          <div className="code-window"><div className="code-window-bar"><i/><i/><i/><span>retenzo / automate.js</span></div><pre><code>{`const guest = await Retenzo.guests.find({
  visits: { gte: 3 },
  inactiveDays: { gte: 30 }
});

await Retenzo.automations.send({
  audience: guest,
  channel: 'email',
  template: 'welcome_back',
  personalize: true
});`}</code></pre><div className="code-status"><span><i/> API connected</span><b>200 OK</b></div></div>
        </section>

        <section className="landing-cta">
          <p>Start building better guest relationships</p>
          <h2>Make every visit <em>matter.</em></h2>
          <div><Link className="cta-primary" to="/register">Start free <span>→</span></Link><Link className="cta-secondary" to="/login">Log in</Link></div>
        </section>
      </main>

      <footer><Link className="landing-brand" to="/"><span className="landing-brand-mark">R</span><span>Retenzo</span></Link><p>Restaurant growth, thoughtfully.</p><div><Link to="/login">Log in</Link><Link to="/register">Create account</Link></div></footer>

      <button className="chat-launcher" onClick={() => setChatOpen(!chatOpen)} aria-label="Open support chat"><Icon name="chat" size={24}/><span className="chat-status" /></button>
      {chatOpen && <div className="chat-panel">
        <header><div><span>R</span><div><strong>Retenzo Support</strong><small><i/> Typically replies instantly</small></div></div><button onClick={() => setChatOpen(false)} aria-label="Close chat">×</button></header>
        <div className="chat-messages">{messages.map((message, index) => <div key={index} className={message.from}>{message.text}</div>)}<div ref={chatEnd}/></div>
        <form onSubmit={sendMessage}><input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Write a message…" aria-label="Chat message"/><button aria-label="Send message">→</button></form>
      </div>}
    </div>
  );
}
