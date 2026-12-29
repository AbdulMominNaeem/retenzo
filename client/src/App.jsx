import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { api, hasToken, setToken } from './api';
import Shell from './components/Shell.jsx';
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
import Billing from './pages/Billing.jsx';
import Scanner from './pages/Scanner.jsx';
import Profile from './pages/Profile.jsx';
import Loyalty from './pages/Loyalty.jsx';
import Logs from './pages/Logs.jsx';
import { Card, Join } from './pages/CardPages.jsx';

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

  // Customer card pages work without any staff login.
  if (/^\/(join|card)\//.test(window.location.pathname)) {
    return <Routes><Route path="/join/:slug" element={<Join />} /><Route path="/card/:slug/:token" element={<Card />} /></Routes>;
  }

  if (['/', '/login', '/register'].includes(window.location.pathname)) return publicRoutes;

  if (loading) return <main className="loading-state"><div className="loader" /><span>Loading workspace…</span></main>;
  if (!me) return <Navigate to="/login" replace />;

  const { user, restaurant } = me;
  const admin = user.role === 'superadmin';
  const owner = user.role === 'owner';
  // Pages for services outside the plan lead back home.
  const only = (service, element, allowed = true) => (allowed && restaurant?.services?.[service] !== false ? element : <Navigate to="/dashboard" replace />);
  const profile = <Route path="/dashboard/profile" element={<Profile restaurant={restaurant} theme={theme} onToggleTheme={toggleTheme} onLogout={logout} onChanged={load} />} />;

  return (
    <Shell user={user} restaurant={restaurant} theme={theme} onToggleTheme={toggleTheme} onLogout={logout}>
        <Routes>
          {admin ? (
            <>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/dashboard/admin" element={<Admin />} />
              {profile}
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </>
          ) : (
            <>
              <Route path="/dashboard" element={<Dashboard restaurant={restaurant} />} />
              <Route path="/dashboard/customers" element={<Customers />} />
              <Route path="/dashboard/pos" element={restaurant.mode === 'builtin_pos' ? <Pos owner={owner} /> : <Navigate to="/dashboard" replace />} />
              <Route path="/dashboard/automations" element={only('automations', <Automations restaurant={restaurant} owner={owner} />)} />
              <Route path="/dashboard/logs" element={only('automations', <Logs owner={owner} />)} />
              <Route path="/dashboard/integrations" element={only('integrations', <Integrations restaurant={restaurant} />, owner)} />
              <Route path="/dashboard/deals" element={only('deals', <Deals owner={owner} />, owner)} />
              <Route path="/dashboard/orders" element={<Orders restaurant={restaurant} />} />
              <Route path="/dashboard/billing" element={owner ? <Billing onChanged={load} /> : <Navigate to="/dashboard" replace />} />
              <Route path="/dashboard/scan" element={only('loyalty', <Scanner />)} />
              {profile}
              <Route path="/dashboard/loyalty" element={only('loyalty', <Loyalty onChanged={load} />, owner)} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </>
          )}
        </Routes>
    </Shell>
  );
}
