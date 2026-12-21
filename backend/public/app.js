'use strict';
// Found & Lost website. Talks to the same REST API as the Android app.
// All dynamic text is inserted with textContent (user content is untrusted).
const API = '/api/v1';
const CATS = [['mobile_phones','Mobile phones'],['wallets','Wallets'],['bags','Bags'],['documents','Documents'],['keys','Keys'],['jewelry','Jewelry'],['money','Money'],['vehicles','Vehicles'],['pets','Pets'],['other','Other']];
const catLabel = (k) => (CATS.find((c) => c[0] === k) || [0, 'Other'])[1];
const $ = (s) => document.querySelector(s);
// DOM replaceChildren/append do not accept arrays or null: flatten them so views can be built declaratively.
for (const m of ['replaceChildren', 'append']) {
  const orig = Element.prototype[m];
  Element.prototype[m] = function (...kids) { return orig.apply(this, kids.flat(Infinity).filter((k) => k != null && k !== false)); };
}
const store = {
  get access() { return localStorage.getItem('fl_access'); }, get refresh() { return localStorage.getItem('fl_refresh'); },
  set(a, r) { localStorage.setItem('fl_access', a); localStorage.setItem('fl_refresh', r); },
  clear() { localStorage.removeItem('fl_access'); localStorage.removeItem('fl_refresh'); localStorage.removeItem('fl_user'); },
  get user() { try { return JSON.parse(localStorage.getItem('fl_user')); } catch { return null; } },
  set user(u) { localStorage.setItem('fl_user', JSON.stringify(u)); },
  get from() { try { return JSON.parse(localStorage.getItem('fl_from')); } catch { return null; } },
  set from(l) { l ? localStorage.setItem('fl_from', JSON.stringify(l)) : localStorage.removeItem('fl_from'); },
};

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500); }

let refreshing = null;
async function refreshTokens() {
  refreshing ||= (async () => {
    try {
      const r = await fetch(API + '/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: store.refresh }) });
      if (!r.ok) return false;
      const j = await r.json(); store.set(j.accessToken, j.refreshToken); store.user = j.user; return true;
    } catch { return false; } finally { setTimeout(() => (refreshing = null), 0); }
  })();
  return refreshing;
}
async function api(path, { method = 'GET', body, form, retry = true } = {}) {
  const headers = {};
  if (store.access) headers.Authorization = 'Bearer ' + store.access;
  if (body) headers['Content-Type'] = 'application/json';
  let res;
  try { res = await fetch(API + path, { method, headers, body: form || (body ? JSON.stringify(body) : undefined) }); }
  catch { throw new Error('Cannot reach the server. Check your internet connection.'); }
  if (res.status === 401 && retry && store.refresh && (await refreshTokens())) return api(path, { method, body, form, retry: false });
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (res.status === 401 && store.refresh) { store.clear(); updateChrome(); }
  if (!res.ok) { const e = new Error(data.error || `Request failed (${res.status})`); e.status = res.status; throw e; }
  return data;
}
const qs = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v != null && v !== '') p.set(k, v); const s = p.toString(); return s ? '?' + s : ''; };
const loggedIn = () => !!store.access && !!store.user;
const ago = (d) => { const m = Math.floor((Date.now() - new Date(d)) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + ' h ago' : m < 10080 ? Math.floor(m / 1440) + ' d ago' : new Date(d).toLocaleDateString(); };
const distText = (km) => km == null ? null : km < 1 ? '< 1 km away' : '≈ ' + (km < 10 ? km.toFixed(1) : Math.round(km)) + ' km away';

// ---- chrome -----------------------------------------------------------------
function updateChrome() {
  $('#bell').hidden = !loggedIn();
  $('#acct').setAttribute('aria-label', loggedIn() ? 'My account' : 'Log in');
  $('#acct').textContent = loggedIn() ? '👤' : '👤';
}
let pollTimer;
async function pollNotifications() {
  clearTimeout(pollTimer);
  if (!loggedIn()) return;
  try { const j = await api('/notifications'); const b = $('#bellCount'); b.hidden = !j.unread; b.textContent = j.unread; } catch {}
  pollTimer = setTimeout(pollNotifications, 60000);
}
function setDrawer(open) { $('#drawer').hidden = !open; $('#scrim').hidden = !open; $('#menuBtn').setAttribute('aria-expanded', open); }
$('#menuBtn').addEventListener('click', () => setDrawer($('#drawer').hidden));
$('#scrim').addEventListener('click', () => setDrawer(false));
$('#drawer').addEventListener('click', () => setDrawer(false));

// ---- router -------------------------------------------------------------------
const routes = [];
const route = (re, fn) => routes.push([re, fn]);
async function render() {
  setDrawer(false);
  const hash = location.hash.slice(1) || '/found';
  const [path] = hash.split('?');
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) {
      document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', path === '/' + a.dataset.nav));
      $('#fab').hidden = !/^\/(found|lost)$/.test(path);
      const v = $('#view'); v.replaceChildren(el('div', { class: 'center muted' }, 'Loading…'));
      try { await fn(v, ...m.slice(1)); } catch (e) { v.replaceChildren(el('div', { class: 'center' }, el('p', { class: 'error' }, e.message), el('button', { class: 'btn', onclick: render }, 'Try again'))); }
      window.scrollTo(0, 0);
      return;
    }
  }
  location.hash = '#/found';
}
window.addEventListener('hashchange', render);
const go = (h) => { location.hash = h; };
function needLogin(msg) { sessionStorage.setItem('fl_after', location.hash); sessionStorage.setItem('fl_msg', msg || ''); go('#/login'); }

