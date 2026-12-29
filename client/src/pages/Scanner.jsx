// Counter screen: scan a customer's card, add a stamp, give a reward.
import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { api } from '../api';
import Qr from '../components/Qr.jsx';
import StampGrid from '../components/StampGrid.jsx';
import { Icon, PageHead, Toast } from '../ui.jsx';
import '../card.css';

function Camera({ onCode, onError }) {
  const video = useRef(null);
  useEffect(() => {
    let stream, frame, stopped = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const read = () => {
      if (stopped) return;
      const v = video.current;
      if (v?.videoWidth) {
        const scale = Math.min(1, 640 / v.videoWidth);
        canvas.width = v.videoWidth * scale; canvas.height = v.videoHeight * scale;
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const found = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        if (found?.data) { navigator.vibrate?.(60); return onCode(found.data); }
      }
      frame = setTimeout(read, 150);
    };
    if (!navigator.mediaDevices?.getUserMedia) onError('The camera needs HTTPS. Type the code or phone number instead.');
    else navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then((s) => {
      if (stopped) return s.getTracks().forEach((t) => t.stop());
      stream = s; video.current.srcObject = s; video.current.play(); read();
    }).catch(() => onError('Camera not available. Type the code or phone number instead.'));
    return () => { stopped = true; clearTimeout(frame); stream?.getTracks().forEach((t) => t.stop()); };
  }, [onCode, onError]);
  return <div className="viewfinder"><video ref={video} className="scan-video" playsInline muted /></div>;
}

export default function Scanner() {
  const [code, setCode] = useState('');
  const [camera, setCamera] = useState(false);
  const [c, setC] = useState(null);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const [showCard, setShowCard] = useState(false);
  const [auto, setAuto] = useState(() => localStorage.getItem('retenzo_auto_stamp') !== 'off');
  const autoRef = useRef(auto);
  useEffect(() => { autoRef.current = auto; localStorage.setItem('retenzo_auto_stamp', auto ? 'on' : 'off'); }, [auto]);

  const lookup = useCallback(async (value, scanned) => {
    setCamera(false); setMsg({}); setC(null); setShowCard(false);
    try {
      const found = await api('/loyalty/scan', { method: 'POST', body: { code: value } });
      setC(found); setCode('');
      // A customer with a reward waiting may be here to use it, so staff decide then.
      if (scanned && autoRef.current && !found.rewards) {
        setBusy(true);
        try { setC(await api(`/loyalty/customers/${found.id}/stamp`, { method: 'POST', body: {} })); setMsg({ text: 'Stamp added' }); }
        finally { setBusy(false); }
      }
    } catch (e) { setMsg({ text: e.message, error: true }); }
  }, []);
  const fromCamera = useCallback((value) => lookup(value, true), [lookup]);
  const cameraError = useCallback((text) => { setCamera(false); setMsg({ text, error: true }); }, []);

  async function act(path, body, done) {
    setBusy(true); setMsg({});
    try { setC(await api(`/loyalty/customers/${c.id}/${path}`, { method: 'POST', body })); setMsg({ text: done }); }
    catch (e) {
      if (path === 'stamp' && !body.force && e.message.startsWith('Already stamped') && confirm('Already stamped a moment ago. Add another stamp?')) await act(path, { force: true }, done);
      else setMsg({ text: e.message, error: true });
    } finally { setBusy(false); }
  }

  const name = c && (c.name || c.phone || c.email || 'Guest');

  return (
    <div className="narrow">
      <PageHead title={c ? 'Customer' : 'Scan a card'}>
        {c && <button className="ghost" onClick={() => { setC(null); setCamera(true); }}><Icon name="scan" size={18} />Scan next</button>}
      </PageHead>

      {!c && (
        <section className="card form">
          {camera
            ? <><Camera onCode={fromCamera} onError={cameraError} /><button className="ghost" onClick={() => setCamera(false)}>Stop camera</button></>
            : <button className="scan-start" onClick={() => setCamera(true)}><Icon name="scan" size={48} />Scan QR with camera</button>}
          <label className="check"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />Add the stamp as soon as I scan</label>
          <form className="row" onSubmit={(e) => { e.preventDefault(); if (code.trim()) lookup(code.trim()); }}>
            <div className="search"><Icon name="search" size={20} /><input enterKeyHint="search" autoComplete="off" placeholder="Card code, phone or email" value={code} onChange={(e) => setCode(e.target.value)} /></div>
            <button className="ghost">Find</button>
          </form>
        </section>
      )}

      {c && (
        <section className="card form">
          <div className="guest">
            <span className="avatar">{name.slice(0, 1)}</span>
            <div className="item-main">
              <h3>{name}{c.birthdayToday && ' 🎂'}</h3>
              <small>{c.visits} {c.visits === 1 ? 'visit' : 'visits'}{c.lastVisitAt && ` · last ${new Date(c.lastVisitAt).toLocaleDateString()}`}</small>
              {(c.phone || c.email) && <small>{[c.phone, c.email].filter(Boolean).join(' · ')}</small>}
            </div>
          </div>
          {c.usual && <p className="notice"><Icon name="cup" size={18} /> Usual order: <strong>{c.usual}</strong></p>}
          {c.rewards > 0 && <div className="reward-ready"><Icon name="gift" />{c.rewards} × {c.reward} ready</div>}
          <div className="stamp-tray">
            <p><strong>{c.stamps} / {c.stampsRequired}</strong> stamps</p>
            <StampGrid stamps={c.stamps} required={c.stampsRequired} />
          </div>
          <button className="big wide" disabled={busy} onClick={() => act('stamp', {}, 'Stamp added')}><Icon name="plus" />Add stamp</button>
          {c.rewards > 0 && <button className="big wide ghost" disabled={busy} onClick={() => confirm(`Give ${c.reward} to ${name}?`) && act('redeem', {}, `${c.reward} redeemed`)}><Icon name="gift" />Redeem {c.reward}</button>}
          <button className="link-button" disabled={busy} onClick={async () => { if (!c.cardPath) await act('card', {}, 'Card created'); setShowCard((v) => !v); }}>{showCard ? 'Hide card QR' : 'Show this customer their card QR'}</button>
          {showCard && c.cardPath && (
            <div className="scan-card-link">
              <Qr value={window.location.origin + c.cardPath} />
              <p className="mute">The customer scans this to open their card on their phone.</p>
            </div>
          )}
        </section>
      )}

      <Toast message={msg.text} error={msg.error} onClose={() => setMsg({})} />
    </div>
  );
}
