'use strict';
// Admin dashboard. All dynamic text is inserted with textContent (user content is untrusted).
const API = '/api/v1';
let token = sessionStorage.getItem('fl_admin_token');
let tab = 'stats';
const $ = (s) => document.querySelector(s);

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}

async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (res.status === 401 && token) { signOut(); throw new Error('Session expired'); }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function signOut() { token = null; sessionStorage.removeItem('fl_admin_token'); show(); }
function show() { $('#login').hidden = !!token; $('#app').hidden = !token; if (token) render(); }

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  $('#loginError').textContent = '';
  try {
    const r = await api('/auth/login', { method: 'POST', body: { email: f.get('email'), password: f.get('password') } });
    if (r.user.role !== 'admin') throw new Error('This account is not an administrator');
    token = r.accessToken; sessionStorage.setItem('fl_admin_token', token); show();
  } catch (err) { $('#loginError').textContent = err.message; }
});
$('#logout').addEventListener('click', signOut);
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => {
  tab = b.dataset.tab;
  document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('active', x === b));
  render();
}));

const fmt = (d) => (d ? new Date(d).toLocaleString() : '');
const toolbar = (...c) => { const t = $('#toolbar'); t.replaceChildren(...c); };
const content = (...c) => $('#content').replaceChildren(...c);
const table = (heads, rows) => rows.length
  ? el('table', {}, el('thead', {}, el('tr', {}, heads.map((h) => el('th', {}, h)))), el('tbody', {}, rows))
  : el('div', { class: 'empty card' }, 'Nothing to show.');
const act = (label, fn, cls = '') => el('button', { class: cls, onclick: async (e) => {
  e.target.disabled = true;
  try { await fn(); } catch (err) { alert(err.message); }
  render();
} }, label);

async function render() {
  try {
    toolbar();
    if (tab === 'stats') return await renderStats();
    if (['all', 'lost', 'found', 'demo'].includes(tab)) return await renderListings(tab);
    if (tab === 'reports') return await renderReports();
    if (tab === 'users') return await renderUsers();
  } catch (err) { content(el('p', { class: 'error' }, err.message)); }
}

async function renderStats() {
  const { stats } = await api('/admin/stats');
  const labels = { users: 'Users', suspended_users: 'Suspended users', lost_total: 'Lost listings', found_total: 'Found listings',
    active_listings: 'Active listings', returned_listings: 'Returned', removed_listings: 'Removed by admin', open_reports: 'Open reports', listings_last_7_days: 'New (7 days)', demo_found: 'Demo found (not counted above)', demo_lost: 'Demo lost (not counted above)' };
  content(el('div', { class: 'grid' }, Object.entries(labels).map(([k, l]) => el('div', { class: 'card stat' }, el('b', {}, stats[k]), el('span', {}, l)))));
}

