// Apple Wallet and Google Wallet passes. Each stays switched off until its credentials are set.
// The pass is what gives a real lock-screen location reminder: web pages cannot watch location in the background.
const fs = require('node:fs');
const http2 = require('node:http2');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const Restaurant = require('../models/Restaurant');
const PassRegistration = require('../models/PassRegistration');

const baseUrl = () => (process.env.BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
const hasLocation = (r) => Number.isFinite(r.location?.lat) && Number.isFinite(r.location?.lng);
const nearMessage = (r) => r.location?.message || `You are near ${r.name}. Your card is ready.`;
const barcodeValue = (c) => `RZ:${c.card.token}`;

const appleEnabled = () => ['APPLE_PASS_TYPE_ID', 'APPLE_TEAM_ID', 'APPLE_WWDR_PATH', 'APPLE_SIGNER_CERT_PATH', 'APPLE_SIGNER_KEY_PATH']
  .every((k) => process.env[k]);
const googleEnabled = () => !!(process.env.GOOGLE_WALLET_ISSUER_ID && process.env.GOOGLE_WALLET_KEY_PATH);

// ---------- Apple ----------
const serialFor = (r, c) => `${r._id}.${c._id}`;
const appleAuthToken = (serial) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`pass:${serial}`).digest('hex');
const appleCerts = () => ({
  wwdr: fs.readFileSync(process.env.APPLE_WWDR_PATH),
  signerCert: fs.readFileSync(process.env.APPLE_SIGNER_CERT_PATH),
  signerKey: fs.readFileSync(process.env.APPLE_SIGNER_KEY_PATH),
  signerKeyPassphrase: process.env.APPLE_SIGNER_KEY_PASSPHRASE || undefined,
});

function applePassJson(r, c) {
  const serial = serialFor(r, c);
  const barcode = { format: 'PKBarcodeFormatQR', message: barcodeValue(c), messageEncoding: 'iso-8859-1', altText: c.card.code };
  const hex = r.loyalty.color.slice(1);
  return {
    formatVersion: 1,
    passTypeIdentifier: process.env.APPLE_PASS_TYPE_ID,
    teamIdentifier: process.env.APPLE_TEAM_ID,
    serialNumber: serial,
    organizationName: r.name,
    description: `${r.name} loyalty card`,
    logoText: r.name,
    backgroundColor: `rgb(${[0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`,
    foregroundColor: 'rgb(255, 255, 255)',
    labelColor: 'rgb(220, 225, 235)',
    // Apple only accepts https for automatic pass updates.
    ...(baseUrl().startsWith('https://') && { webServiceURL: `${baseUrl()}/api/wallet/apple`, authenticationToken: appleAuthToken(serial) }),
    ...(hasLocation(r) && {
      locations: [{ latitude: r.location.lat, longitude: r.location.lng, relevantText: nearMessage(r) }],
      maxDistance: r.location.radiusM,
    }),
    barcodes: [barcode],
    storeCard: {
      headerFields: [{ key: 'stamps', label: 'STAMPS', value: `${c.card.stamps} / ${r.loyalty.stampsRequired}`, changeMessage: 'Stamps: %@' }],
      secondaryFields: [{ key: 'reward', label: 'REWARD', value: r.loyalty.reward }],
      auxiliaryFields: [{ key: 'ready', label: 'READY TO CLAIM', value: c.card.rewards, changeMessage: 'Rewards ready: %@' }],
      backFields: [{ key: 'name', label: 'Name', value: c.name || '' }, { key: 'code', label: 'Card code', value: c.card.code }],
    },
  };
}

// 29x29 plain square, used when the shop has not uploaded a logo.
const FALLBACK_ICON = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAB0AAAAdCAIAAADZ8fBYAAAAJ0lEQVR4nGOUV7JioCZgoqppo+aOmjtq7qi5o+aOmjtq7qi5Q9hcAGbGAPPNw1WDAAAAAElFTkSuQmCC', 'base64');

async function applePass(restaurant, customer) {
  const { PKPass } = require('passkit-generator');
  const withLogo = await Restaurant.findById(restaurant._id).select('+logo');
  const image = withLogo.logo ? Buffer.from(withLogo.logo.split(',')[1], 'base64') : FALLBACK_ICON;
  const files = { 'pass.json': Buffer.from(JSON.stringify(applePassJson(restaurant, customer))), 'icon.png': image, 'icon@2x.png': image };
  if (withLogo.logo) Object.assign(files, { 'logo.png': image, 'logo@2x.png': image });
  return new PKPass(files, appleCerts()).getAsBuffer();
}

