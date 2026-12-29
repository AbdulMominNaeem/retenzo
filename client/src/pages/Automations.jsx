import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Choice, Icon, PageHead, Sheet, Toast } from '../ui.jsx';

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

  async function turnOn(p) {
    setErr(''); setSaved('');
    try {
      await api('/automations/quick-create', { method: 'POST', body: { preset: p.id, name: p.name, channel: p.channel, template: p.template } });
      setSaved(`${p.name} is on`); load();
    } catch (e) { setErr(e.message); }
  }
  const icons = { welcome: 'cup', birthday: 'gift', vip: 'heart' };
  const close = () => { setSelected(null); setErr(''); };

  return (
    <>
      <PageHead title="Automations" sub="Messages that send themselves" />

      {owner && (
        <section className="card">
          <h3>Start from a ready-made one</h3>
          <ul className="list">
            {presets.map((p) => (
              <li key={p.id} className="item">
                <span className="avatar"><Icon name={icons[p.id] || 'bolt'} /></span>
                <span className="item-main"><strong>{p.name}</strong><small>{triggerLabels[p.trigger.type]}</small></span>
                <button type="button" className="ghost" onClick={() => choosePreset(p)}>Edit</button>
                {list.some((a) => a.name === p.name) ? <span className="tag good">Added</span> : <button type="button" onClick={() => turnOn(p)}>Turn on</button>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <div className="section-heading"><h3>Your automations</h3><span className="count-badge">{list.length}</span></div>
        <ul className="list">
          {list.map((a) => (
            <li key={a._id}>
              <div className="item">
                <span className="item-main"><strong>{a.name}</strong><small>{triggerLabels[a.trigger.type]} · {a.channel === 'push' ? 'card notification' : a.channel}</small></span>
                {owner
                  ? <input type="checkbox" aria-label={`${a.name} is active`} checked={!!a.active} onChange={() => toggle(a)} />
                  : <span className={a.active ? 'tag good' : 'tag'}>{a.active ? 'Active' : 'Paused'}</span>}
              </div>
              {owner && <div className="item-actions"><button className="ghost" onClick={() => runNow(a)}>Run now</button><button className="ghost danger-button" onClick={() => del(a)}>Delete</button></div>}
            </li>
          ))}
        </ul>
        {!list.length && <div className="empty-state">No automations yet.</div>}
      </section>

      <details className="card">
        <summary><h3>Send log</h3></summary>
        <ul className="list">
          {logs.map((l) => (
            <li key={l._id} className="item">
              <span className="item-main"><strong>{l.customerId?.name || l.customerId?.email || 'Customer'}</strong><small>{new Date(l.createdAt).toLocaleString()} · {l.channel}</small>{l.error && <small>{l.error}</small>}</span>
              <span className={l.status === 'sent' ? 'tag good' : l.status === 'failed' ? 'tag bad' : 'tag'}>{l.status}</span>
            </li>
          ))}
        </ul>
        {!logs.length && <div className="empty-state">No messages sent yet.</div>}
      </details>

      <Sheet open={!!selected} onClose={close} title={selected?.name || ''}>
        {selected && (
          <form className="form" onSubmit={quickCreate}>
            {err && <p className="notice err">{err}</p>}
            <label>Automation name<input value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} required /></label>
            <Choice label="Send by" value={custom.channel} onChange={(channel) => setCustom({ ...custom, channel })} options={[
              ['email', 'Email'],
              ['whatsapp', 'WhatsApp', !restaurant.channels?.whatsapp?.enabled],
              ['sms', 'SMS', !restaurant.channels?.sms?.enabled],
              ['push', 'Card notification', restaurant.channels?.push?.enabled === false],
            ]} />
            {custom.channel === 'email' && <label>Subject<input value={custom.subject} onChange={(e) => setCustom({ ...custom, subject: e.target.value })} /></label>}
            <label>Message<textarea value={custom.body} onChange={(e) => setCustom({ ...custom, body: e.target.value })} required /></label>
            <p className="mute">You can use {'{{name}}'}, {'{{restaurant}}'}, {'{{visits}}'}, {'{{spend}}'}, {'{{stamps_left}}'} and {'{{reward}}'}. An unsubscribe link is added for you.</p>
            <button className="big">Turn on</button>
          </form>
        )}
      </Sheet>

      {!selected && <Toast message={err || saved} error={!!err} onClose={() => { setErr(''); setSaved(''); }} />}
    </>
  );
}
