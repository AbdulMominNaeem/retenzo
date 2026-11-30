import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';

const NEXT = { open: 'preparing', preparing: 'ready', ready: 'completed' };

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
  const [barcode, setBarcode] = useState('');
  const [showMenu, setShowMenu] = useState(false);
  const [item, setItem] = useState({ name: '', price: '', category: '', barcode: '', sku: '', trackStock: false, stock: '', available: true });
  const [msg, setMsg] = useState('');
  const [redeemPoints, setRedeemPoints] = useState(0);
  const scannerRef = useRef(null);

  const loadOrders = useCallback(() => api('/pos/orders').then(setOrders).catch((e) => setMsg(e.message)), []);
  const loadMenu = useCallback(() => api('/menu').then(setMenu).catch((e) => setMsg(e.message)), []);
  useEffect(() => { loadMenu(); loadOrders(); }, [loadMenu, loadOrders]);

  const categories = useMemo(() => ['All', ...new Set(menu.map((m) => m.category || 'General'))], [menu]);
  const filteredMenu = useMemo(() => menu.filter((m) => {
    const matchesCategory = category === 'All' || (m.category || 'General') === category;
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || [m.name, m.category, m.sku, m.barcode, m.description].some((v) => String(v || '').toLowerCase().includes(q));
    return matchesCategory && matchesSearch;
  }), [menu, category, search]);

  const lines = menu.filter((m) => cart[m._id]);
  const subtotal = lines.reduce((s, m) => s + m.price * cart[m._id], 0);
  const discountAmount = Math.max(0, Math.min(subtotal, Number(discount) || 0));
  const total = subtotal - discountAmount;
  const add = (id, d = 1) => setCart((c) => { const n = (c[id] || 0) + d; const x = { ...c }; n > 0 ? (x[id] = n) : delete x[id]; return x; });

  async function lookupCustomer() {
    const q = cust.email || cust.phone;
    if (!q) { setFound([]); return; }
    setFound(await api(`/pos/customers/lookup?q=${encodeURIComponent(q)}`));
  }

  async function scan(code) {
    const value = String(code || barcode).trim();
    if (!value) return;
    try {
      const m = await api(`/pos/barcode/${encodeURIComponent(value)}`);
      add(m._id);
      setBarcode('');
      setMsg(`${m.name} added`);
      scannerRef.current?.focus();
    } catch (e) { setMsg(e.message); setBarcode(''); }
  }

  async function checkout() {
    setMsg('');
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
      setMsg(`Order ${o.code} placed — ${o.total.toFixed(2)} paid by ${pay}`);
      setCart({}); setCust({ name: '', email: '', phone: '', consentEmail: false }); setFound([]); setDiscount(''); setRedeemPoints(0); loadOrders();
    } catch (e) { setMsg(e.message); }
  }

  async function setStatus(id, status) { try { await api(`/pos/orders/${id}/status`, { method: 'PATCH', body: { status } }); loadOrders(); } catch (e) { setMsg(e.message); } }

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
      setItem({ name: '', price: '', category: '', barcode: '', sku: '', trackStock: false, stock: '', available: true });
      setMsg('Menu item created'); loadMenu();
    } catch (e) { setMsg(e.message); }
  }

  function receipt(o) {
    const w = window.open('', '_blank', 'width=320,height=480');
    w.document.write(`<pre style="font:13px monospace">ORDER ${o.code}\n${new Date(o.placedAt).toLocaleString()}\n--------------------\n${o.items.map((i) => `${i.qty} x ${i.name}  ${(i.qty * i.price).toFixed(2)}`).join('\n')}\n--------------------\nTOTAL ${o.total.toFixed(2)}\nPaid: ${o.paymentMethod}</pre>`);
    w.print();
  }

  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">Front counter</p><h2>Point of Sale</h2></div>
        <button className="ghost" onClick={() => setShowMenu((v) => !v)}>{showMenu ? 'Close menu editor' : 'Manage menu'}</button>
      </div>
      {msg && <div className={msg.startsWith('Order') || msg.includes('added') || msg.includes('created') ? 'notice ok' : 'notice err'}>{msg}</div>}

      {showMenu && (
        <form className="card pos-menu-editor" onSubmit={addItem}>
          <div className="section-heading"><div><p className="eyebrow">Products</p><h3>Add menu item</h3></div></div>
          <div className="menu-editor-grid">
            <label>Item name<input placeholder="e.g. Cappuccino" value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} required /></label>
            <label>Price<input placeholder="0.00" type="number" step="0.01" min="0" value={item.price} onChange={(e) => setItem({ ...item, price: e.target.value })} required /></label>
            <label>Category<input placeholder="Drinks" value={item.category} onChange={(e) => setItem({ ...item, category: e.target.value })} /></label>
            <label>Barcode<input placeholder="Scan or type barcode" value={item.barcode} onChange={(e) => setItem({ ...item, barcode: e.target.value })} /></label>
            <label>SKU<input placeholder="SKU-001" value={item.sku} onChange={(e) => setItem({ ...item, sku: e.target.value })} /></label>
            <label>Starting stock<input type="number" min="0" placeholder="0" value={item.stock} onChange={(e) => setItem({ ...item, stock: e.target.value })} /></label>
          </div>
          <div className="row">
            <label><input type="checkbox" checked={item.trackStock} onChange={(e) => setItem({ ...item, trackStock: e.target.checked })} /> Track stock</label>
            <label><input type="checkbox" checked={item.available} onChange={(e) => setItem({ ...item, available: e.target.checked })} /> Available for sale</label>
            <button>Add item</button>
          </div>
        </form>
      )}

      <div className="pos">
        <div className="pos-catalog">
          <div className="card pos-toolbar">
            <div className="pos-search-row">
              <input ref={scannerRef} className="scanner-input" placeholder="Scan barcode or SKU…" value={barcode} onChange={(e) => setBarcode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); scan(); } }} autoComplete="off" />
              <input placeholder="Search menu" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="category-tabs">
              {categories.map((c) => <button type="button" key={c} className={category === c ? 'category-tab active' : 'category-tab'} onClick={() => setCategory(c)}>{c}</button>)}
            </div>
          </div>

          <div className="menu-grid">
            {filteredMenu.map((m) => {
              const qty = cart[m._id] || 0;
              return (
                <button className={qty ? 'menu-product selected' : 'menu-product'} key={m._id} onClick={() => add(m._id)}>
                  <span className="product-category">{m.category || 'General'}{m.trackStock ? ` · ${m.stock} left` : ''}</span>
                  <strong>{m.name}</strong>
                  <span className="product-price">{m.price.toFixed(2)}</span>
                  {qty > 0 && <span className="product-count">{qty}</span>}
                </button>
              );
            })}
            {!filteredMenu.length && <div className="empty-state card">No menu items match this search.</div>}
          </div>

          <div className="card recent-orders">
            <div className="section-heading"><div><p className="eyebrow">Live queue</p><h3>Recent orders</h3></div></div>
            <div className="table-wrap"><table><tbody>
              {orders.map((o) => (
                <tr key={o._id}>
                  <td><strong>{o.code}</strong></td><td>{o.total.toFixed(2)}</td><td><span className="status-tag">{o.status}</span></td>
                  <td>
                    {NEXT[o.status] && <button className="ghost" onClick={() => setStatus(o._id, NEXT[o.status])}>Move to {NEXT[o.status]}</button>}{' '}
                    {NEXT[o.status] && <button className="ghost" onClick={() => setStatus(o._id, 'cancelled')}>Cancel</button>}{' '}
                    <button className="ghost" onClick={() => receipt(o)}>Receipt</button>
                  </td>
                </tr>
              ))}
              {!orders.length && <tr><td className="mute">No recent orders</td></tr>}
            </tbody></table></div>
          </div>
        </div>

        <aside className="card checkout-panel">
          <div className="section-heading"><div><p className="eyebrow">Current sale</p><h3>Cart <span className="cart-count">{lines.reduce((s, m) => s + cart[m._id], 0)}</span></h3></div></div>
          <div className="cart-lines">
            {lines.map((m) => (
              <div className="cart-line" key={m._id}>
                <div><strong>{m.name}</strong><span>{(m.price * cart[m._id]).toFixed(2)}</span></div>
                <div className="quantity-control"><button className="ghost" onClick={() => add(m._id, -1)}>−</button><b>{cart[m._id]}</b><button className="ghost" onClick={() => add(m._id)}>+</button></div>
              </div>
            ))}
            {!lines.length && <div className="empty-cart">Scan or select items to start an order.</div>}
          </div>

          <div className="checkout-summary">
            <div><span>Subtotal</span><strong>{subtotal.toFixed(2)}</strong></div>
            <label>Discount<input type="number" min="0" step="0.01" placeholder="0.00" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label>
            <div className="checkout-total"><span>Total</span><strong>{total.toFixed(2)}</strong></div>
          </div>

          <div className="customer-fields">
            <input placeholder="Customer email" value={cust.email} onChange={(e) => setCust({ ...cust, email: e.target.value })} />
            <input placeholder="Customer phone" value={cust.phone} onChange={(e) => setCust({ ...cust, phone: e.target.value })} />
            <input placeholder="Name for new customer" value={cust.name} onChange={(e) => setCust({ ...cust, name: e.target.value })} />
            <div className="row"><button type="button" className="ghost" onClick={lookupCustomer}>Find customer</button>{found.map((c) => <span key={c._id} className="tag">{c.name || c.email} · {c.loyalty?.points || 0} points</span>)}</div>
            <label>Redeem loyalty points<input type="number" min="0" step="1" placeholder="0 points = 0 value" value={redeemPoints} onChange={(e) => setRedeemPoints(e.target.value)} /></label>
            <div className="row"><button type="button" className="ghost" onClick={lookupCustomer}>Find customer</button>{found.map((c) => <span key={c._id} className="tag">{c.name || c.email} · {c.stats?.visits || 0} visits</span>)}</div>
            <label><input type="checkbox" checked={cust.consentEmail} onChange={(e) => setCust({ ...cust, consentEmail: e.target.checked })} /> Customer agrees to receive emails</label>
          </div>

          <div className="payment-options">
            {['cash', 'card', 'other'].map((method) => <button type="button" key={method} className={pay === method ? 'payment active' : 'payment'} onClick={() => setPay(method)}>{method}</button>)}
          </div>
          <button className="checkout-button" disabled={!lines.length} onClick={checkout}>Charge {total.toFixed(2)}</button>
        </aside>
      </div>
    </>
  );
}