// An empty push tells the iPhone to fetch the new version of the pass.
async function pushApple(serial) {
  const devices = await PassRegistration.find({ serial });
  if (!devices.length) return;
  const { signerCert: cert, signerKey: key, signerKeyPassphrase: passphrase } = appleCerts();
  const session = http2.connect('https://api.push.apple.com', { cert, key, passphrase });
  session.on('error', (e) => console.error('apns', e.message));
  await Promise.all(devices.map((d) => new Promise((resolve) => {
    const req = session.request({ ':method': 'POST', ':path': `/3/device/${encodeURIComponent(d.pushToken)}`, 'apns-topic': process.env.APPLE_PASS_TYPE_ID });
    req.on('response', (h) => { if (h[':status'] === 410) PassRegistration.deleteOne({ _id: d._id }).catch(() => {}); });
    req.on('error', () => resolve());
    req.on('close', resolve);
    req.setTimeout(10000, () => req.close());
    req.resume();
    req.end('{}');
  })));
  session.close();
}

// ---------- Google ----------
const googleKey = () => JSON.parse(fs.readFileSync(process.env.GOOGLE_WALLET_KEY_PATH, 'utf8'));
const googleIds = (r, c) => {
  const issuer = process.env.GOOGLE_WALLET_ISSUER_ID;
  return { classId: `${issuer}.shop_${r._id}`, objectId: `${issuer}.card_${c._id}` };
};
const merchantLocations = (r) => (hasLocation(r) ? [{ latitude: r.location.lat, longitude: r.location.lng }] : []);

function googleObject(r, c) {
  const { classId, objectId } = googleIds(r, c);
  return {
    id: objectId, classId, state: 'ACTIVE',
    accountId: c.card.code, accountName: c.name || c.card.code,
    loyaltyPoints: { label: 'Stamps', balance: { string: `${c.card.stamps}/${r.loyalty.stampsRequired}` } },
    secondaryLoyaltyPoints: { label: 'Rewards ready', balance: { int: c.card.rewards } },
    textModulesData: [{ id: 'reward', header: 'Reward', body: r.loyalty.reward }],
    barcode: { type: 'QR_CODE', value: barcodeValue(c), alternateText: c.card.code },
    merchantLocations: merchantLocations(r),
  };
}

// "Add to Google Wallet" link. Google needs a public https logo URL.
function googleSaveUrl(r, c) {
  if (!googleEnabled()) return null;
  const key = googleKey();
  const loyaltyClass = {
    id: googleIds(r, c).classId, issuerName: r.name, programName: `${r.name} loyalty card`,
    programLogo: { sourceUri: { uri: `${baseUrl()}/api/public/${r.slug}/logo.png` } },
    hexBackgroundColor: r.loyalty.color, reviewStatus: 'UNDER_REVIEW', merchantLocations: merchantLocations(r),
  };
  const token = jwt.sign({
    iss: key.client_email, aud: 'google', typ: 'savetowallet', origins: [baseUrl()],
    payload: { loyaltyClasses: [loyaltyClass], loyaltyObjects: [googleObject(r, c)] },
  }, key.private_key, { algorithm: 'RS256' });
  return `https://pay.google.com/gp/v/save/${token}`;
}

async function patchGoogle(r, c) {
  const key = googleKey();
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt.sign({
    iss: key.client_email, scope: 'https://www.googleapis.com/auth/wallet_object.issuer',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }, key.private_key, { algorithm: 'RS256' });
  const auth = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!auth.ok) throw new Error(`Google auth ${auth.status}`);
  const { access_token: access } = await auth.json();
  const res = await fetch(`https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${googleIds(r, c).objectId}`, {
    method: 'PATCH', headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(googleObject(r, c)),
  });
  if (!res.ok && res.status !== 404) throw new Error(`Google Wallet ${res.status}`); // 404: never added
}

// Refresh saved passes after a change. Fire and forget: a wallet outage must never block the counter.
function sync(restaurant, customer) {
  if (!customer.card?.token) return;
  const log = (e) => console.error('wallet sync', e.message);
  if (appleEnabled()) pushApple(serialFor(restaurant, customer)).catch(log);
  if (googleEnabled()) patchGoogle(restaurant, customer).catch(log);
}

module.exports = { appleEnabled, googleEnabled, applePass, applePassJson, appleAuthToken, serialFor, googleSaveUrl, sync };