// ---- listing card -------------------------------------------------------------
function card(l, { status = false } = {}) {
  const d = distText(l.distanceKm);
  return el('a', { class: 'card item', href: '#/item/' + l.id },
    l.thumbUrl ? el('img', { class: 'thumb', src: l.thumbUrl, alt: '', loading: 'lazy', width: 76, height: 76 }) : el('div', { class: 'thumb' }, '🖼'),
    el('div', { class: 'body' },
      el('div', { class: 't' }, l.title),
      el('div', { class: 'meta' }, '📍 ' + (l.location.label || 'Location not specified')),
      l.description ? el('div', { class: 'd' }, l.description) : null,
      el('div', { class: 'meta' }, d ? el('span', { class: 'dist' }, d) : null, d ? ' · ' : '', status && l.status !== 'active' ? l.status + ' · ' : '', ago(l.createdAt))));
}

// ---- lists --------------------------------------------------------------------
route(/^\/(found|lost)$/, async (v, type) => {
  v.replaceChildren();
  const state = { page: 1, total: 0, items: 0, loading: false, q: '', category: '' };
  const list = el('div', { class: 'list' });
  const more = el('button', { class: 'btn block', hidden: true }, 'Load more');
  const search = el('input', { type: 'search', placeholder: 'Search item, place or district', 'aria-label': 'Search' });
  const cat = el('select', { 'aria-label': 'Category' }, el('option', { value: '' }, 'All categories'), CATS.map(([k, l]) => el('option', { value: k }, l)));
  const from = store.from;
  const loc = el('button', { class: 'chip', onclick: () => pickLocation((l) => { store.from = l; render(); }, { title: 'Browse near…' }) }, from ? '📍 Near: ' + from.name : '📍 Set browsing location');
  v.append(el('h1', {}, type === 'found' ? 'Found Item' : 'Lost Item'),
    el('div', { class: 'toolbar' }, el('div', { class: 'grow', style: 'flex:1;min-width:200px' }, search), cat),
    el('div', { class: 'toolbar' }, loc, from ? el('button', { class: 'chip plain', onclick: () => { store.from = null; render(); } }, 'Clear') : null),
    list, more);
  async function load(reset) {
    if (state.loading) return; state.loading = true;
    if (reset) { state.page = 1; state.items = 0; list.replaceChildren(); }
    try {
      const j = await api('/listings' + qs({ type, q: state.q, category: state.category, from: from?.id, page: state.page, pageSize: 20 }));
      j.items.forEach((l) => list.append(card(l))); state.items += j.items.length; state.total = j.total; state.page++;
      if (!state.items) list.append(el('div', { class: 'center muted' }, 'No items found yet.'));
      more.hidden = state.items >= state.total;
    } catch (e) { list.append(el('p', { class: 'error center' }, e.message)); } finally { state.loading = false; }
  }
  let t; search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { state.q = search.value.trim(); load(true); }, 400); });
  cat.addEventListener('change', () => { state.category = cat.value; load(true); });
  more.addEventListener('click', () => load(false));
  await load(true);
});

