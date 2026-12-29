// Safepay (Pakistan) hosted checkout. The customer pays on Safepay's page, so no card
// details reach this server, and a payment counts only when Safepay's API says so.
const HOSTS = {
  sandbox: { api: 'https://sandbox.api.getsafepay.com', checkout: 'https://sandbox.api.getsafepay.com/embedded/' },
  production: { api: 'https://api.getsafepay.com', checkout: 'https://getsafepay.com/embedded/' },
};
// Anything other than the word "production" stays in test mode.
const environment = () => (process.env.SAFEPAY_ENV === 'production' ? 'production' : 'sandbox');

// Monthly price of each plan in rupees. A plan without a price is not for sale.
function prices() {
  const entries = ['basic', 'standard', 'pro'].map((plan) => [plan, Number(process.env[`PLAN_PRICE_${plan.toUpperCase()}`])]);
  return Object.fromEntries(entries.filter(([, price]) => price > 0));
}
const enabled = () => !!(process.env.SAFEPAY_API_KEY && process.env.SAFEPAY_SECRET_KEY && Object.keys(prices()).length);

async function call(path, { method = 'GET', body } = {}) {
  const res = await fetch(HOSTS[environment()].api + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-sfpy-merchant-secret': process.env.SAFEPAY_SECRET_KEY },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Safepay answered ${res.status}: ${JSON.stringify(json).slice(0, 300)}`);
  return json.data;
}

// Returns the tracker and the address of Safepay's payment page for it.
async function startCheckout({ amount, reference, returnUrl, cancelUrl }) {
  const data = await call('/order/payments/v3/', {
    method: 'POST',
    body: {
      merchant_api_key: process.env.SAFEPAY_API_KEY, intent: 'CYBERSOURCE', mode: 'payment', currency: 'PKR',
      amount: Math.round(amount * 100), // paisa
      metadata: { source: 'retenzo', order_id: reference },
    },
  });
  const tracker = data?.tracker?.token;
  const tbt = await call('/client/passport/v1/token', { method: 'POST' });
  if (!tracker || typeof tbt !== 'string') throw new Error('Safepay did not return a checkout');
  const query = new URLSearchParams({ environment: environment(), tracker, tbt, source: 'hosted', redirect_url: returnUrl, cancel_url: cancelUrl });
  return { tracker, url: `${HOSTS[environment()].checkout}?${query}` };
}

// True only when Safepay reports this exact amount as paid.
async function isPaid(tracker, amount) {
  const data = await call(`/reporter/api/v1/payments/${encodeURIComponent(tracker)}`);
  const quoted = data?.purchase_totals?.quote_amount;
  return data?.state === 'TRACKER_ENDED' && quoted?.currency === 'PKR' && Number(quoted.amount) === Math.round(amount * 100);
}

module.exports = { enabled, prices, environment, startCheckout, isPaid };
