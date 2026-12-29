import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Icon, PageHead, Sheet, Toast } from '../ui.jsx';

const BLANK = { name: '', type: 'inactive', days: 21, amount: 5000, channel: 'email', delayMinutes: 0, subject: '', body: '' };
const DETAILS = [['name', 'Customer’s name'], ['restaurant', 'Your business name'], ['visits', 'Number of visits'], ['spend', 'Total spent'], ['stamps_left', 'Stamps still needed'], ['reward', 'Your reward']];
const DAYS = [7, 14, 21, 30, 45, 60, 90];
const AMOUNTS = [1000, 2500, 5000, 10000, 25000, 50000];
const DELAYS = [[0, 'Straight away'], [60, '1 hour later'], [180, '3 hours later'], [1440, '1 day later'], [4320, '3 days later']];
const SOURCES = [['', 'All messages'], ['automation', 'Automations'], ['deal', 'Deals'], ['location', 'Location reminders'], ['followup', 'Regular follow-ups'], ['reward', 'Loyalty rewards']];
// Keeps a value chosen elsewhere selectable.
const including = (list, value) => (list.includes(value) ? list : [...list, value].sort((a, b) => a - b));
const formOf = (a) => ({
  ...BLANK, _id: a._id, name: a.name, type: a.trigger.type, days: a.trigger.days || BLANK.days, amount: a.trigger.amount || BLANK.amount,
  channel: a.channel, delayMinutes: a.delayMinutes || 0, subject: a.template.subject || '', body: a.template.body,
});

