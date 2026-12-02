import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { api, hasToken, setToken } from './api';
import ThemeToggle from './components/ThemeToggle.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Customers from './pages/Customers.jsx';
import Pos from './pages/Pos.jsx';
import Automations from './pages/Automations.jsx';
import Integrations from './pages/Integrations.jsx';
import Admin from './pages/Admin.jsx';
import Deals from './pages/Deals.jsx';
import Orders from './pages/Orders.jsx';

export default function App() {
  const [me, setMe] = useState(null);
  const [loading, setLoading] = useState(hasToken());
  const [theme, setTheme] = useState(() => localStorage.getItem('retenzo_theme') || 'dark');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('retenzo_theme', theme);
  }, [theme]);

  const load = () => api('/auth/me').then(setMe).catch(() => { setToken(''); setMe(null); }).finally(() => setLoading(false));
  useEffect(() => { if (hasToken()) load(); }, []);
  const toggleTheme = () => setTheme((current) => current === 'dark' ? 'light' : 'dark');
  const logout = () => { setToken(''); setMe(null); window.location.href = '/'; };

  const publicRoutes = (
    <Routes>
      <Route path="/login" element={<Login theme={theme} onToggleTheme={toggleTheme} initialRegister={false} onAuth={() => { setLoading(true); load().then(() => { window.location.href = '/dashboard'; }); }} />} />
      <Route path="/register" element={<Login theme={theme} onToggleTheme={toggleTheme} initialRegister={true} onAuth={() => { setLoading(true); load().then(() => { window.location.href = '/dashboard'; }); }} />} />
      <Route path="/" element={<Landing theme={theme} onToggleTheme={toggleTheme} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );

  if (['/', '/login', '/register'].includes(window.location.pathname)) return publicRoutes;

  if (loading) return <main className="loading-state"><div className="loader" /><span>Loading workspace…</span></main>;
  if (!me) return <Navigate to="/login" replace />;

  const { user, restaurant } = me;
  const admin = user.role === 'superadmin';
  const owner = user.role === 'owner';
  const link = (to, label, icon) => <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'active' : '')}><span className="nav-icon" aria-hidden="true">{icon}</span><span>{label}</span></NavLink>;

  return (
    <div className="app-shell">
      <nav>
        <div className="brand"><span className="brand-mark">R</span><span>Retenzo</span></div>
        <div className="nav-links">
          {admin ? [link('/dashboard', 'Dashboard', '⌂'), link('/dashboard/admin', 'Restaurants', '▦')] : [
            link('/dashboard', 'Dashboard', '⌂'), link('/dashboard/customers', 'Customers', '♙'),
            restaurant.mode === 'builtin_pos' && link('/dashboard/pos', 'POS', '▣'),
            link('/dashboard/automations', 'Automations', '↗'),
            owner && link('/dashboard/deals', 'Deals', '◆'),
            link('/dashboard/orders', 'Orders', '▤'),
          ]}
        </div>
        <div className="nav-theme-row">
          <span>{theme === 'dark' ? 'Dark theme' : 'Light theme'}</span>
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
        </div>
        <div className="nav-account">
          <div className="account-avatar">{(restaurant?.name || user.email).slice(0, 1).toUpperCase()}</div>
          <div className="account-copy"><strong>{restaurant?.name || 'Administrator'}</strong><span>{user.email}</span></div>
          <button className="logout-button" onClick={logout} title="Log out" aria-label="Log out">↪</button>
        </div>
      </nav>
      <main>
        <Routes>
          {admin ? (
            <>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/dashboard/admin" element={<Admin />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </>
          ) : (
            <>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/dashboard/customers" element={<Customers />} />
              <Route path="/dashboard/pos" element={restaurant.mode === 'builtin_pos' ? <Pos /> : <Navigate to="/dashboard" replace />} />
              <Route path="/dashboard/automations" element={<Automations restaurant={restaurant} owner={owner} />} />
              <Route path="/dashboard/integrations" element={owner ? <Integrations restaurant={restaurant} /> : <Navigate to="/dashboard" replace />} />
              <Route path="/dashboard/deals" element={owner ? <Deals owner={owner} /> : <Navigate to="/dashboard" replace />} />
              <Route path="/dashboard/orders" element={<Orders />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </>
          )}
        </Routes>
      </main>
    </div>
  );
}