// ---- location picker (no GPS) -------------------------------------------------------
function pickLocation(done, { title, allowCustom = false } = {}) {
  const v = $('#view'); const prev = v.cloneNode(true);
  const trail = []; const box = el('div'); const s = el('input', { type: 'search', placeholder: 'Search a place, municipality or district' });
  const finish = (c) => { done(c); };
  const choose = (l, path) => finish({ location: { id: l.id, kind: l.kind, name: l.name, label: path || l.path || l.name } });
  async function showChildren() {
    box.replaceChildren(el('div', { class: 'center muted' }, 'Loading…'));
    const j = await api('/locations' + qs({ parentId: trail.at(-1)?.id }));
    box.replaceChildren(
      trail.length ? el('div', { class: 'opt', onclick: () => choose(trail.at(-1), trail.map((t) => t.name).reverse().join(', ')) }, '✔ Use ' + trail.at(-1).name) : null,
      trail.length ? el('div', { class: 'opt', onclick: () => { trail.pop(); showChildren(); } }, '← Back') : null,
      j.items.map((l) => el('div', { class: 'opt', onclick: () => (l.kind === 'place' ? choose(l, [l.name, ...trail.map((t) => t.name).reverse()].join(', ')) : (trail.push(l), showChildren())) }, l.name, el('span', { class: 'muted' }, ' · ' + l.kind))));
  }
  let t; s.addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => {
    const q = s.value.trim(); if (q.length < 2) return showChildren();
    const j = await api('/locations' + qs({ search: q }));
    box.replaceChildren(j.items.map((l) => el('div', { class: 'opt', onclick: () => choose(l) }, el('div', {}, el('div', {}, l.name), el('div', { class: 'muted' }, l.path || l.kind)))), j.items.length ? null : el('div', { class: 'center muted' }, 'No matching places.'));
  }, 300); });
  v.replaceChildren(el('h1', {}, title || 'Choose a place'), s, box,
    allowCustom ? el('button', { class: 'btn block', onclick: () => { const n = prompt('Type a place name (e.g. near the blue tea shop, Dillibazar)', s.value.trim()); if (n && n.trim()) finish({ customPlace: n.trim().slice(0, 120) }); } }, "Can't find it? Type a place name") : null,
    el('button', { class: 'btn block', onclick: () => finish(null) }, 'Cancel'));
  showChildren().catch((e) => toast(e.message));
  void prev;
}

