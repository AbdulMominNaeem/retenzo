const { send } = require('../src/channels');

describe('WhatsApp channel providers', () => {
  const originalFetch = global.fetch;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.WHATSAPP_PROVIDER = 'waha';
    process.env.WAHA_BASE_URL = 'http://localhost:3000/';
    process.env.WAHA_API_KEY = 'test-api-key';
    process.env.WAHA_SESSION = 'test-session';
    global.fetch = jest.fn().mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...originalEnv };
  });

  test('sends WhatsApp messages through WAHA with normalized chat ID', async () => {
    await send('whatsapp', {
      to: '+1 (555) 123-4567', text: 'Hello', unsubscribeUrl: 'http://localhost:4000/u/token',
    });

    expect(global.fetch).toHaveBeenCalledWith('http://localhost:3000/api/sendText', expect.objectContaining({
      method: 'POST',
      headers: { 'X-Api-Key': 'test-api-key', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session: 'test-session', chatId: '15551234567@c.us',
        text: 'Hello\n\nOpt out: http://localhost:4000/u/token',
      }),
    }));
  });

  test('reports missing WAHA API key', async () => {
    delete process.env.WAHA_API_KEY;
    await expect(send('whatsapp', { to: '+15551234567', text: 'Hello' }))
      .rejects.toThrow('WAHA_API_KEY is required');
  });

  test('reports WAHA API errors', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503, text: async () => 'offline' });
    await expect(send('whatsapp', { to: '+15551234567', text: 'Hello' }))
      .rejects.toThrow('WAHA 503: offline');
  });
});