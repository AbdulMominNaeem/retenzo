let token = localStorage.getItem('retenzo_token') || '';
export const setToken = (t) => { token = t || ''; t ? localStorage.setItem('retenzo_token', t) : localStorage.removeItem('retenzo_token'); };
export const hasToken = () => !!token;

export async function api(path, { method = 'GET', body, csv } = {}) {
  const headers = { ...(token && { Authorization: `Bearer ${token}` }) };
  if (csv) headers['Content-Type'] = 'text/csv';
  else if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api${path}`, { method, headers, body: csv ?? (body ? JSON.stringify(body) : undefined) });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
