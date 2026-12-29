import { useEffect, useState } from 'react';
import { api } from '../api';
import { Loading, PageHead } from '../ui.jsx';

const TABS = [['', 'All'], ['sent', 'Sent'], ['queued', 'Queued'], ['failed', 'Failed'], ['skipped', 'Skipped']];
const SOURCES = [['', 'All messages'], ['automation', 'Automations'], ['deal', 'Deals'], ['location', 'Location reminders'], ['followup', 'Regular follow-ups'], ['reward', 'Loyalty rewards']];
const REASONS = {
  service_off: 'This feature is not in your plan', channel_disabled: 'This way of sending is switched off',
  unsubscribed: 'Customer unsubscribed', no_consent: 'Customer did not agree to these messages',
  no_destination: 'No email, phone or card notification for this customer', frequency_cap: 'Customer had a message recently',
};
const queued = (status) => status === 'pending' || status === 'sending';
const when = (date) => new Date(date).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' });

export default function Logs() {
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [logs, setLogs] = useState(null);
  const [counts, setCounts] = useState({});
  const [err, setErr] = useState('');

  useEffect(() => {
    let current = true; // ignore the reply for a tab already left
    setLogs(null); setErr('');
    const query = new URLSearchParams({ limit: 100, ...(status && { status }), ...(type && { type }) });
    Promise.all([api(`/automations/logs?${query}`), api(`/automations/logs/counts?${new URLSearchParams(type && { type })}`)])
      .then(([list, totals]) => { if (current) { setLogs(list); setCounts(totals); } })
      .catch((e) => { if (current) { setErr(e.message); setLogs([]); } });
    return () => { current = false; };
  }, [status, type]);

  return (
    <>
      <PageHead title="Logs" sub="Every message and what it came from" />
      <div className="chips" role="group" aria-label="Status">
        {TABS.map(([value, text]) => (
          <button key={value} type="button" aria-pressed={status === value} className={status === value ? 'active' : ''} onClick={() => setStatus(value)}>
            {text}{counts[value || 'all'] !== undefined && ` (${counts[value || 'all']})`}
          </button>
        ))}
      </div>
      <section className="card">
        <label>Show<select value={type} onChange={(e) => setType(e.target.value)}>
          {SOURCES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select></label>
        {err && <p className="notice err">{err}</p>}
        {!logs ? <Loading /> : (
          <ul className="list">
            {logs.map((l) => (
              <li key={l._id} className="item">
                <span className="item-main wrap">
                  <strong>{l.customerId?.name || l.customerId?.email || 'Customer'}</strong>
                  <small>{l.source.label}</small>
                  {l.source.detail && <small>{l.source.detail}</small>}
                  <small>{queued(l.status) ? `Due ${when(l.runAt)}` : when(l.sentAt || l.createdAt)} · {l.channel === 'push' ? 'card notification' : l.channel}</small>
                  {l.error && <small>{REASONS[l.error] || l.error}</small>}
                </span>
                <span className={l.status === 'sent' ? 'tag good' : l.status === 'failed' ? 'tag bad' : queued(l.status) ? 'tag warm' : 'tag'}>{queued(l.status) ? 'queued' : l.status}</span>
              </li>
            ))}
          </ul>
        )}
        {logs && !logs.length && !err && <div className="empty-state">{status || type ? 'Nothing here.' : 'No messages yet.'}</div>}
      </section>
    </>
  );
}
