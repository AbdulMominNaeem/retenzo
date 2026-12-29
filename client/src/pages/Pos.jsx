import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { Icon, PageHead, Sheet, Toast } from '../ui.jsx';

const NEXT = { open: 'preparing', preparing: 'ready', ready: 'completed' };
const emptyItem = { name: '', price: '', category: '', barcode: '', sku: '', trackStock: false, stock: '', available: true };

export default function Pos() {
  const [menu, setMenu] = useState([]);
  const [orders, setOrders] = useState([]);
  const [cart, setCart] = useState({});
  const [cust, setCust] = useState({ name: '', email: '', phone: '', consentEmail: false });
  const [found, setFound] = useState([]);
  const [pay, setPay] = useState('cash');
  const [discount, setDiscount] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [item, setItem] = useState(emptyItem);
  const [msg, setMsg] = useState({});
  const [redeemPoints, setRedeemPoints] = useState('');
  const [sheet, setSheet] = useState(null); // 'cart' | 'item'
  const searchRef = useRef(null);
  const say = (text) => setMsg({ text });
  const fail = (e) => setMsg({ text: e.message, error: true });

  const loadOrders = useCallback(() => api('/pos/orders').then(setOrders).catch(fail), []);
  const loadMenu = useCallback(() => api('/menu').then(setMenu).catch(fail), []);
  useEffect(() => { loadMenu(); loadOrders(); }, [loadMenu, loadOrders]);

  const categories = useMemo(() => ['All', ...new Set(menu.map((m) => m.category || 'General'))], [menu]);
  const filteredMenu = useMemo(() => menu.filter((m) => {
    const matchesCategory = category === 'All' || (m.category || 'General') === category;
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || [m.name, m.category, m.sku, m.barcode, m.description].some((v) => String(v || '').toLowerCase().includes(q));
    return matchesCategory && matchesSearch;
  }), [menu, category, search]);

  const lines = menu.filter((m) => cart[m._id]);
  const count = lines.reduce((s, m) => s + cart[m._id], 0);
  const subtotal = lines.reduce((s, m) => s + m.price * cart[m._id], 0);
  const discountAmount = Math.max(0, Math.min(subtotal, Number(discount) || 0));
  const total = subtotal - discountAmount;
  const add = (id, d = 1) => setCart((c) => { const n = (c[id] || 0) + d; const x = { ...c }; n > 0 ? (x[id] = n) : delete x[id]; return x; });

  useEffect(() => {
    const timer = setTimeout(lookupCustomer, 400);
    return () => clearTimeout(timer);
  }, [cust.phone, cust.email]);

  async function lookupCustomer() {
    const q = cust.email || cust.phone;
    if (q.length < 4) { setFound([]); return; }
    try { setFound(await api(`/pos/customers/lookup?q=${encodeURIComponent(q)}`)); } catch (e) { fail(e); }
  }

  // Enter in the search box: hardware barcode scanners type the code and press Enter.
  async function scan(e) {
    e.preventDefault();
    const value = search.trim();
    if (!value) return;
    try {
      const m = await api(`/pos/barcode/${encodeURIComponent(value)}`);
      add(m._id); setSearch(''); say(`${m.name} added`);
    } catch {
      if (filteredMenu.length === 1) { add(filteredMenu[0]._id); setSearch(''); }
    }
    searchRef.current?.focus();
  }

  async function checkout() {
    setMsg({});
    if (!lines.length) return;
    try {
      const hasCust = cust.email || cust.phone;
      const o = await api('/pos/orders', { method: 'POST', body: {
        items: lines.map((m) => ({ menuItemId: m._id, qty: cart[m._id] })),
        paymentMethod: pay,
        discount: discountAmount,
        redeemPoints: Number(redeemPoints) || 0,
        customer: hasCust ? { name: cust.name, email: cust.email, phone: cust.phone, consent: { email: cust.consentEmail } } : undefined,
      } });
      setSheet(null); say(`Order ${o.code} placed: ${o.total.toFixed(2)} paid by ${pay}`);
      setCart({}); setCust({ name: '', email: '', phone: '', consentEmail: false }); setFound([]); setDiscount(''); setRedeemPoints(''); loadOrders(); loadMenu();
    } catch (e) { fail(e); }
  }

  async function setStatus(id, status) {
    if (status === 'cancelled' && !confirm('Cancel this order?')) return;
    try { await api(`/pos/orders/${id}/status`, { method: 'PATCH', body: { status } }); loadOrders(); } catch (e) { fail(e); }
  }

  async function addItem(e) {
    e.preventDefault();
    try {
      await api('/menu', { method: 'POST', body: {
        ...item,
        price: Number(item.price),
        stock: item.stock === '' ? 0 : Number(item.stock),
        barcode: item.barcode || undefined,
        sku: item.sku || undefined,
      } });
      setItem(emptyItem); setSheet(null); say('Menu item created'); loadMenu();
    } catch (e) { fail(e); }
  }

  function receipt(o) {
    const w = window.open('', '_blank', 'width=320,height=480');
    w.document.write(`<pre style="font:13px monospace">ORDER ${o.code}\n${new Date(o.placedAt).toLocaleString()}\n--------------------\n${o.items.map((i) => `${i.qty} x ${i.name}  ${(i.qty * i.price).toFixed(2)}`).join('\n')}\n--------------------\nTOTAL ${o.total.toFixed(2)}\nPaid: ${o.paymentMethod}</pre>`);
    w.print();
  }

  const checkoutBody = (
    <>
      <div>
        {lines.map((m) => (
          <div className="cart-line" key={m._id}>
            <div><strong>{m.name}</strong><span className="mute">{(m.price * cart[m._id]).toFixed(2)}</span></div>
            <div className="stepper">
              <button className="ghost" onClick={() => add(m._id, -1)} aria-label={`One less ${m.name}`}><Icon name="minus" size={18} /></button>
              <b>{cart[m._id]}</b>
              <button className="ghost" onClick={() => add(m._id)} aria-label={`One more ${m.name}`}><Icon name="plus" size={18} /></button>
            </div>
          </div>
        ))}
        {!lines.length && <div className="empty-state">Tap an item to start an order.</div>}
      </div>
      <label>Customer phone<input type="tel" value={cust.phone} onChange={(e) => setCust({ ...cust, phone: e.target.value })} placeholder="Optional, adds their stamp" /></label>
      {!!found.length && <div className="row">{found.map((c) => <span key={c._id} className="tag good">{c.name || c.email} · {c.stats?.visits || 0} visits · {c.loyalty?.points || 0} points</span>)}</div>}
      {!!(cust.phone || cust.email) && !found.length && <label>Name for a new customer<input value={cust.name} onChange={(e) => setCust({ ...cust, name: e.target.value })} /></label>}
      <details>
        <summary><strong>Email, discount and points</strong></summary>
        <div className="form" style={{ paddingTop: 12 }}>
          <label>Customer email<input type="email" value={cust.email} onChange={(e) => setCust({ ...cust, email: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={cust.consentEmail} onChange={(e) => setCust({ ...cust, consentEmail: e.target.checked })} />Agrees to receive emails</label>
          <label>Discount<input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label>
          <label>Redeem loyalty points<input type="number" inputMode="numeric" min="0" step="1" placeholder="0" value={redeemPoints} onChange={(e) => setRedeemPoints(e.target.value)} /></label>
        </div>
      </details>
      <div className="segmented">{['cash', 'card', 'other'].map((method) => <button type="button" key={method} className={pay === method ? 'active' : ''} onClick={() => setPay(method)}>{method}</button>)}</div>
      <div className="total"><span>Total</span><span>{total.toFixed(2)}</span></div>
      <button className="big wide" disabled={!lines.length} onClick={checkout}>Charge {total.toFixed(2)}</button>
    </>
  );

  return (
    <>
      <PageHead title="Sell">
        <button className="ghost" onClick={() => setSheet('item')}><Icon name="plus" size={18} />Menu item</button>
      </PageHead>

      <div className="pos" style={{ paddingBottom: lines.length ? 60 : 0 }}>
        <div>
          <form className="search" onSubmit={scan}>
            <Icon name="search" size={20} />
            <input ref={searchRef} type="search" enterKeyHint="go" placeholder="Search menu or scan barcode" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
          </form>
          <div className="chips" style={{ marginTop: 10 }}>
            {categories.map((c) => <button type="button" key={c} className={category === c ? 'active' : ''} onClick={() => setCategory(c)}>{c}</button>)}
          </div>

          <div className="menu-grid">
            {filteredMenu.map((m) => {
              const qty = cart[m._id] || 0;
              return (
                <button className={qty ? 'menu-product selected' : 'menu-product'} key={m._id} onClick={() => add(m._id)}>
                  <small>{m.category || 'General'}{m.trackStock ? ` · ${m.stock} left` : ''}</small>
                  <strong>{m.name}</strong>
                  <span className="product-price">{m.price.toFixed(2)}</span>
                  {qty > 0 && <span className="product-count">{qty}</span>}
                </button>
              );
            })}
          </div>
          {!filteredMenu.length && <div className="empty-state">{menu.length ? 'No items match.' : 'Add your first menu item to start selling.'}</div>}

          <section className="card">
            <h3>Recent orders</h3>
            <ul className="list">
              {orders.map((o) => (
                <li key={o._id}>
                  <div className="item">
                    <span className="item-main"><strong>{o.code}</strong><small>{(o.items || []).map((i) => `${i.qty}× ${i.name}`).join(', ')}</small></span>
                    <span className="item-end"><strong>{o.total.toFixed(2)}</strong><span className={o.status === 'cancelled' ? 'tag bad' : o.status === 'completed' ? 'tag good' : 'tag warm'}>{o.status}</span></span>
                  </div>
                  <div className="item-actions">
                    {NEXT[o.status] && <button onClick={() => setStatus(o._id, NEXT[o.status])}>Mark {NEXT[o.status]}</button>}
                    {NEXT[o.status] && <button className="ghost danger-button" onClick={() => setStatus(o._id, 'cancelled')}>Cancel</button>}
                    <button className="ghost" onClick={() => receipt(o)}>Receipt</button>
                  </div>
                </li>
              ))}
            </ul>
            {!orders.length && <div className="empty-state">No orders yet.</div>}
          </section>
        </div>

        <aside className="card checkout-panel"><h3>Current order</h3>{checkoutBody}</aside>
      </div>

      {!!lines.length && !sheet && <button className="cart-bar big" onClick={() => setSheet('cart')}><span>{count} {count === 1 ? 'item' : 'items'}</span><span>Checkout · {total.toFixed(2)}</span></button>}

      <Sheet open={sheet === 'cart'} onClose={() => setSheet(null)} title="Current order">
        {msg.error && <p className="notice err">{msg.text}</p>}
        {checkoutBody}
      </Sheet>

      <Sheet open={sheet === 'item'} onClose={() => setSheet(null)} title="Add a menu item">
        {msg.error && <p className="notice err">{msg.text}</p>}
        <form className="form" onSubmit={addItem}>
          <label>Item name<input placeholder="e.g. Cappuccino" value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} required /></label>
          <div className="row split">
            <label>Price<input inputMode="decimal" placeholder="0.00" type="number" step="0.01" min="0" value={item.price} onChange={(e) => setItem({ ...item, price: e.target.value })} required /></label>
            <label>Category<input placeholder="Drinks" value={item.category} onChange={(e) => setItem({ ...item, category: e.target.value })} /></label>
          </div>
          <label className="check"><input type="checkbox" checked={item.available} onChange={(e) => setItem({ ...item, available: e.target.checked })} />Available for sale</label>
          <label className="check"><input type="checkbox" checked={item.trackStock} onChange={(e) => setItem({ ...item, trackStock: e.target.checked })} />Track stock</label>
          {item.trackStock && <label>Starting stock<input type="number" inputMode="numeric" min="0" placeholder="0" value={item.stock} onChange={(e) => setItem({ ...item, stock: e.target.value })} /></label>}
          <div className="row split">
            <label>Barcode<input value={item.barcode} onChange={(e) => setItem({ ...item, barcode: e.target.value })} /></label>
            <label>SKU<input value={item.sku} onChange={(e) => setItem({ ...item, sku: e.target.value })} /></label>
          </div>
          <button className="big">Add item</button>
        </form>
      </Sheet>

      {!sheet && <Toast message={msg.text} error={msg.error} onClose={() => setMsg({})} />}
    </>
  );
}