export default function Automations({ restaurant, owner }) {
  const [list, setList] = useState([]);
  const [presets, setPresets] = useState([]);
  const [logs, setLogs] = useState([]);
  const [kind, setKind] = useState(''); // send log filter
  const [form, setForm] = useState(null); // the automation being written or edited
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState('');

  const load = useCallback(() => {
    api('/automations').then(setList).catch((e) => setErr(e.message));
    api('/automations/presets').then(setPresets).catch(() => {});
    api('/automations/logs?limit=100').then(setLogs).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  const shown = logs.filter((l) => !kind || l.source.type === kind);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const open = (value) => () => { setErr(''); setSaved(''); setForm(value); };

  async function save(e) {
    e.preventDefault(); setErr(''); setSaved('');
    const trigger = { type: form.type, ...(form.type === 'inactive' && { days: form.days }), ...(form.type === 'spend_threshold' && { amount: form.amount }) };
    try {
      await api(form._id ? `/automations/${form._id}` : '/automations', { method: form._id ? 'PATCH' : 'POST', body: {
        name: form.name, trigger, channel: form.channel, delayMinutes: form.delayMinutes, template: { subject: form.subject, body: form.body },
      } });
      setSaved(form._id ? 'Saved' : `${form.name} is now active`);
      setForm(null); load();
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
  const close = () => { setForm(null); setErr(''); };
  const channelOff = (c) => (c === 'push' ? restaurant.channels?.push?.enabled === false : !restaurant.channels?.[c]?.enabled);

  return (
    <>
      <PageHead title="Automations" sub="Messages that send themselves">
        {owner && <button onClick={open(BLANK)}><Icon name="plus" size={18} />Create your own</button>}
      </PageHead>

      {owner && (
        <section className="card">
          <h3>Start from a ready-made one</h3>
          <ul className="list">
            {presets.map((p) => (
              <li key={p.id} className="item">
                <span className="avatar"><Icon name={icons[p.id] || 'bolt'} /></span>
                <span className="item-main"><strong>{p.name}</strong><small>{triggerLabels[p.trigger.type]}</small></span>
                <button type="button" className="ghost" onClick={open({ ...formOf(p), _id: undefined })}>Edit</button>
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
              {owner && <div className="item-actions"><button className="ghost" onClick={open(formOf(a))}>Edit</button><button className="ghost" onClick={() => runNow(a)}>Run now</button><button className="ghost danger-button" onClick={() => del(a)}>Delete</button></div>}
            </li>
          ))}
        </ul>
        {!list.length && <div className="empty-state">No automations yet.</div>}
      </section>

      <details className="card">
        <summary><h3>Send log</h3></summary>
        <label>Show<select value={kind} onChange={(e) => setKind(e.target.value)}>
          {SOURCES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select></label>
        <ul className="list">
          {shown.map((l) => (
            <li key={l._id} className="item">
              <span className="item-main"><strong>{l.customerId?.name || l.customerId?.email || 'Customer'}</strong><small>{l.source.label}</small>{l.source.detail && <small>{l.source.detail}</small>}<small>{new Date(l.createdAt).toLocaleString()} · {l.channel === 'push' ? 'card notification' : l.channel}</small>{l.error && <small>{l.error}</small>}</span>
              <span className={l.status === 'sent' ? 'tag good' : l.status === 'failed' ? 'tag bad' : 'tag'}>{l.status}</span>
            </li>
          ))}
        </ul>
        {!shown.length && <div className="empty-state">{logs.length ? 'No messages of this kind yet.' : 'No messages sent yet.'}</div>}
      </details>

      <Sheet open={!!form} onClose={close} title={form?._id ? 'Edit automation' : 'New automation'}>
        {form && (
          <form className="form" onSubmit={save}>
            {err && <p className="notice err">{err}</p>}
            <label>Automation name<input placeholder="e.g. Weekend offer" value={form.name} onChange={(e) => set('name', e.target.value)} required /></label>
            <label>When to send<select value={form.type} onChange={(e) => set('type', e.target.value)}>
              {Object.entries(triggerLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select></label>
            {form.type === 'inactive' && <label>No visit for<select value={form.days} onChange={(e) => set('days', Number(e.target.value))}>
              {including(DAYS, form.days).map((d) => <option key={d} value={d}>{d} days</option>)}
            </select></label>}
            {form.type === 'spend_threshold' && <label>Spent at least<select value={form.amount} onChange={(e) => set('amount', Number(e.target.value))}>
              {including(AMOUNTS, form.amount).map((n) => <option key={n} value={n}>Rs {n.toLocaleString('en-PK')}</option>)}
            </select></label>}
            <label>Send by<select value={form.channel} onChange={(e) => set('channel', e.target.value)}>
              {[['email', 'Email'], ['whatsapp', 'WhatsApp'], ['sms', 'SMS'], ['push', 'Card notification']].map(([value, text]) => (
                <option key={value} value={value} disabled={channelOff(value) && form.channel !== value}>{text}{channelOff(value) ? ' (not switched on)' : ''}</option>
              ))}
            </select></label>
            <label>Delay<select value={form.delayMinutes} onChange={(e) => set('delayMinutes', Number(e.target.value))}>
              {including(DELAYS.map(([v]) => v), form.delayMinutes).map((v) => <option key={v} value={v}>{DELAYS.find(([d]) => d === v)?.[1] || `${v} minutes later`}</option>)}
            </select></label>
            {(form.channel === 'email' || form.channel === 'push') && <label>{form.channel === 'email' ? 'Subject' : 'Title'}<input value={form.subject} onChange={(e) => set('subject', e.target.value)} /></label>}
            <label>Message<textarea value={form.body} onChange={(e) => set('body', e.target.value)} required /></label>
            <label>Add a detail to the message<select value="" onChange={(e) => e.target.value && set('body', `${form.body}${form.body && !form.body.endsWith(' ') ? ' ' : ''}{{${e.target.value}}}`)}>
              <option value="">Choose…</option>
              {DETAILS.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
            </select></label>
            <button className="big">{form._id ? 'Save changes' : 'Turn on'}</button>
          </form>
        )}
      </Sheet>

      {!form && <Toast message={err || saved} error={!!err} onClose={() => { setErr(''); setSaved(''); }} />}
    </>
  );
}