async function renderListings(kind) {
  const q = el('input', { placeholder: 'Search title or owner email', 'aria-label': 'Search title or owner email' });
  const status = el('select', { 'aria-label': 'Status' }, ...['', 'active', 'returned', 'closed'].map((s) => el('option', { value: s }, s || 'Any status')));
  const wipe = kind === 'demo' ? act('Remove ALL demo listings', async () => {
    if (!confirm('Permanently delete every demo listing and its photo?\n\nReal listings from users are not affected. Demo listings are not added again.')) return;
    const { deleted } = await api('/admin/demo-listings', { method: 'DELETE' });
    alert(`${deleted} demo listing${deleted === 1 ? '' : 's'} removed. Real listings were not touched.`);
  }, 'danger solid') : null;
  let page = 1;
  const prev = el('button', { onclick: () => { page--; load(); } }, 'Previous'); const next = el('button', { onclick: () => { page++; load(); } }, 'Next');
  toolbar(...[q, status, el('button', { class: 'primary', onclick: () => { page = 1; load(); } }, 'Search'), wipe].filter(Boolean));
  async function load() {
    const p = new URLSearchParams({ page });
    if (kind === 'demo') p.set('demo', 'true'); else if (kind !== 'all') p.set('type', kind);
    if (q.value) p.set('q', q.value);
    if (status.value) p.set('status', status.value);
    const { items } = await api('/admin/listings?' + p);
    if (tab !== kind) return;
    prev.disabled = page === 1; next.disabled = items.length < 50;
    content(table(['Item', 'Type', 'Owner', 'Place', 'Status', 'Posted', ''], items.map((l) => el('tr', {},
      el('td', {}, el('div', { class: 'thing' }, l.thumbUrl ? el('img', { src: l.thumbUrl, alt: '', width: 44, height: 44, loading: 'lazy' }) : null,
        el('span', {}, l.title, ' ', l.isDemo ? el('span', { class: 'badge demo' }, 'DEMO') : null, l.removedAt ? el('span', { class: 'badge bad' }, 'removed') : null))),
      el('td', {}, l.type === 'lost' ? 'Lost' : 'Found'),
      el('td', {}, l.isDemo ? '—' : l.ownerEmail),
      el('td', {}, l.location.label || '—'),
      el('td', {}, el('span', { class: 'badge' }, l.status)),
      el('td', {}, fmt(l.createdAt)),
      el('td', {}, el('div', { class: 'actions' }, l.isDemo ? null : [
        l.removedAt ? act('Restore', () => api(`/admin/listings/${l.id}/remove`, { method: 'POST', body: { remove: false } }))
          : act('Remove', async () => { const reason = prompt('Reason for removal (shown to the owner):'); if (reason) await api(`/admin/listings/${l.id}/remove`, { method: 'POST', body: { remove: true, reason } }); }, 'danger'),
        act(l.status === 'active' ? 'Mark returned' : 'Reopen', () => api(`/admin/listings/${l.id}/status`, { method: 'POST', body: { status: l.status === 'active' ? 'returned' : 'active' } })),
        l.status === 'active' ? act('Close', () => api(`/admin/listings/${l.id}/status`, { method: 'POST', body: { status: 'closed' } })) : null],
      act('Delete', async () => { if (confirm(`Delete "${l.title}" and its photo? This cannot be undone.`)) await api('/listings/' + l.id, { method: 'DELETE' }); }, 'danger'))),
    ))), page > 1 || items.length === 50 ? el('div', { class: 'actions pager' }, prev, next) : '');
  }
  await load();
}

async function renderReports() {
  const status = el('select', {}, ...['open', 'resolved', 'dismissed'].map((s) => el('option', { value: s }, s)));
  status.addEventListener('change', load);
  toolbar(status);
  async function load() {
    const { items } = await api('/admin/reports?status=' + status.value);
    content(table(['Target', 'Reason', 'Reported by', 'When', ''], items.map((r) => el('tr', {},
      el('td', {}, el('span', { class: 'badge' }, r.targetType), ' ', r.targetLabel || r.targetId),
      el('td', {}, r.reason), el('td', {}, r.reporterEmail), el('td', {}, fmt(r.createdAt)),
      el('td', {}, r.status === 'open' ? el('div', { class: 'actions' },
        act('Resolve', async () => { const note = prompt('Note (optional):') ?? ''; await api(`/admin/reports/${r.id}/resolve`, { method: 'POST', body: { status: 'resolved', note } }); }, 'primary'),
        act('Dismiss', () => api(`/admin/reports/${r.id}/resolve`, { method: 'POST', body: { status: 'dismissed' } }))) : r.adminNote || ''),
    ))));
  }
  await load();
}

async function renderUsers() {
  const q = el('input', { placeholder: 'Search name or email' });
  toolbar(q, el('button', { class: 'primary', onclick: load }, 'Search'));
  async function load() {
    const { items } = await api('/admin/users?' + new URLSearchParams(q.value ? { q: q.value } : {}));
    content(table(['Name', 'Email', 'Listings', 'Joined', 'Status', ''], items.map((u) => el('tr', {},
      el('td', {}, u.displayName), el('td', {}, u.email), el('td', {}, u.listings), el('td', {}, fmt(u.createdAt)),
      el('td', {}, u.role === 'admin' ? el('span', { class: 'badge' }, 'admin') : u.suspended ? el('span', { class: 'badge bad' }, 'suspended') : 'active'),
      el('td', {}, u.role === 'admin' ? '' : u.suspended
        ? act('Reinstate', () => api(`/admin/users/${u.id}/suspend`, { method: 'POST', body: { suspended: false } }))
        : act('Suspend', async () => { const reason = prompt('Reason for suspension:'); if (reason !== null) await api(`/admin/users/${u.id}/suspend`, { method: 'POST', body: { suspended: true, reason } }); }, 'danger')),
    ))));
  }
  await load();
}

show();
