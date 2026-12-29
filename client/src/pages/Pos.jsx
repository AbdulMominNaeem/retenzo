import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import BarcodeCamera from '../components/BarcodeCamera.jsx';
import { toPhoto } from '../logo.js';
import { money } from '../money.js';
import { Icon, PageHead, Sheet, Toast } from '../ui.jsx';

const NEXT = { open: 'preparing', preparing: 'ready', ready: 'completed' };
const emptyItem = { name: '', price: '', category: '', imageUrl: '', barcode: '', trackStock: false, stock: '', available: true };
const DISCOUNTS = [0, 5, 10, 15, 20, 25, 50];
// The drawings that come with the app, for the picture list.
const PICTURES = ['espresso', 'americano', 'cappuccino', 'latte', 'mocha', 'matcha-latte', 'iced-matcha', 'cold-coffee', 'iced-latte', 'cold-brew', 'karak-chai', 'green-tea', 'lemonade', 'mint-margarita', 'mango-shake', 'soft-drink', 'water', 'croissant', 'muffin', 'donut', 'brownie', 'cheesecake', 'ice-cream', 'cookie', 'beef-steak', 'chicken-steak', 'burger', 'pizza', 'pasta', 'biryani', 'karahi', 'fries', 'sandwich', 'club-sandwich', 'salad', 'soup'];
const label = (slug) => slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const html = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const Picture = ({ item }) => (item.imageUrl
  ? <img className="product-image" src={item.imageUrl} alt="" loading="lazy" />
  : <span className="product-image product-letter">{item.name.slice(0, 1)}</span>);

