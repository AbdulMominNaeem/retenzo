// Turns a street address into map coordinates and back, using OpenStreetMap's free service.
// Only used when an owner sets the shop location, which stays within its usage limits.
const BASE = 'https://nominatim.openstreetmap.org';

async function ask(path, params) {
  const res = await fetch(`${BASE}/${path}?${new URLSearchParams({ format: 'jsonv2', ...params })}`, {
    headers: { 'User-Agent': 'Retenzo/1.0' }, signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Map service answered ${res.status}`);
  return res.json();
}

const place = (p) => (p?.lat ? { lat: Number(p.lat), lng: Number(p.lon), address: p.display_name } : null);

const find = async (address) => place((await ask('search', { q: address, limit: '1' }))[0]);
const describe = async (lat, lng) => (await ask('reverse', { lat, lon: lng })).display_name || '';

module.exports = { find, describe };
