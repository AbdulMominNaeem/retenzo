// Wires WAHA (WhatsApp), Chatwoot (agent inbox) and n8n (events back to Retenzo) together.
//   WhatsApp <-> WAHA <-> Chatwoot inbox      (WAHA's built-in Chatwoot app)
//   WAHA -> n8n -> POST /api/ingest/whatsapp  (session webhook)
const trim = (url) => url.replace(/\/$/, '');

const config = () => ({
  wahaUrl: trim(process.env.WAHA_BASE_URL || 'http://127.0.0.1:3000'),
  wahaKey: process.env.WAHA_API_KEY,
  session: process.env.WAHA_SESSION || 'default',
  chatwootUrl: trim(process.env.CHATWOOT_BASE_URL || 'http://127.0.0.1:3001'),
  chatwootAccountId: Number(process.env.CHATWOOT_ACCOUNT_ID) || null,
  chatwootInboxId: Number(process.env.CHATWOOT_INBOX_ID) || null,
  // Addresses the containers use to reach each other.
  chatwootInternalUrl: trim(process.env.CHATWOOT_INTERNAL_URL || 'http://chatwoot:3000'),
  wahaInternalUrl: trim(process.env.WAHA_INTERNAL_URL || 'http://waha:3000'),
  n8nWebhookUrl: process.env.N8N_WAHA_WEBHOOK_URL || 'http://n8n:5678/webhook/retenzo-waha',
});

const fail = (status, message) => Object.assign(new Error(message), { status });

async function request(service, url, { timeout = 10000, ...options } = {}) {
  let response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
  } catch (e) {
    throw fail(503, `${service} is not reachable (${e.name === 'TimeoutError' ? 'timed out' : 'connection failed'})`);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = body?.exception?.message || body?.message || body?.error;
    // 502, not the upstream status: a 401 from WAHA/Chatwoot is not a Retenzo login failure.
    throw Object.assign(fail(502, `${service} returned HTTP ${response.status}${detail ? `: ${String(detail).slice(0, 200)}` : ''}`),
      { upstream: response.status });
  }
  return response;
}

function waha(path, options = {}) {
  const { wahaUrl, wahaKey } = config();
  if (!wahaKey) throw fail(503, 'WAHA_API_KEY is not configured in the Retenzo server environment');
  return request('WAHA', `${wahaUrl}${path}`, {
    ...options,
    headers: { 'X-Api-Key': wahaKey, ...(options.body && { 'Content-Type': 'application/json' }) },
  });
}
const wahaJson = async (path, options) => (await waha(path, options)).json();
const sendText = (chatId, text) => waha('/api/sendText', { method: 'POST', body: JSON.stringify({ session: config().session, chatId, text }) });

async function findSession() {
  const { session } = config();
  const sessions = await wahaJson('/api/sessions?all=true');
  return (Array.isArray(sessions) ? sessions : []).find((s) => s.name === session);
}

// WAHA's /start ignores a session it already holds in memory, including a FAILED one, so those need /restart.
async function startSession() {
  const { session } = config();
  const current = await findSession();
  if (!current) await waha('/api/sessions', { method: 'POST', body: JSON.stringify({ name: session, start: false, config: {} }) });
  if (current?.status === 'WORKING') return;
  const action = !current || current.status === 'STOPPED' ? 'start' : 'restart';
  await waha(`/api/sessions/${encodeURIComponent(session)}/${action}`, { method: 'POST', timeout: 30000 });
}

async function status() {
  const { session, n8nWebhookUrl } = config();
  const [current, apps] = await Promise.all([
    findSession(), wahaJson(`/api/apps?session=${encodeURIComponent(session)}`).catch(() => []),
  ]);
  // Only safe fields: session config holds the n8n API key and app config holds the Chatwoot token.
  return {
    session,
    status: current?.status || 'not created',
    phone: current?.me?.id?.split('@')[0] || null,
    chatwootConnected: apps.some((a) => a.app === 'chatwoot' && a.enabled !== false),
    n8nConnected: !!current?.config?.webhooks?.some((w) => w.url === n8nWebhookUrl),
  };
}

