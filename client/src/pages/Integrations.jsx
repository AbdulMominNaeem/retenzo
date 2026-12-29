import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { PageHead } from '../ui.jsx';

export default function Integrations({ restaurant }) {
  const [keys, setKeys] = useState([]);
  const [fresh, setFresh] = useState(null);
  const [err, setErr] = useState('');
  const [sig, setSig] = useState(false);
  const [waha, setWaha] = useState(null);
  const [qr, setQr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [wahaErr, setWahaErr] = useState('');
  const [cwToken, setCwToken] = useState('');
  const load = useCallback(() => api('/integrations/keys').then(setKeys).catch((e) => setErr(e.message)), []);
  const loadWaha = useCallback(() => api('/integrations/waha').then(setWaha).catch((e) => setWaha({ error: e.message })), []);
  useEffect(() => { load(); loadWaha(); }, [load, loadWaha]);

  async function create() { try { setFresh(await api('/integrations/keys', { method: 'POST', body: { requireSignature: sig } })); load(); } catch (e) { setErr(e.message); } }
  async function revoke(id) { if (confirm('Revoke this key?')) { await api(`/integrations/keys/${id}`, { method: 'DELETE' }); load(); } }

  async function run(fn) {
    setBusy(true); setWahaErr(''); setQr(null);
    try { await fn(); } catch (e) { setWahaErr(e.message); }
    finally { setBusy(false); loadWaha(); }
  }
  const startWaha = () => run(() => api('/integrations/waha/session/start', { method: 'POST' }));
  const stopWaha = () => run(() => api('/integrations/waha/session/stop', { method: 'POST' }));
  const connectAll = (e) => {
    e.preventDefault();
    run(async () => { await api('/integrations/waha/connect', { method: 'POST', body: { chatwootToken: cwToken } }); setCwToken(''); });
  };

  const status = waha?.status;
  // While WhatsApp is starting or waiting for a scan, keep the status and QR fresh (codes expire quickly).
  useEffect(() => {
    if (busy || !['STARTING', 'SCAN_QR_CODE'].includes(status)) { setQr(null); return undefined; }
    let live = true;
    const tick = async () => {
      if (status === 'SCAN_QR_CODE') await api('/integrations/waha/session/qr').then((q) => live && setQr(q)).catch(() => {});
    };
    tick();
    const timer = setInterval(() => { tick(); loadWaha(); }, 5000);
    return () => { live = false; clearInterval(timer); };
  }, [busy, status, loadWaha]);

  return (
    <>
      <PageHead title="Integrations" />
      <p className="mute">Mode: <b>{restaurant.mode.replaceAll('_', ' ')}</b>. Send orders from your own POS (or any script/CSV tool) and Retenzo handles the CRM and follow-ups.</p>
      <div className="card">
        <h3>WhatsApp, Chatwoot and n8n</h3>
        <p className="mute">WhatsApp chats appear in Chatwoot, where you reply. n8n adds each sender to your Retenzo customers, and a STOP message unsubscribes them.</p>
        {waha?.error && <p className="err">{waha.error}</p>}
        <div className="row">
          <span><b>WhatsApp:</b> {status === 'WORKING' ? <span className="ok">Connected{waha.phone ? ` (+${waha.phone})` : ''}</span> : status || 'Checking…'}</span>
          <span><b>Chatwoot:</b> {waha?.chatwootConnected ? <span className="ok">Linked</span> : 'Not linked'}</span>
          <span><b>n8n:</b> {waha?.n8nConnected ? <span className="ok">Linked</span> : 'Not linked'}</span>
        </div>
        <form className="form" onSubmit={connectAll} style={{ margin: '14px 0' }}>
          <input type="password" autoComplete="off" required placeholder="Chatwoot access token" aria-label="Chatwoot access token" value={cwToken} onChange={(e) => setCwToken(e.target.value)} />
          <button disabled={busy || !cwToken.trim()}>{busy ? 'Working…' : waha?.chatwootConnected ? 'Reconnect' : 'Connect'}</button>
        </form>
        <p className="mute">Find the token in Chatwoot under Profile Settings → Access Token. Retenzo passes it to WAHA and does not keep it.</p>
        {status === 'SCAN_QR_CODE' && <p>On your phone, open WhatsApp → Linked devices → Link a device, then scan this code.</p>}
        {qr?.image && <img alt="WhatsApp pairing QR code" src={`data:${qr.contentType};base64,${qr.image}`} style={{ width: 280, maxWidth: '100%', background: 'white', padding: 8, borderRadius: 8 }} />}
        {wahaErr && <p className="err">{wahaErr}</p>}
        <div className="row split">
          <button className="ghost" onClick={startWaha} disabled={busy || status === 'WORKING'}>Start / reconnect WhatsApp</button>
          <button className="ghost" onClick={stopWaha} disabled={busy || !status || status === 'STOPPED'}>Stop WhatsApp</button>
          <button className="ghost" onClick={loadWaha} disabled={busy}>Refresh status</button>
          <a className="button-link" href="http://localhost:3001" target="_blank" rel="noreferrer">Open Chatwoot</a>
          <a className="button-link" href="http://localhost:5678" target="_blank" rel="noreferrer">Open n8n</a>
        </div>
      </div>
      <div className="card">
        <div className="row">
          <button onClick={create}>Create API key</button>
          <label className="check"><input type="checkbox" checked={sig} onChange={(e) => setSig(e.target.checked)} /> Require HMAC signature</label>
        </div>
        {err && <p className="err">{err}</p>}
        {fresh && <div className="notice"><b>Copy these now — they won't be shown again</b>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{`API key:        ${fresh.apiKey}\nSigning secret: ${fresh.signingSecret}`}</pre></div>}
        <ul className="list">
          {keys.map((k) => <li key={k._id} className="item"><span className="item-main"><strong>{k.label}</strong><small>{k.prefix}… · {k.requireSignature ? 'signed' : 'key only'}</small><small>{k.lastUsedAt ? `used ${new Date(k.lastUsedAt).toLocaleString()}` : 'never used'}</small></span><button className="ghost danger-button" onClick={() => revoke(k._id)}>Revoke</button></li>)}
        </ul>
      </div>
      <div className="card">
        <b>Send an order</b>
        <pre style={{ whiteSpace: 'pre-wrap', overflowX: 'auto' }}>{`curl -X POST ${location.origin}/api/ingest/orders \\
  -H "x-api-key: YOUR_KEY" -H "Content-Type: application/json" \\
  -d '{"externalId":"POS-1001","total":24.5,
       "customer":{"name":"Ann","email":"ann@example.com","consent":{"email":true}}}'`}</pre>
        <p className="mute">Retries with the same <code>externalId</code> are safe. For signed requests, send <code>x-retenzo-signature</code> = HMAC-SHA256 (hex) of the raw body using your signing secret. Batch: <code>{'{"orders":[...]}'}</code> (max 100).</p>
      </div>
    </>
  );
}