export default function Pos({ owner }) {
  const [menu, setMenu] = useState([]);
  const [categories, setCategories] = useState([]);
  const [orders, setOrders] = useState([]);
  const [cart, setCart] = useState({});
  const [cust, setCust] = useState({ name: '', email: '', phone: '', consentEmail: false });
  const [found, setFound] = useState([]);
  const [pay, setPay] = useState('cash');
  const [percent, setPercent] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [item, setItem] = useState(emptyItem);
  const [newCategory, setNewCategory] = useState('');
  const [msg, setMsg] = useState({});
  const [redeemPoints, setRedeemPoints] = useState('');
  const [sheet, setSheet] = useState(null); // 'cart' | 'item' | 'manage' | 'scan'
  const [scanningItem, setScanningItem] = useState(false);
  const searchRef = useRef(null);
  const say = (text) => setMsg({ text });
  const fail = (e) => setMsg({ text: e.message, error: true });

  const loadOrders = useCallback(() => api('/pos/orders').then(setOrders).catch(fail), []);
  // The menu comes first: a new till is filled with the starter menu by this request.
  const loadMenu = useCallback(() => api('/menu').then((m) => { setMenu([...m].sort((a, b) => a.sortOrder - b.sortOrder)); return api('/menu/categories').then(setCategories); }).catch(fail), []);
  useEffect(() => { loadMenu(); loadOrders(); }, [loadMenu, loadOrders]);

  const filteredMenu = useMemo(() => menu.filter((m) => {
    const matchesCategory = category === 'All' || (m.category || 'General') === category;
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || [m.name, m.category, m.sku, m.barcode, m.description].some((v) => String(v || '').toLowerCase().includes(q));
    return matchesCategory && matchesSearch;
  }), [menu, category, search]);

  const lines = menu.filter((m) => cart[m._id]);
  const count = lines.reduce((s, m) => s + cart[m._id], 0);
  const subtotal = lines.reduce((s, m) => s + m.price * cart[m._id], 0);
  const discountAmount = Math.round(subtotal * percent) / 100;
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

  async function addByCode(code) {
    const m = await api(`/pos/barcode/${encodeURIComponent(code)}`);
    add(m._id); say(`${m.name} added`);
  }

  // Enter in the search box: hardware barcode scanners type the code and press Enter.
  async function scan(e) {
    e.preventDefault();
    const value = search.trim();
    if (!value) return;
    try { await addByCode(value); setSearch(''); }
    catch {
      if (filteredMenu.length === 1) { add(filteredMenu[0]._id); setSearch(''); }
      else say('No item has that barcode');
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
      setSheet(null); say(`Order ${o.code} placed: ${money(o.total)} paid by ${pay}`);
      setCart({}); setCust({ name: '', email: '', phone: '', consentEmail: false }); setFound([]); setPercent(0); setRedeemPoints(''); loadOrders(); loadMenu();
    } catch (e) { fail(e); }
  }

  async function setStatus(id, status) {
    if (status === 'cancelled' && !confirm('Cancel this order?')) return;
    try { await api(`/pos/orders/${id}/status`, { method: 'PATCH', body: { status } }); loadOrders(); } catch (e) { fail(e); }
  }

  const openItem = (m) => () => {
    setMsg({}); setScanningItem(false);
    setItem(m ? { ...emptyItem, ...m, stock: m.stock ?? '' } : { ...emptyItem, category: category !== 'All' ? category : categories[0] || 'General' });
    setSheet('item');
  };

  async function saveItem(e) {
    e.preventDefault();
    const body = {
      name: item.name, price: Number(item.price), category: item.category, imageUrl: item.imageUrl, barcode: item.barcode.trim(),
      trackStock: item.trackStock, stock: Number(item.stock) || 0, available: item.available,
    };
    try {
      await api(item._id ? `/menu/${item._id}` : '/menu', { method: item._id ? 'PATCH' : 'POST', body });
      setSheet(null); say('Saved'); loadMenu();
    } catch (e) { fail(e); }
  }

  async function removeItem(m) {
    if (!confirm(`Remove ${m.name} from the menu?`)) return;
    try { await api(`/menu/${m._id}`, { method: 'DELETE' }); add(m._id, -(cart[m._id] || 0)); setSheet('manage'); loadMenu(); } catch (e) { fail(e); }
  }

  async function addCategory(e) {
    e.preventDefault();
    try { setCategories(await api('/menu/categories', { method: 'POST', body: { name: newCategory } })); setNewCategory(''); say('Category added'); } catch (e) { fail(e); }
  }

  async function removeCategory(name) {
    try { setCategories(await api(`/menu/categories/${encodeURIComponent(name)}`, { method: 'DELETE' })); setCategory('All'); } catch (e) { fail(e); }
  }

  async function addStarter() {
    try { const { added } = await api('/menu/starter', { method: 'POST' }); say(added ? `${added} items added` : 'You already have all of them'); loadMenu(); } catch (e) { fail(e); }
  }

  async function pickPhoto(e) {
    const file = e.target.files[0];
    if (!file) return;
    try { const imageUrl = await toPhoto(file); setItem((v) => ({ ...v, imageUrl })); } catch { fail(new Error('That file is not an image.')); }
  }

  // A sheet of barcodes to print, cut out and keep at the counter or stick on products.
  async function printLabels() {
    const page = window.open('', '_blank');
    if (!page) return fail(new Error('Allow pop-ups to print the labels.'));
    const { default: JsBarcode } = await import('jsbarcode');
    const labels = menu.filter((m) => m.barcode).map((m) => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      JsBarcode(svg, m.barcode, { format: 'CODE128', height: 45, width: 1.6, fontSize: 12, margin: 4 });
      return `<figure><figcaption>${html(m.name)} · ${html(money(m.price))}</figcaption>${svg.outerHTML}</figure>`;
    });
    page.document.write(`<title>Barcode labels</title><style>body{font:13px sans-serif;display:flex;flex-wrap:wrap;gap:8px}figure{margin:0;padding:8px;border:1px dashed #999;text-align:center;break-inside:avoid}svg{max-width:100%}</style>${labels.join('')}`);
    page.document.close();
    page.print();
  }

  function receipt(o) {
    const w = window.open('', '_blank', 'width=320,height=480');
    w.document.write(`<pre style="font:13px monospace">ORDER ${o.code}\n${new Date(o.placedAt).toLocaleString()}\n--------------------\n${o.items.map((i) => `${i.qty} x ${html(i.name)}  ${money(i.qty * i.price)}`).join('\n')}\n--------------------\nTOTAL ${money(o.total)}\nPaid: ${o.paymentMethod}</pre>`);
    w.print();
  }

  const checkoutBody = (
    <>
      <div>
        {lines.map((m) => (
          <div className="cart-line" key={m._id}>
            <div><strong>{m.name}</strong><span className="mute">{money(m.price * cart[m._id])}</span></div>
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
      <div className="row split">
        <label>Payment<select value={pay} onChange={(e) => setPay(e.target.value)}><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option></select></label>
        <label>Discount<select value={percent} onChange={(e) => setPercent(Number(e.target.value))}>{DISCOUNTS.map((d) => <option key={d} value={d}>{d ? `${d}% off` : 'No discount'}</option>)}</select></label>
      </div>
      <details>
        <summary><strong>Email and points</strong></summary>
        <div className="form" style={{ paddingTop: 12 }}>
          <label>Customer email<input type="email" value={cust.email} onChange={(e) => setCust({ ...cust, email: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={cust.consentEmail} onChange={(e) => setCust({ ...cust, consentEmail: e.target.checked })} />Agrees to receive emails</label>
          <label>Redeem loyalty points<input type="number" inputMode="numeric" min="0" step="1" placeholder="0" value={redeemPoints} onChange={(e) => setRedeemPoints(e.target.value)} /></label>
        </div>
      </details>
      <div className="total"><span>Total</span><span>{money(total)}</span></div>
      <button className="big wide" disabled={!lines.length} onClick={checkout}>Charge {money(total)}</button>
    </>
  );

  return (
    <>
      <PageHead title="Sell">
        {owner && <button className="ghost" onClick={() => { setMsg({}); setSheet('manage'); }}><Icon name="store" size={18} />Manage menu</button>}
      </PageHead>

      <div className="pos" style={{ paddingBottom: lines.length ? 60 : 0 }}>
        <div>
          <form className="search" onSubmit={scan}>
            <Icon name="search" size={20} />
            <input ref={searchRef} type="search" enterKeyHint="go" placeholder="Search menu or scan barcode" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
          </form>
          <div className="pos-tools">
            <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="All">All categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <button type="button" onClick={() => { setMsg({}); setSheet('scan'); }}>Scan barcode</button>
          </div>

          <div className="menu-grid">
            {filteredMenu.map((m) => {
              const qty = cart[m._id] || 0;
              return (
                <button className={qty ? 'menu-product selected' : 'menu-product'} key={m._id} disabled={!m.available} onClick={() => add(m._id)}>
                  <Picture item={m} />
                  <strong>{m.name}</strong>
                  <span className="product-price">{money(m.price)}</span>
                  {(m.trackStock || !m.available) && <small>{m.available ? `${m.stock} left` : 'Not available'}</small>}
                  {qty > 0 && <span className="product-count">{qty}</span>}
                </button>
              );
            })}
          </div>
          {!filteredMenu.length && <div className="empty-state">{menu.length ? 'No items match.' : 'No menu items yet.'}</div>}

          <section className="card">
            <h3>Recent orders</h3>
            <ul className="list">
              {orders.map((o) => (
                <li key={o._id}>
                  <div className="item">
                    <span className="item-main"><strong>{o.code}</strong><small>{(o.items || []).map((i) => `${i.qty}× ${i.name}`).join(', ')}</small></span>
                    <span className="item-end"><strong>{money(o.total)}</strong><span className={o.status === 'cancelled' ? 'tag bad' : o.status === 'completed' ? 'tag good' : 'tag warm'}>{o.status}</span></span>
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

      {!!lines.length && !sheet && <button className="cart-bar big" onClick={() => setSheet('cart')}><span>{count} {count === 1 ? 'item' : 'items'}</span><span>Checkout · {money(total)}</span></button>}

      <Sheet open={sheet === 'cart'} onClose={() => setSheet(null)} title="Current order">
        {msg.error && <p className="notice err">{msg.text}</p>}
        {checkoutBody}
      </Sheet>

      <Sheet open={sheet === 'scan'} onClose={() => setSheet(null)} title="Scan barcode">
        <BarcodeCamera onCode={(code) => addByCode(code).catch(() => say(`No item has barcode ${code}`))} onError={(text) => setMsg({ text, error: true })} />
        {msg.text && <p className={msg.error ? 'notice err' : 'notice ok'}>{msg.text}</p>}
        <button className="big wide" onClick={() => setSheet(lines.length ? 'cart' : null)}>Done · {count} in order</button>
      </Sheet>

      <Sheet open={sheet === 'manage'} onClose={() => setSheet(null)} title="Manage menu">
        {msg.text && <p className={msg.error ? 'notice err' : 'notice ok'}>{msg.text}</p>}
        <button className="big wide" onClick={openItem(null)}><Icon name="plus" size={18} />Add an item</button>
        <div className="row split">
          <button className="ghost" onClick={printLabels}>Print barcode labels</button>
          <button className="ghost" onClick={addStarter}>Add starter items</button>
        </div>
        <h3>Categories</h3>
        <form className="pos-tools" onSubmit={addCategory}>
          <input aria-label="New category" placeholder="New category" maxLength={40} value={newCategory} onChange={(e) => setNewCategory(e.target.value)} required />
          <button>Add</button>
        </form>
        <div className="row">
          {categories.map((c) => (menu.some((m) => m.category === c)
            ? <span className="tag" key={c}>{c}</span>
            : <button type="button" className="ghost" key={c} onClick={() => removeCategory(c)} aria-label={`Remove category ${c}`}>{c} ✕</button>))}
        </div>
        <h3>Items</h3>
        <ul className="list">
          {menu.map((m) => (
            <li key={m._id}>
              <button className="item" onClick={openItem(m)}>
                <Picture item={m} />
                <span className="item-main"><strong>{m.name}</strong><small>{m.category} · {money(m.price)}</small></span>
                <Icon name="chevron" size={18} />
              </button>
            </li>
          ))}
        </ul>
      </Sheet>

      <Sheet open={sheet === 'item'} onClose={() => setSheet('manage')} title={item._id ? 'Edit item' : 'New item'}>
        {msg.error && <p className="notice err">{msg.text}</p>}
        <form className="form" onSubmit={saveItem}>
          <label>Item name<input placeholder="e.g. Cappuccino" value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} required /></label>
          <label>Price (Rs)<input inputMode="decimal" type="number" step="0.01" min="0" value={item.price} onChange={(e) => setItem({ ...item, price: e.target.value })} required /></label>
          <label>Category<select value={item.category} onChange={(e) => setItem({ ...item, category: e.target.value })}>
            {[...new Set([item.category || 'General', ...categories])].map((c) => <option key={c} value={c}>{c}</option>)}
          </select></label>
          <div className="picture-row">
            <Picture item={{ ...item, name: item.name || '?' }} />
            <label>Picture<select value={item.imageUrl.startsWith('/menu/') ? item.imageUrl : item.imageUrl ? 'own' : ''} onChange={(e) => e.target.value !== 'own' && setItem({ ...item, imageUrl: e.target.value })}>
              <option value="">No picture</option>
              {item.imageUrl && !item.imageUrl.startsWith('/menu/') && <option value="own">Your photo</option>}
              {PICTURES.map((p) => <option key={p} value={`/menu/${p}.png`}>{label(p)}</option>)}
            </select></label>
          </div>
          <label>Or upload a photo<input type="file" accept="image/*" onChange={pickPhoto} /></label>
          <label>Barcode<input inputMode="numeric" placeholder="Leave empty to create one" value={item.barcode} onChange={(e) => setItem({ ...item, barcode: e.target.value })} /></label>
          {scanningItem
            ? <BarcodeCamera onCode={(barcode) => { setItem((v) => ({ ...v, barcode })); setScanningItem(false); }} onError={(text) => { setScanningItem(false); setMsg({ text, error: true }); }} />
            : <button type="button" className="ghost" onClick={() => setScanningItem(true)}>Scan the product’s barcode</button>}
          <label className="check"><input type="checkbox" checked={item.available} onChange={(e) => setItem({ ...item, available: e.target.checked })} />Available for sale</label>
          <label className="check"><input type="checkbox" checked={item.trackStock} onChange={(e) => setItem({ ...item, trackStock: e.target.checked })} />Track stock</label>
          {item.trackStock && <label>Stock<input type="number" inputMode="numeric" min="0" value={item.stock} onChange={(e) => setItem({ ...item, stock: e.target.value })} /></label>}
          <button className="big">Save item</button>
          {item._id && <button type="button" className="ghost danger-button" onClick={() => removeItem(item)}>Remove from menu</button>}
        </form>
      </Sheet>

      {!sheet && <Toast message={msg.text} error={msg.error} onClose={() => setMsg({})} />}
    </>
  );
}