async function saveApp(app) {
  const apps = await wahaJson(`/api/apps?session=${encodeURIComponent(app.session)}`);
  const existing = apps.find((a) => a.app === 'chatwoot');
  const id = existing?.id || app.id;
  await waha(existing ? `/api/apps/${encodeURIComponent(id)}` : '/api/apps', {
    method: existing ? 'PUT' : 'POST', body: JSON.stringify({ ...app, id }), timeout: 30000,
  });
  return id;
}

async function connect({ chatwootToken, retenzoApiKey }) {
  const c = config();
  if (!c.chatwootAccountId || !c.chatwootInboxId) throw fail(503, 'CHATWOOT_ACCOUNT_ID and CHATWOOT_INBOX_ID are not configured in the Retenzo server environment');
  const inboxUrl = `${c.chatwootUrl}/api/v1/accounts/${c.chatwootAccountId}/inboxes/${c.chatwootInboxId}`;
  const headers = { api_access_token: chatwootToken, 'Content-Type': 'application/json' };

  const inbox = await request('Chatwoot', inboxUrl, { headers }).then((r) => r.json()).catch((e) => {
    if (e.upstream === 401) throw fail(400, 'Chatwoot rejected this access token. Copy it again from Chatwoot > Profile Settings > Access Token.');
    throw e;
  });
  if (inbox.channel_type !== 'Channel::Api') throw fail(400, `Chatwoot inbox ${c.chatwootInboxId} is not an API inbox`);
  if (!inbox.inbox_identifier) throw fail(400, 'This Chatwoot user must be an administrator');

  let session = await findSession();
  if (!session) {
    await waha('/api/sessions', { method: 'POST', body: JSON.stringify({ name: c.session, start: false, config: {} }) });
    session = { config: {} };
  }

  const appId = await saveApp({
    id: 'app_retenzo_chatwoot', session: c.session, app: 'chatwoot', enabled: true,
    config: {
      url: c.chatwootInternalUrl, accountId: c.chatwootAccountId, accountToken: chatwootToken,
      inboxId: c.chatwootInboxId, inboxIdentifier: inbox.inbox_identifier, locale: 'en-US', linkPreview: 'OFF', templates: {},
      commands: { server: true }, conversations: { sort: 'created_newest', status: null, outgoing: 'message' },
    },
  });

  await request('Chatwoot', inboxUrl, {
    method: 'PATCH', headers,
    body: JSON.stringify({ channel: { webhook_url: `${c.wahaInternalUrl}/webhooks/chatwoot/${encodeURIComponent(c.session)}/${appId}` } }),
  });

  const webhooks = (session.config?.webhooks || []).filter((w) => w.url !== c.n8nWebhookUrl);
  webhooks.push({
    url: c.n8nWebhookUrl, events: ['message'],
    retries: { policy: 'constant', delaySeconds: 2, attempts: 5 },
    customHeaders: [{ name: 'x-api-key', value: retenzoApiKey }],
  });
  await waha(`/api/sessions/${encodeURIComponent(c.session)}`, {
    method: 'PUT', body: JSON.stringify({ config: { ...session.config, webhooks } }), timeout: 30000,
  });
  // Apps attach only when a session starts, so always (re)start. Pairing is kept.
  await waha(`/api/sessions/${encodeURIComponent(c.session)}/restart`, { method: 'POST', timeout: 30000 });
}

// WhatsApp may identify senders by a private "lid" instead of a phone number.
async function phoneFromChatId(chatId) {
  let id = String(chatId || '');
  if (/^\d+@lid$/.test(id)) {
    const found = await wahaJson(`/api/${encodeURIComponent(config().session)}/lids/${encodeURIComponent(id)}`);
    id = String(found?.pn || '');
  }
  const match = /^(\d{6,15})(?::\d+)?@(c\.us|s\.whatsapp\.net)$/.exec(id);
  return match ? `+${match[1]}` : null; // groups, channels and status posts are not customers
}

module.exports = { config, waha, sendText, startSession, status, connect, phoneFromChatId };
