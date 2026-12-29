// BASE_URL builds every link sent outside the app, so accept it typed without "https://".
function normalise(value) {
  const url = String(value || '').trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  if (!url || /^https?:\/\//i.test(url)) return url;
  return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(url) ? 'http' : 'https'}://${url}`;
}

module.exports = { normalise };