// ---- detail --------------------------------------------------------------------------
route(/^\/item\/([0-9a-f-]{36})$/, async (v, id) => {
  const from = store.from;
  const { listing: l } = await api('/listings/' + id + qs({ from: from?.id }));
  const row = (a, b) => b ? el('div', { class: 'row' }, el('span', {}, a), el('span', {}, b)) : null;
  const c = l.contact, loc = l.location;
  v.replaceChildren(
    l.imageUrl ? el('img', { class: 'hero', src: l.imageUrl, alt: l.title }) : null,
    el('div', { style: 'margin:12px 0 4px' }, el('span', { class: 'chip' }, l.type.toUpperCase()), ' ', el('span', { class: 'chip plain' }, catLabel(l.category)), l.status !== 'active' ? [' ', el('span', { class: 'chip plain' }, l.status.toUpperCase())] : null),
    el('h1', {}, l.title),
    l.removedReason ? el('p', { class: 'error' }, 'Removed by moderator: ' + l.removedReason) : null,
    el('p', {}, l.description || 'No description provided.'),
    el('div', { class: 'card' },
      row(l.type === 'lost' ? 'Date lost' : 'Date found', l.eventDate && new Date(l.eventDate + 'T00:00').toLocaleDateString(undefined, { dateStyle: 'long' })),
      row('Province', loc.province), row('District', loc.district), row('Municipality', loc.municipality),
      row('Specific place', [loc.place, loc.customPlace].filter(Boolean).join(' · ')), row('Location', loc.label ? null : 'Not specified'),
      row('Approximate distance', distText(l.distanceKm)), row('Posted by', l.posterName + ' · ' + ago(l.createdAt))),
    l.isOwner ? ownerPanel(l) : l.status === 'active' ? contactPanel(l) : el('p', { class: 'muted' }, 'This item is no longer active.'),
    !l.isOwner ? el('p', {}, el('button', { class: 'chip plain', onclick: () => report(l) }, '⚑ Report this listing')) : null);
  void c;
  if (l.isOwner && l.status === 'active') {
    const m = await api(`/listings/${l.id}/matches`).catch(() => ({ items: [] }));
    if (m.items.length) v.append(el('h1', {}, 'Possible matches'), el('p', { class: 'muted' }, 'These are only suggestions. Always check before sharing details or returning an item.'), el('div', { class: 'list' }, m.items.map((x) => card(x))));
  }
});
function contactPanel(l) {
  const c = l.contact;
  return el('div', { style: 'margin-top:12px' },
    c.canCall ? el('a', { class: 'btn primary block', href: 'tel:' + c.phone.replace(/[^+\d]/g, '') }, '📞 Call ' + c.phone) : null,
    c.canMessage ? el('button', { class: 'btn block' + (c.canCall ? '' : ' primary'), onclick: () => (loggedIn() ? startChat(l) : needLogin('Log in to send a private message.')) }, '💬 Send private message') : null,
    !c.canCall && !c.canMessage ? el('p', { class: 'muted' }, 'The poster has not made any contact option available.') : null);
}
function startChat(l) { go('#/chat/new/' + l.id); }
function ownerPanel(l) {
  const act = (label, fn, cls = '') => el('button', { class: 'btn ' + cls, onclick: async (e) => { e.target.disabled = true; try { await fn(); } catch (er) { toast(er.message); } render(); } }, label);
  const st = (s, msg) => async () => { await api(`/listings/${l.id}/status`, { method: 'POST', body: { status: s } }); toast(msg); };
  return el('div', { style: 'margin-top:16px' }, el('h2', {}, 'Manage your listing'),
    l.status === 'active' ? act('✔ Mark as returned', st('returned', 'Marked as returned.'), 'primary block') : null,
    el('div', { class: 'toolbar', style: 'margin-top:8px' },
      el('a', { class: 'btn', href: '#/edit/' + l.id }, '✎ Edit'),
      l.status === 'active' ? act('Close', st('closed', 'Listing closed.')) : act('Reopen', st('active', 'Listing reopened.')),
      act('Delete', async () => { if (!confirm('Delete this listing? This cannot be undone.')) throw new Error('Cancelled'); await api('/listings/' + l.id, { method: 'DELETE' }); go('#/account'); }, 'danger')));
}
async function report(l) {
  if (!loggedIn()) return needLogin('Log in to report a listing.');
  const reason = prompt('What is wrong with this listing?'); if (!reason || reason.trim().length < 3) return;
  try { await api(`/listings/${l.id}/report`, { method: 'POST', body: { reason: reason.trim() } }); toast('Thanks, we will review it.'); } catch (e) { toast(e.message); }
}

