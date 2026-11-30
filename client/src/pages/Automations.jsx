import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

export default function Automations({ restaurant, owner }) {
  const [list, setList] = useState([]);
  const [presets, setPresets] = useState([]);
  const [logs, setLogs] = useState([]);
  const [selected, setSelected] = useState(null);
  const [custom, setCustom] = useState({ name: '', channel: 'email', subject: '', body: '' });
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState('');

  const load = useCallback(() => {
    api('/automations').then(setList).catch((e) => setErr(e.message));
    api('/automations/presets').then(setPresets).catch(() => {});
    api('/automations/logs?limit=30').then(setLogs).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  function choosePreset(preset) {
    setSelected(preset);
    setCustom({ name: preset.name, channel: preset.channel, subject: preset.template.subject, body: preset.template.body });
  }

  async function quickCreate(e) {
    e.preventDefault();
    setErr(''); setSaved('');
    try {
      await api('/automations/quick-create', { method: 'POST', body: {
        preset: selected.id,
        name: custom.name,
        channel: custom.channel,
        template: { subject: custom.subject, body: custom.body },
      } });
      setSaved(`${custom.name || selected.name} is now active`);
      setSelected(null);
      setCustom({ name: '', channel: 'email', subject: '', body: '' });
      load();
    } catch (e) { setErr(e.message); }
  }

  async function toggle(a) { try { await api(`/automations/${a._id}/active`, { method: 'PATCH', body: { active: !a.active } }); load(); } catch (e) { setErr(e.message); } }
  async function del(a) { if (confirm(`Delete “${a.name}”?`)) { await api(`/automations/${a._id}`, { method: 'DELETE' }); load(); } }
  async function runNow(a) {
    setErr(''); setSaved('');
    try {
      const result = await api(`/automations/${a._id}/run-now`, { method: 'POST' });
      setSaved(`Automation checked ${result.eligible} eligible customers and queued ${result.scheduled} messages`);
      load();
    } catch (e) { setErr(e.message); }
  }

  const triggerLabels = { first_visit: 'After first visit', inactive: 'When customer goes quiet', spend_threshold: 'When customer reaches a spend level', birthday: 'On a customer birthday' };

  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">Customer follow-up</p><h2>Automations</h2></div>
      </div>

      {owner && (
        <section className="automation-builder card">
          <div className="section-heading"><div><p className="eyebrow">Quick setup</p><h3>Choose a ready-made automation</h3></div></div>
          <div className="preset-grid">
            {presets.map((p) => (
              <button type="button" key={p.id} className={selected?.id === p.id ? 'preset-card active' : 'preset-card'} onClick={() => choosePreset(p)}>
                <span className="preset-icon">{p.id === 'welcome' ? '✦' : p.id === 'birthday' ? '♡' : p.id === 'vip' ? '★' : '↻'}</span>
                <strong>{p.name}</strong>
                <span>{triggerLabels[p.trigger.type]}</span>
              </button>
            ))}
          </div>

          {selected && (
            <form className="automation-form" onSubmit={quickCreate}>
              <div className="automation-preview">
                <p className="eyebrow">Message preview</p>
                <div className="message-preview"><strong>{custom.subject || '(No subject)'}</strong><p>{custom.body}</p></div>
              </div>
              <div className="automation-fields">
                <label>Automation name<input value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} required /></label>
                <label>Channel<select value={custom.channel} onChange={(e) => setCustom({ ...custom, channel: e.target.value })} disabled={!restaurant.channels?.[custom.channel]?.enabled && custom.channel !== 'email'}>
                  <option value="email">Email</option>
                  <option value="whatsapp" disabled={!restaurant.channels?.whatsapp?.enabled}>WhatsApp</option>
                  <option value="sms" disabled={!restaurant.channels?.sms?.enabled}>SMS</option>
                </select></label>
                {custom.channel === 'email' && <label>Subject<input value={custom.subject} onChange={(e) => setCustom({ ...custom, subject: e.target.value })} /></label>}
                <label>Message<textarea value={custom.body} onChange={(e) => setCustom({ ...custom, body: e.target.value })} required /></label>
                <p className="mute">Available variables: {'{{name}}'}, {'{{restaurant}}'}, {'{{visits}}'}, {'{{spend}}'}. An unsubscribe link is added automatically.</p>
                <div className="row"><button type="button" className="ghost" onClick={() => setSelected(null)}>Cancel</button><button>Activate automation</button></div>
              </div>
            </form>
          )}
        </section>
      )}

      {err && <p className="err">{err}</p>}
      {saved && <p className="ok notice">{saved}</p>}

      <section className="card automation-list">
        <div className="section-heading"><div><p className="eyebrow">Your setup</p><h3>Active automations</h3></div><span className="count-badge">{list.length}</span></div>
        <div className="automation-rows">
          {list.map((a) => (
            <article className="automation-row" key={a._id}>
              <span className={a.active ? 'automation-status active' : 'automation-status'} />
              <div className="automation-name"><strong>{a.name}</strong><span>{triggerLabels[a.trigger.type]} · {a.channel}</span></div>
              <span className={a.active ? 'tag active-tag' : 'tag'}>{a.active ? 'Active' : 'Paused'}</span>
              {owner && <div className="automation-actions"><button className="ghost" onClick={() => runNow(a)}>Run now</button><button className="ghost" onClick={() => toggle(a)}>{a.active ? 'Pause' : 'Resume'}</button><button className="ghost danger-button" onClick={() => del(a)}>Delete</button></div>}
            </article>
          ))}
          {!list.length && <div className="empty-state">No automations yet. Choose a preset above to get started.</div>}
        </div>
      </section>

      <section className="card">
        <div className="section-heading"><div><p className="eyebrow">Delivery activity</p><h3>Send log</h3></div></div>
        <div className="table-wrap"><table>
          <thead><tr><th>When</th><th>Customer</th><th>Channel</th><th>Status</th><th>Details</th></tr></thead>
          <tbody>{logs.map((l) => (
            <tr key={l._id}><td>{new Date(l.createdAt).toLocaleString()}</td><td>{l.customerId?.name || l.customerId?.email || '—'}</td><td>{l.channel}</td><td><span className="tag">{l.status}</span></td><td className="mute">{l.error || ''}</td></tr>
          ))}{!logs.length && <tr><td colSpan="5" className="mute">No messages sent yet.</td></tr>}</tbody>
        </table></div>
      </section>
    </>
  );
}
