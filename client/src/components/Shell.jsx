// Navigation: bottom tabs on phones (Scan in the middle), sidebar on wide screens.
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { BrandMark, Icon, Sheet } from '../ui.jsx';

export default function Shell({ user, restaurant, theme, onToggleTheme, onLogout, children }) {
  const [more, setMore] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { setMore(false); window.scrollTo(0, 0); }, [pathname]);

  const admin = user.role === 'superadmin';
  const owner = user.role === 'owner';
  const pos = restaurant?.mode === 'builtin_pos';
  const name = restaurant?.name || 'Administrator';
  const has = (service) => restaurant?.services?.[service] !== false;

  const page = (to, label, icon) => ({ to, label, icon });
  const home = page('/dashboard', 'Home', 'home');
  const orders = page('/dashboard/orders', 'Orders', 'receipt');
  const tabs = admin
    ? [home, page('/dashboard/admin', 'Businesses', 'store')]
    : [home, page('/dashboard/customers', 'Customers', 'users'), has('loyalty') && page('/dashboard/scan', 'Scan', 'scan'), pos ? page('/dashboard/pos', 'Sell', 'register') : orders].filter(Boolean);
  const extra = admin ? [] : [
    pos && orders,
    owner && has('loyalty') && page('/dashboard/loyalty', 'Loyalty card', 'heart'),
    has('automations') && page('/dashboard/automations', 'Automations', 'bolt'),
    has('automations') && page('/dashboard/logs', 'Logs', 'mail'),
    owner && has('deals') && page('/dashboard/deals', 'Deals', 'gift'),
    owner && has('integrations') && page('/dashboard/integrations', 'Integrations', 'link'),
  ].filter(Boolean);

  const link = (t) => <NavLink key={t.to} to={t.to} end={t.to === '/dashboard'}><Icon name={t.icon} /><span>{t.label}</span></NavLink>;
  const account = (
    <div className="menu-list">
      <button type="button" onClick={onToggleTheme}><Icon name={theme === 'dark' ? 'sun' : 'moon'} />{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
      <button type="button" onClick={onLogout}><Icon name="logout" />Log out</button>
      <p className="mute powered">Powered by <strong>Retenzo</strong></p>
    </div>
  );
  const who = (
    <Link className="account" to="/dashboard/profile">
      <div className="avatar">{name.slice(0, 1)}</div>
      <div><strong>{name}</strong><small>Profile and settings</small></div>
    </Link>
  );

  return (
    <div className="app-shell">
      <header className="topbar"><BrandMark restaurant={restaurant} /><strong>{restaurant?.name || 'Retenzo'}</strong><Link className="avatar" to="/dashboard/profile" aria-label="Your profile">{(user.name || user.email).slice(0, 1)}</Link></header>
      <aside className="sidebar">
        <div className="brand"><BrandMark restaurant={restaurant} /><span>{restaurant?.name || 'Retenzo'}</span></div>
        <nav className="menu-list" aria-label="Main">{[...tabs, ...extra].map(link)}</nav>
        <div className="menu-list">{who}{account}</div>
      </aside>
      <main>{children}</main>
      <nav className="tabbar" aria-label="Main">
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/dashboard'} className={t.icon === 'scan' ? 'scan-tab' : undefined}>
            <span><Icon name={t.icon} size={t.icon === 'scan' ? 26 : 22} /></span><span>{t.label}</span>
          </NavLink>
        ))}
        <button type="button" onClick={() => setMore(true)}><span><Icon name="more" /></span><span>More</span></button>
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title="Menu">
        {who}
        {!!extra.length && <nav className="menu-list" aria-label="More pages">{extra.map(link)}</nav>}
        {account}
      </Sheet>
    </div>
  );
}