// ---- post / edit -----------------------------------------------------------------------
async function downscale(file) { // keeps uploads well under the 4 MB limit
  if (file.size < 1_500_000 && file.type !== 'image/png') return file;
  try {
    const bmp = await createImageBitmap(file); const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const cv = el('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
    return blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}
async function postForm(v, type, existing) {
  if (!loggedIn()) return needLogin('Log in or create an account to post an item.');
  const e = existing; const lost = type === 'lost';
  let picked = null; // { location | customPlace } when the user changed it
  const f = {
    title: el('input', { required: true, maxlength: 120, placeholder: 'e.g. Black leather wallet', value: e?.title || '' }),
    category: el('select', {}, CATS.map(([k, l]) => el('option', { value: k, selected: (e?.category || 'other') === k }, l))),
    desc: el('textarea', { maxlength: 2000, placeholder: 'Colour, brand, marks, what was inside…' }),
    date: el('input', { type: 'date', max: new Date().toISOString().slice(0, 10), value: e?.eventDate || '' }),
    phone: el('input', { type: 'tel', placeholder: '98XXXXXXXX', value: e?.contact.phone || '' }),
    photo: el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' }),
  };
  f.desc.value = e?.description || '';
  const err = el('p', { class: 'error' }); const prev = el('div');
  if (e?.thumbUrl) prev.append(el('img', { class: 'preview', src: e.thumbUrl, alt: '' }));
  f.photo.addEventListener('change', () => { prev.replaceChildren(); if (f.photo.files[0]) prev.append(el('img', { class: 'preview', src: URL.createObjectURL(f.photo.files[0]), alt: '' })); });
  const locText = el('span', {}, e?.location.label || 'Not set (optional)');
  const showPhone = el('input', { type: 'checkbox', checked: e?.contact.showPhone ?? true, style: 'width:auto' });
  const phoneBox = el('div'); const radios = ['message', 'phone', 'both'].map((p) => el('input', { type: 'radio', name: 'pref', value: p, checked: (e?.contact.preference || 'message') === p }));
  const pref = () => radios.find((r) => r.checked).value;
  const syncPhone = () => { const p = pref(); phoneBox.hidden = p === 'message'; showPhoneRow.hidden = p !== 'both'; };
  const showPhoneRow = el('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--ink)' }, showPhone, 'Show my number publicly (if off, people can only message you)');
  phoneBox.append(el('label', {}, 'Phone number *'), f.phone, showPhoneRow);
  radios.forEach((r) => r.addEventListener('change', syncPhone));
  const submit = el('button', { class: 'btn primary block', type: 'submit' }, e ? 'Save changes' : 'Post');
  const form = el('form', { novalidate: true },
    el('label', {}, 'Item name *'), f.title,
    el('label', {}, 'Photo (optional)'), f.photo, prev,
    el('label', {}, 'Category'), f.category, el('label', {}, 'Description (optional)'), f.desc,
    el('label', {}, lost ? 'Where did you lose it? (optional)' : 'Where did you find it? (optional)'),
    el('div', { class: 'toolbar' }, el('button', { type: 'button', class: 'btn', onclick: () => pickLocation((c) => { if (c) picked = c; locText.textContent = c?.location?.label || c?.customPlace || locText.textContent; renderForm(); }, { title: lost ? 'Where did you lose it?' : 'Where did you find it?', allowCustom: true }) }, '📍 Choose place'), locText),
    el('label', {}, lost ? 'Date lost (optional)' : 'Date found (optional)'), f.date,
    el('label', {}, 'How should people contact you?'),
    el('div', { class: 'seg' }, ['message', 'phone', 'both'].map((p, i) => el('label', {}, radios[i], el('span', {}, p[0].toUpperCase() + p.slice(1))))),
    phoneBox, err, submit);
  syncPhone();
  function renderForm() { v.replaceChildren(el('h1', {}, e ? 'Edit listing' : lost ? 'Report Lost Item' : 'Report Found Item'), form); }
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault(); err.textContent = '';
    if (f.title.value.trim().length < 2) return (err.textContent = 'Please enter the item name.');
    const p = pref();
    if (p !== 'message' && !/^\+?[0-9][0-9\s-]{6,16}$/.test(f.phone.value.trim())) return (err.textContent = 'Enter a valid phone number.');
    const fd = new FormData();
    if (!e) fd.set('type', type);
    fd.set('title', f.title.value.trim()); fd.set('category', f.category.value); fd.set('description', f.desc.value.trim());
    fd.set('eventDate', f.date.value); fd.set('contactPreference', p);
    fd.set('phone', p === 'message' ? '' : f.phone.value.trim()); fd.set('showPhone', String(p === 'phone' || (p === 'both' && showPhone.checked)));
    if (!e || picked) { fd.set('locationId', picked?.location?.id ?? ''); fd.set('customPlace', picked?.customPlace ?? ''); }
    if (f.photo.files[0]) fd.set('image', await downscale(f.photo.files[0]));
    submit.disabled = true;
    try {
      const j = await api(e ? '/listings/' + e.id : '/listings', { method: e ? 'PATCH' : 'POST', form: fd });
      toast(e ? 'Saved.' : 'Your listing is live.'); go('#/item/' + j.listing.id);
    } catch (er) { err.textContent = er.message; submit.disabled = false; }
  });
  renderForm();
}
route(/^\/post$/, async (v) => {
  v.replaceChildren(el('h1', {}, 'Post an item'), el('div', { class: 'list' },
    el('a', { class: 'card item', href: '#/post/lost' }, el('div', { class: 'thumb' }, '🔍'), el('div', { class: 'body' }, el('div', { class: 't' }, 'Report Lost Item'), el('div', { class: 'meta' }, 'I lost something'))),
    el('a', { class: 'card item', href: '#/post/found' }, el('div', { class: 'thumb' }, '📦'), el('div', { class: 'body' }, el('div', { class: 't' }, 'Report Found Item'), el('div', { class: 'meta' }, 'I found something')))));
});
route(/^\/post\/(lost|found)$/, (v, t) => postForm(v, t));
route(/^\/edit\/([0-9a-f-]{36})$/, async (v, id) => { if (!loggedIn()) return needLogin(); const { listing } = await api('/listings/' + id); await postForm(v, listing.type, listing); });

