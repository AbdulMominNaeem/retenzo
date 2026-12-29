// Owner setup: logo, reward, shop location and the counter QR poster.
import { useEffect, useState } from 'react';
import { api } from '../api';
import { toLogo } from '../logo.js';
import Qr from '../components/Qr.jsx';
import StampGrid from '../components/StampGrid.jsx';
import { Choice, Loading, PageHead, Stepper, Toast } from '../ui.jsx';
import '../card.css';

const COLORS = ['#1f2a44', '#2c1b12', '#14513f', '#7a1f36', '#4a2a7a', '#0f4c81'];

export default function Loyalty({ onChanged }) {
  const [s, setS] = useState(null);
  const [msg, setMsg] = useState({});
  const [reminders, setReminders] = useState(null);
  const [finding, setFinding] = useState(false);
  const fail = (text) => setMsg({ text, error: true });
  useEffect(() => { api('/loyalty/nearby').then(setReminders).catch(() => {}); }, []);
  useEffect(() => {
    api('/loyalty/settings').then((d) => setS({ ...d, loyalty: { ...d.loyalty }, location: { lat: '', lng: '', radiusM: 100, message: '', address: '', ...d.location } })).catch((e) => fail(e.message));
  }, []);
  if (!s) return msg.text ? <p className="notice err">{msg.text}</p> : <Loading />;

  const loyalty = (k) => (e) => setS({ ...s, loyalty: { ...s.loyalty, [k]: e.target.value } });
  const location = (k) => (e) => setS({ ...s, location: { ...s.location, [k]: e.target.value } });
  const number = (k, label, min, max, step) => <Stepper label={label} min={min} max={max} step={step} value={s.loyalty[k]} onChange={(v) => setS({ ...s, loyalty: { ...s.loyalty, [k]: v } })} />;
  const joinUrl = `${s.publicUrl && !s.publicUrl.includes('localhost') ? s.publicUrl : window.location.origin}/join/${s.slug}`;
  const required = Math.min(20, Math.max(2, Number(s.loyalty.stampsRequired) || 8));

  async function save(e) {
    e.preventDefault(); setMsg({});
    try {
      await api('/loyalty/settings', { method: 'PUT', body: {
        loyalty: { ...s.loyalty, utcOffsetMinutes: -new Date().getTimezoneOffset() }, location: s.location, logo: s.logo,
      } });
      setMsg({ text: 'Saved' });
      onChanged?.(); // the header shows the new logo straight away
    } catch (e) { fail(e.message); }
  }
  const place = (found) => setS((v) => ({ ...v, location: { ...v.location, ...found } }));
  const locate = () => navigator.geolocation.getCurrentPosition(
    async ({ coords }) => {
      const lat = coords.latitude.toFixed(6), lng = coords.longitude.toFixed(6);
      place({ lat, lng });
      setMsg({ text: 'Location set. Check the address, then save.' });
      // The address is only there to check by eye, so a failed lookup is not an error.
      try { place({ address: (await api(`/loyalty/geocode?lat=${lat}&lng=${lng}`)).address }); } catch { place({ address: '' }); }
    },
    () => fail('Location is not available. Type the shop address instead.'),
    { enableHighAccuracy: true });
  async function findAddress() {
    setFinding(true); setMsg({});
    try {
      place(await api(`/loyalty/geocode?q=${encodeURIComponent(s.location.address)}`));
      setMsg({ text: 'Found. Check it on the map, then save.' });
    } catch (e) { fail(e.message); }
    setFinding(false);
  }
  const hasPlace = s.location.lat !== '' && s.location.lat != null && s.location.lng !== '' && s.location.lng != null;
  async function pickLogo(e) {
    const file = e.target.files[0];
    if (!file) return;
    try { const logo = await toLogo(file); setS((v) => ({ ...v, logo })); }
    catch { fail('That file is not an image.'); }
  }

  return (
    <div className="narrow">
      <PageHead title="Loyalty card" sub="What your customers see on their phone" />

      <section className="preview-card" style={{ '--shop': s.loyalty.color }} aria-label="Card preview">
        <div className="preview-head">{s.logo && <img src={s.logo} alt="" />}<strong>{s.name}</strong></div>
        <StampGrid stamps={3} required={required} logo={s.logo} />
        <p>{required} stamps get you: <strong>{s.loyalty.reward}</strong></p>
      </section>

      <form onSubmit={save}>
        <section className="card form">
          <label className="check"><input type="checkbox" checked={s.loyalty.enabled} onChange={(e) => setS({ ...s, loyalty: { ...s.loyalty, enabled: e.target.checked } })} />Stamp card is on</label>
          <Choice label="Reward" value={s.loyalty.reward} onChange={(reward) => setS({ ...s, loyalty: { ...s.loyalty, reward } })} options={['Free coffee', 'Free dessert', 'Free drink', 'Free meal'].map((r) => [r, r])} />
          <label>Or type your own<input value={s.loyalty.reward} onChange={loyalty('reward')} maxLength={60} required /></label>
          {number('stampsRequired', 'Stamps for a reward', 2, 20)}
          <label>Logo<input type="file" accept="image/*" onChange={pickLogo} /></label>
          {s.logo && <div className="logo-pick"><img src={s.logo} alt="Logo preview" width="64" height="64" /><button type="button" className="ghost" onClick={() => setS({ ...s, logo: null })}>Remove logo</button></div>}
          <label>Card colour</label>
          <div className="swatches">
            {COLORS.map((color) => <button type="button" key={color} aria-label={`Use colour ${color}`} aria-pressed={s.loyalty.color === color} className={s.loyalty.color === color ? 'active' : ''} style={{ background: color }} onClick={() => setS({ ...s, loyalty: { ...s.loyalty, color } })} />)}
            <input type="color" aria-label="Custom colour" value={s.loyalty.color} onChange={loyalty('color')} />
          </div>
        </section>

        <details className="card">
          <summary><h3>Bonuses and rules</h3></summary>
          <div className="form">
            {number('birthdayBonus', 'Birthday bonus stamps', 0, 10)}
            {number('referralBonus', 'Referral bonus stamps', 0, 10)}
            <Choice label="Pay the referral bonus" value={s.loyalty.referralOn} onChange={(referralOn) => setS({ ...s, loyalty: { ...s.loyalty, referralOn } })} options={[['join', 'When the friend joins'], ['first_visit', 'On their first visit']]} />
            {number('cooldownMinutes', 'Minutes between stamps', 0, 1440, 15)}
            {number('inactiveDays', 'Win back after (days)', 1, 180, 7)}
          </div>
        </details>

        <details className="card">
          <summary><h3>Location reminder</h3></summary>
          <div className="form">
            <p className="mute">Customers near your shop get a reminder: from Apple or Google Wallet if they saved the card there, or as a notification when they open their card and have turned nearby reminders on.</p>
            <div className="row">
              <span className={s.wallets.apple ? 'tag good' : 'tag'}>Apple Wallet: {s.wallets.apple ? 'connected' : 'not set up'}</span>
              <span className={s.wallets.google ? 'tag good' : 'tag'}>Google Wallet: {s.wallets.google ? 'connected' : 'not set up'}</span>
            </div>
            <label>Shop address<input autoComplete="street-address" value={s.location.address ?? ''} maxLength={300} placeholder="Street, city" onChange={location('address')} /></label>
            <button type="button" className="ghost" disabled={finding || !s.location.address?.trim()} onClick={findAddress}>{finding ? 'Searching…' : 'Find this address'}</button>
            <button type="button" className="big" onClick={locate}>Use my current location</button>
            {hasPlace && <p className="notice ok">Shop location is set. <a href={`https://www.openstreetmap.org/?mlat=${s.location.lat}&mlon=${s.location.lng}#map=18/${s.location.lat}/${s.location.lng}`} target="_blank" rel="noreferrer">Check it on the map</a>, then tap Save.</p>}
            <p className="mute">Address search © OpenStreetMap contributors.</p>
            <details><summary>Change it by hand</summary>
            <div className="form-grid">
              <label>Latitude<input type="number" inputMode="decimal" step="any" min="-90" max="90" value={s.location.lat ?? ''} onChange={location('lat')} /></label>
              <label>Longitude<input type="number" inputMode="decimal" step="any" min="-180" max="180" value={s.location.lng ?? ''} onChange={location('lng')} /></label>
              <label>Radius in metres<input type="number" inputMode="numeric" min="20" max="1000" value={s.location.radiusM} onChange={location('radiusM')} /></label>
              <label>Reminder text<input value={s.location.message} maxLength={100} placeholder={`You are near ${s.name}. Your card is ready.`} onChange={location('message')} /></label>
            </div>
            </details>
            {reminders && (
              <>
                <h3>Nearby reminders sent: {reminders.count} in 30 days</h3>
                {reminders.latest.map((r) => <p className="mute" key={r.id}>{r.name} · {new Date(r.at).toLocaleString()}</p>)}
                <p className="mute">Wallet lock screen reminders are not counted: Apple and Google do not report them.</p>
              </>
            )}
          </div>
        </details>
        <button className="big wide save-bar">Save</button>
      </form>

      {s.loyalty.enabled && (
        <section className="card poster">
          {s.logo && <img src={s.logo} alt="" width="96" height="96" />}
          <h2>{s.name}</h2>
          <p>Scan to collect stamps. {s.loyalty.reward} after {s.loyalty.stampsRequired}.</p>
          <Qr value={joinUrl} size={240} />
          <p className="mute">{joinUrl}</p>
          <button type="button" className="ghost no-print" onClick={() => window.print()}>Print counter poster</button>
        </section>
      )}
      <Toast message={msg.text} error={msg.error} onClose={() => setMsg({})} />
    </div>
  );
}
