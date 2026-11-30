import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

export default function Integrations({ restaurant }) {
  const [keys, setKeys] = useState([]);
  const [fresh, setFresh] = useState(null);
  const [err, setErr] = useState('');
  const [sig, setSig] = useState(false);
  const load = useCallback(() => api('/integrations/keys').then(setKeys).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function create() { try { setFresh(await api('/integrations/keys', { method: 'POST', body: { requireSignature: sig } })); load(); } catch (e) { setErr(e.message); } }
  async function revoke(id) { if (confirm('Revoke this key?')) { await api(`/integrations/keys/${id}`, { method: 'DELETE' }); load(); } }

  return (
    <>
      <h2>Integrations</h2>
      <p className="mute">Mode: <b>{restaurant.mode}</b>. Send orders from your own POS (or any script/CSV tool) and Retenzo handles the CRM and follow-ups.</p>
      <div className="card">
        <div className="row">
          <button onClick={create}>Create API key</button>
          <label className="mute"><input type="checkbox" checked={sig} onChange={(e) => setSig(e.target.checked)} /> Require HMAC signature</label>
        </div>
        {err && <p className="err">{err}</p>}
        {fresh && <div className="card"><b>Copy these now — they won't be shown again</b>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{`API key:        ${fresh.apiKey}\nSigning secret: ${fresh.signingSecret}`}</pre></div>}
        <div className="table-wrap"><table><tbody>
          {keys.map((k) => <tr key={k._id}><td>{k.label}</td><td>{k.prefix}…</td><td>{k.requireSignature ? 'signed' : 'key only'}</td><td className="mute">{k.lastUsedAt ? `used ${new Date(k.lastUsedAt).toLocaleString()}` : 'never used'}</td><td><button className="ghost" onClick={() => revoke(k._id)}>Revoke</button></td></tr>)}
        </tbody></table></div>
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