// ---- auth ------------------------------------------------------------------------------
route(/^\/login$/, async (v) => {
  let reg = false; const err = el('p', { class: 'error' });
  const msg = sessionStorage.getItem('fl_msg');
  function draw() {
    const name = el('input', { autocomplete: 'name', placeholder: 'Your name' }), email = el('input', { type: 'email', autocomplete: 'email', required: true }), pw = el('input', { type: 'password', autocomplete: reg ? 'new-password' : 'current-password', required: true }), ph = el('input', { type: 'tel', placeholder: 'Optional' });
    const b = el('button', { class: 'btn primary block', type: 'submit' }, reg ? 'Create account' : 'Log in');
    const form = el('form', { novalidate: true }, reg ? [el('label', {}, 'Your name'), name] : null, el('label', {}, 'Email'), email, el('label', {}, 'Password' + (reg ? ' (at least 8 characters)' : '')), pw, reg ? [el('label', {}, 'Phone (optional, only shown if you choose)'), ph] : null, err, b);
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.textContent = ''; b.disabled = true;
      try {
        const body = { email: email.value.trim(), password: pw.value };
        if (reg) { body.displayName = name.value.trim(); if (ph.value.trim()) body.phone = ph.value.trim(); }
        const j = await api(reg ? '/auth/register' : '/auth/login', { method: 'POST', body });
        store.set(j.accessToken, j.refreshToken); store.user = j.user; updateChrome(); pollNotifications();
        const after = sessionStorage.getItem('fl_after'); sessionStorage.removeItem('fl_after'); sessionStorage.removeItem('fl_msg');
        location.hash = after || '#/found'; if (!after) render();
      } catch (er) { err.textContent = er.message; b.disabled = false; }
    });
    v.replaceChildren(el('h1', {}, reg ? 'Create account' : 'Log in'), msg ? el('p', { class: 'muted' }, msg) : null, form,
      el('button', { class: 'btn block', onclick: () => { reg = !reg; err.textContent = ''; draw(); } }, reg ? 'I already have an account' : 'New here? Create an account'));
  }
  draw();
});

