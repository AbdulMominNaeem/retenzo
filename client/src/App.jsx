import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { api, hasToken, setToken } from './api';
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

  const load = () => api('/auth/me').then(setMe).catch(() => { setToken(''); setMe(null); }).finally(() => setLoading(false));
  useEffect(() => { if (hasToken()) load(); }, []);
  const logout = () => { setToken(''); setMe(null); };

  if (loading) return <main className="loading-state"><div className="loader" /><span>Loading workspace…</span></main>;
  if (!me) return <Login onAuth={() => { setLoading(true); load(); }} />;

  const { user, restaurant } = me;
  const admin = user.role === 'superadmin';
  const owner = user.role === 'owner';
  const link = (to, label, icon) => <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'active' : '')}><span className="nav-icon" aria-hidden="true">{icon}</span><span>{label}</span></NavLink>;

  return (
    <div className="app-shell">
      <nav>
        <div className="brand"><span className="brand-mark">R</span><span>Retenzo</span></div>
        <div className="nav-links">
          {admin ? [link('/', 'Dashboard', '⌂'), link('/admin', 'Restaurants', '▦')] : [
            link('/', 'Dashboard', '⌂'), link('/customers', 'Customers', '♙'),
            restaurant.mode === 'builtin_pos' && link('/pos', 'POS', '▣'),
            link('/automations', 'Automations', '↗'),
            owner && link('/deals', 'Deals', '◆'),
            link('/orders', 'Orders', '▤'),
          ]}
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
              <Route path="/" element={<Dashboard />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="*" element={<Navigate to="/" />} />
            </>
          ) : (
            <>
              <Route path="/" element={<Dashboard />} />
              <Route path="/customers" element={<Customers />} />
              <Route path="/pos" element={restaurant.mode === 'builtin_pos' ? <Pos /> : <Navigate to="/" />} />
              <Route path="/automations" element={<Automations restaurant={restaurant} owner={owner} />} />
              <Route path="/integrations" element={owner ? <Integrations restaurant={restaurant} /> : <Navigate to="/" />} />
              <Route path="/deals" element={owner ? <Deals owner={owner} /> : <Navigate to="/" />} />
              <Route path="/orders" element={<Orders />} />
              <Route path="*" element={<Navigate to="/" />} />
            </>
          )}
        </Routes>
      </main>
    </div>
  );
}
