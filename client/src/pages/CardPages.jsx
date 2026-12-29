// Customer-facing pages: join from the counter QR, then the digital stamp card. No login, no app.
import { useCallback, useEffect, useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import Qr from '../components/Qr.jsx';
import StampGrid from '../components/StampGrid.jsx';
import { Icon, Loading, Sheet, Toast } from '../ui.jsx';
import '../card.css';

const storageKey = (slug) => `retenzo_card_${slug}`;
const nearbyKey = (slug) => `retenzo_nearby_${slug}`;

function Hero({ shop, children }) {
  return (
    <div className="lc-hero">
      <header className="lc-head">{shop.logo ? <img src={shop.logo} alt="" /> : <span className="lc-initial">{shop.name.slice(0, 1)}</span>}<h1>{shop.name}</h1></header>
      <p>{children}</p>
    </div>
  );
}

export function Join() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const [shop, setShop] = useState(null);
  const [f, setF] = useState({ name: '', phone: '', email: '', birthday: '', whatsapp: false, emailOffers: false });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  const [contact, setContact] = useState(''); // lost card: phone or email
  const [sent, setSent] = useState(false);
  const [token, setToken] = useState(() => localStorage.getItem(storageKey(slug)));
  useEffect(() => { api(`/public/${slug}`).then(setShop).catch((e) => setErr(e.message)); }, [slug]);

  if (token) return <Navigate to={`/card/${slug}/${token}`} replace />;
  if (!shop) return <main className="lc">{err ? <p className="notice err">{err}</p> : <Loading />}</main>;

  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await api(`/public/${slug}/join`, { method: 'POST', body: { ...f, ref: params.get('ref') } });
      localStorage.setItem(storageKey(slug), r.token);
      setToken(r.token);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  async function recover(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api(`/public/${slug}/recover`, { method: 'POST', body: { phone: contact } }); setSent(true); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const switchTo = (value) => () => { setLost(value); setSent(false); setErr(''); };

  if (lost) {
    return (
      <main className="lc" style={{ '--shop': shop.color }}>
        <Hero shop={shop}>Get your card back.</Hero>
        <section className="lc-panel">
          {!shop.canSendLink ? <p>Tell the staff your phone number or email at the counter. They will show you a QR code that opens your card.</p>
            : sent ? <p className="notice ok">If there is a card for that, we have sent the link to it. Nothing after a few minutes? Ask at the counter.</p>
              : (
                <form onSubmit={recover}>
                  <label>Phone number or email<input autoCapitalize="none" autoComplete="email" value={contact} onChange={(e) => setContact(e.target.value)} required /></label>
                  {err && <p className="notice err">{err}</p>}
                  <button className="lc-primary" disabled={busy}>Send my card link</button>
                </form>
              )}
        </section>
        <button className="link-button wide" onClick={switchTo(false)}>Back</button>
      </main>
    );
  }

  return (
    <main className="lc" style={{ '--shop': shop.color }}>
      <Hero shop={shop}>Collect {shop.stampsRequired} stamps and your {shop.reward.toLowerCase()} is on us.</Hero>
      <section className="lc-panel">
        <form onSubmit={submit}>
          <label>Your name<input autoComplete="name" enterKeyHint="next" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
          <label>Phone number<input type="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></label>
          <label>Email<input type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
          <label>Birthday {shop.birthdayBonus > 0 ? '(for bonus stamps)' : '(optional)'}<input type="date" autoComplete="bday" value={f.birthday} onChange={(e) => setF({ ...f, birthday: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.checked })} />Send my card and offers on WhatsApp</label>
          <label className="check"><input type="checkbox" checked={f.emailOffers} onChange={(e) => setF({ ...f, emailOffers: e.target.checked })} />Send my card and offers by email</label>
          {err && <p className="notice err">{err}</p>}
          <button className="lc-primary" disabled={busy}>{busy ? 'Creating your card…' : 'Get my card'}</button>
        </form>
      </section>
      <button className="link-button wide" onClick={switchTo(true)}>Already have a card? Get it back</button>
      <p className="lc-hint">No app to download. It takes a few seconds.</p>
    </main>
  );
}

const toKey = (base64url) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export function Card() {
  const { slug, token } = useParams();
  const [card, setCard] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const [details, setDetails] = useState(null);
  const [inviting, setInviting] = useState(false);
  const [remind, setRemind] = useState(() => localStorage.getItem(nearbyKey(slug)) === '1');
  const path = `/public/${slug}/card/${token}`;

  // Polling keeps the card current while the customer watches the counter scan it.
  const load = useCallback(() => api(path).then((c) => { setCard(c); setErr(''); localStorage.setItem(storageKey(slug), token); })
    .catch((e) => { setErr(e.message); if (e.message === 'Card not found') localStorage.removeItem(storageKey(slug)); }), [path, slug, token]);
  useEffect(() => {
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 4000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    const link = Object.assign(document.createElement('link'), { rel: 'manifest', href: `/api${path}/manifest.webmanifest` });
    document.head.appendChild(link);
    navigator.serviceWorker?.getRegistration().then((r) => r?.pushManager.getSubscription()).then((s) => setSubscribed(!!s)).catch(() => {});
    return () => link.remove();
  }, [path]);

  // While the card is open, ask the server whether the phone is close to the shop.
  const watching = remind && subscribed && !!card?.nearbyEnabled;
  useEffect(() => {
    if (!watching || !navigator.geolocation) return undefined;
    let last = 0, done = false;
    const id = navigator.geolocation.watchPosition(async ({ coords }) => {
      if (done || Date.now() - last < 30000) return;
      last = Date.now();
      try {
        const r = await api(`${path}/nearby`, { method: 'POST', body: { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy } });
        if (r.status === 'sent') setMsg(r.message);
        if (r.status === 'sent' || r.status === 'already') done = true;
      } catch { last = 0; }
    }, () => {}, { enableHighAccuracy: true, maximumAge: 30000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [watching, path]);

  if (!card) return <main className="lc">{err ? <p className="notice err">{err}</p> : <Loading />}</main>;
  const { shop } = card;
  const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window;

  async function enablePush() {
    setMsg('');
    try {
      if (await Notification.requestPermission() !== 'granted') return setMsg('Notifications are blocked in your browser settings.');
      await navigator.serviceWorker.register('/sw.js');
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(card.vapidKey) });
      await api(`${path}/push`, { method: 'POST', body: { subscription: subscription.toJSON() } });
      setSubscribed(true);
      setMsg('Notifications are on.');
      return true;
    } catch (e) { setMsg(e.message); }
  }

  const saveRemind = (on) => { localStorage.setItem(nearbyKey(slug), on ? '1' : '0'); setRemind(on); };

  function enableNearby() {
    if (!navigator.geolocation) return setMsg('This phone cannot share its location.');
    navigator.geolocation.getCurrentPosition(async () => {
      if (!subscribed && !await enablePush()) return;
      saveRemind(true);
      setMsg('Done. Open your card when you are out and we will remind you nearby.');
    }, () => setMsg('Location is blocked. Allow it in your browser settings.'));
  }

  async function disablePush() {
    const registration = await navigator.serviceWorker.getRegistration();
    await (await registration?.pushManager.getSubscription())?.unsubscribe();
    await api(`${path}/push`, { method: 'DELETE' });
    setSubscribed(false);
    setMsg('Notifications are off.');
  }

  async function saveDetails(e) {
    e.preventDefault();
    try { await api(path, { method: 'PATCH', body: details }); setDetails(null); setMsg('Saved'); load(); }
    catch (e) { setDetails(null); setMsg(e.message); }
  }

  const inviteUrl = `${window.location.origin}/join/${slug}?ref=${card.code}`;
  const canShare = !!navigator.share || !!navigator.clipboard;
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: shop.name, text: `Join me at ${shop.name}`, url: inviteUrl });
      else { await navigator.clipboard.writeText(inviteUrl); setInviting(false); setMsg('Invite link copied.'); }
    } catch { /* closed the share menu; the QR and link are still on screen */ }
  }

  const left = shop.stampsRequired - card.stamps;

  return (
    <main className="lc" style={{ '--shop': shop.color }}>
      <Hero shop={shop}>{card.rewards > 0 ? 'Your reward is ready!' : `${left} more ${left === 1 ? 'stamp' : 'stamps'} to your ${shop.reward.toLowerCase()}.`}</Hero>
      <section className="lc-card">
        {card.rewards > 0 && <div className="lc-ready"><Icon name="gift" />{card.rewards} × {shop.reward}. Show your code at the counter.</div>}
        <div className="lc-count"><b>{card.stamps} / {shop.stampsRequired}</b><span>{shop.reward}</span></div>
        <StampGrid stamps={card.stamps} required={shop.stampsRequired} logo={shop.logo} />
        <div className="lc-bar"><i style={{ width: `${(card.stamps / shop.stampsRequired) * 100}%` }} /></div>
      </section>

      <div className="lc-qr"><Qr value={card.barcode} size={190} /><span>{card.code}</span><p>Show this at the counter</p></div>

      <section className="lc-actions">
        {card.appleWallet && <a className="lc-button lc-wallet" href={`/api${path}/wallet/apple`}>Add to Apple Wallet</a>}
        {card.googleWalletUrl && <a className="lc-button lc-wallet" href={card.googleWalletUrl}>Add to Google Wallet</a>}
        {card.pushEnabled && pushSupported && (subscribed
          ? <button className="lc-button" onClick={disablePush}>Turn off notifications</button>
          : <button className="lc-button lc-primary" onClick={enablePush}>Turn on notifications</button>)}
        {card.nearbyEnabled && card.pushEnabled && pushSupported && (remind && subscribed
          ? <button className="lc-button" onClick={() => { saveRemind(false); setMsg('Nearby reminders are off.'); }}>Stop nearby reminders</button>
          : <button className="lc-button" onClick={enableNearby}>Remind me when I’m nearby</button>)}
        {card.nearbyEnabled && remind && subscribed && <p className="lc-hint">Works while your card is open. Your location is checked, not saved.</p>}
        {shop.referralBonus > 0 && <button className="lc-button" onClick={() => setInviting(true)}><Icon name="users" size={20} />Invite a friend · +{shop.referralBonus} stamp</button>}
        <button className="lc-button" onClick={() => setDetails({ name: card.name || '', whatsapp: card.whatsapp, emailOffers: card.emailOffers, email: '', birthday: '' })}>{card.hasEmail ? 'My details' : 'Add your email'}</button>
        <p className="lc-hint">Keep this card handy: open your browser menu and choose “Add to Home Screen”.{!pushSupported && ' On iPhone, do that first to get notifications.'}</p>
      </section>
      <Sheet open={inviting} onClose={() => setInviting(false)} title="Invite a friend">
        <div className="order-card">
          <Qr value={inviteUrl} />
          <p>Your friend scans this and joins.<br /><span className="mute">You get +{shop.referralBonus} stamp when they order for the first time.</span></p>
          <p className="mute invite-link">{inviteUrl}</p>
        </div>
        {canShare && <button type="button" className="big wide" onClick={share}>{navigator.share ? 'Share the link' : 'Copy the link'}</button>}
      </Sheet>
      <Sheet open={!!details} onClose={() => setDetails(null)} title="My details">
        {details && (
          <form className="form" onSubmit={saveDetails}>
            <label>Your name<input autoComplete="name" value={details.name} onChange={(e) => setDetails({ ...details, name: e.target.value })} required /></label>
            {!card.hasEmail && <label>Email<input type="email" autoComplete="email" value={details.email} onChange={(e) => setDetails({ ...details, email: e.target.value })} /></label>}
            {!card.hasBirthday && <label>Birthday<input type="date" autoComplete="bday" value={details.birthday} onChange={(e) => setDetails({ ...details, birthday: e.target.value })} /></label>}
            <label className="check"><input type="checkbox" checked={details.whatsapp} onChange={(e) => setDetails({ ...details, whatsapp: e.target.checked })} />Send me offers on WhatsApp</label>
            <label className="check"><input type="checkbox" checked={details.emailOffers} onChange={(e) => setDetails({ ...details, emailOffers: e.target.checked })} />Send me offers by email</label>
            <button className="big">Save</button>
          </form>
        )}
      </Sheet>
      <Toast message={msg} onClose={() => setMsg('')} />
    </main>
  );
}