route(/^\/account$/, async (v) => {
  if (!loggedIn()) return go('#/login');
  const u = store.user; const j = await api('/listings' + qs({ mine: 'true', pageSize: 50 }));
  const pwBtn = el('button', { class: 'btn block', onclick: async () => {
    const cur = prompt('Current password'); if (!cur) return; const nw = prompt('New password (at least 8 characters)'); if (!nw) return;
    try { const r = await api('/auth/change-password', { method: 'POST', body: { currentPassword: cur, newPassword: nw } }); store.set(r.accessToken, r.refreshToken); toast('Password changed.'); } catch (e) { toast(e.message); } } }, 'Change password');
  v.replaceChildren(el('h1', {}, 'My account'), el('div', { class: 'card' }, el('b', {}, u.displayName), el('div', { class: 'muted' }, u.email)),
    el('a', { class: 'btn block', href: '#/messages' }, '💬 Messages'),
    el('h2', {}, 'My listings'), el('div', { class: 'list' }, j.items.length ? j.items.map((l) => card(l, { status: true })) : el('div', { class: 'center muted' }, 'You have not posted anything yet.')),
    pwBtn, el('button', { class: 'btn block', onclick: async () => { await fetch(API + '/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: store.refresh }) }).catch(() => {}); store.clear(); updateChrome(); go('#/found'); } }, 'Log out'));
});

// ---- messages ----------------------------------------------------------------------------------
route(/^\/messages$/, async (v) => {
  if (!loggedIn()) return needLogin();
  const j = await api('/conversations');
  v.replaceChildren(el('h1', {}, 'Messages'), el('div', { class: 'list' }, j.items.length ? j.items.map((c) => el('a', { class: 'card item', href: '#/chat/' + c.id },
    el('div', { class: 'body' }, el('div', { class: 't' }, c.otherName + (c.unread ? ` (${c.unread} new)` : '')), el('div', { class: 'meta' }, c.listingTitle), el('div', { class: 'd' }, c.lastMessage || '')))) : el('div', { class: 'center muted' }, 'No private messages yet.')));
});
route(/^\/chat\/(new\/)?([0-9a-f-]{36})$/, async (v, isNew, id) => {
  if (!loggedIn()) return needLogin('Log in to send a private message.');
  let cid = isNew ? null : id; let title = 'Private message', blocked = false, timer;
  const box = el('div', { class: 'chat' }); const input = el('textarea', { maxlength: 1000, placeholder: 'Write a message', style: 'min-height:48px' });
  const head = el('h1', {}, title); const menu = el('div', { class: 'toolbar' });
  async function load() {
    if (!cid) return box.replaceChildren(el('p', { class: 'muted center' }, 'Say hello. Describe the item so the owner can confirm it is theirs.'));
    const j = await api(`/conversations/${cid}/messages`); head.textContent = j.otherName; title = j.listingTitle; blocked = j.blocked;
    box.replaceChildren(el('p', { class: 'muted' }, 'About: ' + j.listingTitle), j.items.map((m) => el('div', { class: 'bubble' + (m.mine ? ' me' : '') }, m.body)));
    menu.replaceChildren(el('button', { class: 'chip plain', onclick: async () => { await api(`/conversations/${cid}/${blocked ? 'block' : 'block'}`, { method: blocked ? 'DELETE' : 'POST' }); toast(blocked ? 'User unblocked.' : 'User blocked.'); load(); } }, blocked ? 'Unblock user' : 'Block user'),
      el('button', { class: 'chip plain', onclick: async () => { const r = prompt('What happened?'); if (r && r.trim().length >= 3) { await api(`/conversations/${cid}/report`, { method: 'POST', body: { reason: r.trim() } }); toast('Thanks, we will review it.'); } } }, 'Report user'));
  }
  const send = el('button', { class: 'btn primary block', onclick: async (e) => {
    const body = input.value.trim(); if (!body) return; e.target.disabled = true;
    try { if (!cid) cid = (await api(`/listings/${id}/conversations`, { method: 'POST', body: { body } })).conversationId; else await api(`/conversations/${cid}/messages`, { method: 'POST', body: { body } }); input.value = ''; await load(); } catch (er) { toast(er.message); } e.target.disabled = false; } }, 'Send');
  v.replaceChildren(head, menu, box, input, send);
  await load();
  timer = setInterval(() => { if (!document.contains(box)) return clearInterval(timer); load().catch(() => {}); }, 8000);
});

route(/^\/notifications$/, async (v) => {
  if (!loggedIn()) return needLogin();
  const j = await api('/notifications');
  if (j.unread) { await api('/notifications/read', { method: 'POST', body: {} }); $('#bellCount').hidden = true; }
  v.replaceChildren(el('h1', {}, 'Notifications'), el('div', { class: 'list' }, j.items.length ? j.items.map((n) => el('a', { class: 'card item', href: n.conversationId ? '#/chat/' + n.conversationId : n.listingId ? '#/item/' + n.listingId : '#/notifications' },
    el('div', { class: 'body' }, el('div', { class: 't' }, (n.read ? '' : '● ') + n.title), el('div', { class: 'd' }, n.body), el('div', { class: 'meta' }, ago(n.createdAt))))) : el('div', { class: 'center muted' }, 'You are all caught up.')));
});

updateChrome(); pollNotifications(); render();
