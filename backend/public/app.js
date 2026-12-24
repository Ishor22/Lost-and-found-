'use strict';
// Found & Lost website. Talks to the same REST API as the Android app.
// All dynamic text is inserted with textContent (user content is untrusted).
const API = '/api/v1';
const CATS = [['mobile_phones','Mobile phones'],['wallets','Wallets'],['bags','Bags'],['documents','Documents'],['keys','Keys'],['jewelry','Jewelry'],['money','Money'],['vehicles','Vehicles'],['pets','Pets'],['other','Other']];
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
const distText = (km) => (km == null ? null : km < 1 ? '< 1 km' : Math.round(km) + ' km'); // null = unknown, never invented

// "New Baneshwor, Kathmandu" / "Pokhara, Kaski" / "Lalitpur", like the Android app.
function placeText(loc, full) {
  const level = loc.municipality?.replace(/ (Sub-Metropolitan City|Metropolitan City|Rural Municipality|Municipality)$/, '');
  const parts = (full ? [loc.customPlace, loc.place || level, loc.district] : [loc.place || loc.customPlace || level, loc.district]).filter(Boolean);
  return parts.filter((p, i) => parts.findIndex((x) => x.toLowerCase() === p.toLowerCase()) === i).join(', ') || loc.province || loc.label || 'Location not specified';
}

// ---- icons (Material, same as the app) ----------------------------------------
const ICONS = {
  menu: 'M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z',
  account: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z',
  search: 'M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  pin: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z',
  back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
  arrow: 'M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z',
  drop: 'M7 10l5 5 5-5z',
  check: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
  heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  call: 'M20.01 15.38c-1.23 0-2.42-.2-3.53-.56-.35-.12-.74-.03-1.01.24l-1.57 1.97c-2.83-1.35-5.48-3.9-6.89-6.83l1.95-1.66c.27-.28.35-.67.24-1.02-.37-1.11-.56-2.3-.56-3.53 0-.54-.45-.99-.99-.99H4.19C3.65 3 3 3.24 3 3.99 3 13.28 10.73 21 20.01 21c.71 0 .99-.63.99-1.18v-3.45c0-.54-.45-.99-.99-.99z',
  chat: 'M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z',
  calendar: 'M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zM9 14H7v-2h2v2zm4 0h-2v-2h2v2zm4 0h-2v-2h2v2zm-8 4H7v-2h2v2zm4 0h-2v-2h2v2zm4 0h-2v-2h2v2z',
  bell: 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
  image: 'M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z',
  chevron: 'M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
};
function icon(name, cls = '') {
  const NS = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(NS, 'svg'); const p = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'i ' + cls); svg.setAttribute('aria-hidden', 'true');
  if (name.startsWith('cube')) {
    const box = 'M12 .72l9.77 5.64v11.28L12 23.28l-9.77-5.64V6.36z';
    if (name === 'cube') { p.setAttribute('d', box); p.setAttribute('mask', 'url(#cubeGap)'); }
    else { p.setAttribute('d', box + 'M2.23 6.36 12 12l9.77-5.64M12 12v11.28M7.1 3.54l9.79 5.64v3.6'); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.7'); p.setAttribute('stroke-linejoin', 'round'); }
  } else p.setAttribute('d', ICONS[name]);
  svg.append(p); return svg;
}

// ---- chrome -----------------------------------------------------------------
let unread = 0;
const badge = () => (loggedIn() && unread ? el('b', {}, unread) : null);
/** App bar of the two lists. */
function homeBar() {
  $('#bar').className = 'home';
  $('#bar').replaceChildren(
    el('button', { id: 'menuBtn', class: 'ib', 'aria-label': 'Menu', 'aria-expanded': 'false', onclick: () => setDrawer(true) }, icon('menu')),
    el('h1', {}, 'FOUND & LOST'),
    el('a', { id: 'acct', class: 'ib', href: '#/account', 'aria-label': loggedIn() ? 'My account' : 'Log in' }, icon('account'), badge()));
}
/** App bar of every other page: back arrow, title and optional icons. */
function pageBar(title, actions = [], onBack) {
  $('#bar').className = '';
  $('#bar').replaceChildren(
    el('button', { class: 'ib', 'aria-label': 'Back', onclick: onBack || (() => (visited > 1 ? history.back() : go('#/found'))) }, icon('back')),
    el('h1', {}, title), actions);
}
function drawChrome(type) {
  const link = (t, label, extra) => el('a', { href: '#/' + t, 'aria-current': t === type ? 'page' : null }, extra(t === type, label));
  $('#tabs').hidden = !type;
  $('#tabs').replaceChildren(
    link('found', 'Found Item', (on, l) => [icon(on ? 'cube' : 'cubeOutline'), l]),
    link('lost', 'Lost Item', (on, l) => [on ? icon('search') : null, l, icon('arrow', 'arrow')]));
  $('#drawer').replaceChildren(
    el('div', { class: 'dh' }, icon('cube'), el('strong', {}, 'FOUND & LOST'), el('span', {}, 'Find. Return. Be Helpful.')),
    el('div', { class: 'dl' },
      link('found', 'Found Item', (on, l) => [icon(on ? 'cube' : 'cubeOutline'), l, on ? icon('check', 'tick') : null]),
      link('lost', 'Lost Item', (on, l) => [icon('search'), l, on ? icon('check', 'tick') : null])),
    el('div', { class: 'df' }, icon('heart'), 'Powered by Found & Lost'));
}
function updateChrome() { const a = $('#acct'); if (a) { a.setAttribute('aria-label', loggedIn() ? 'My account' : 'Log in'); a.replaceChildren(icon('account'), badge()); } }
let pollTimer;
async function pollNotifications() {
  clearTimeout(pollTimer);
  if (!loggedIn()) { unread = 0; return; }
  try { unread = (await api('/notifications')).unread; updateChrome(); } catch {}
  pollTimer = setTimeout(pollNotifications, 60000);
}
function setDrawer(open) {
  const was = !$('#drawer').hidden;
  $('#drawer').hidden = !open; $('#scrim').hidden = !open; $('#menuBtn')?.setAttribute('aria-expanded', open);
  if (open) $('#drawer a[aria-current]')?.focus(); else if (was) $('#menuBtn')?.focus();
}
$('#scrim').addEventListener('click', () => setDrawer(false));
$('#drawer').addEventListener('click', (e) => { if (e.target.closest('a')) setDrawer(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrawer(false); });

// ---- router -------------------------------------------------------------------
const routes = []; let visited = 0, turn = 0;
const route = (re, title, fn) => routes.push([re, title, fn]);
async function render() {
  setDrawer(false);
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  const path = (location.hash.slice(1) || '/found').split('?')[0];
  for (const [re, title, fn] of routes) {
    const m = path.match(re);
    if (!m) continue;
    const mine = ++turn; // a slow page must not overwrite the one opened after it
    const list = /^\/(found|lost)$/.test(path) ? path.slice(1) : null;
    drawChrome(list); if (list) homeBar(); else pageBar(title);
    const v = el('div', { class: list || title === 'Item Details' ? '' : 'page' }, el('div', { class: 'center muted' }, 'Loading…'));
    $('#view').replaceChildren(v); window.scrollTo(0, 0);
    try { await fn(v, ...m.slice(1)); } catch (e) { if (mine === turn) v.replaceChildren(el('div', { class: 'center' }, el('p', { class: 'error' }, e.message), el('button', { class: 'btn', onclick: render }, 'Try again'))); }
    return;
  }
  location.replace('#/found');
}
window.addEventListener('hashchange', () => { visited++; render(); });
const go = (h) => { location.hash = h; };
/** Ties each label to the field after it, so tapping a label works and screen readers announce it. */
let fieldId = 0;
function tieLabels(form) {
  form.querySelectorAll('label + input, label + select, label + textarea').forEach((f) => { f.id ||= 'f' + ++fieldId; f.previousElementSibling.htmlFor = f.id; });
  return form;
}
function needLogin(msg, after = location.hash) { sessionStorage.setItem('fl_after', after); sessionStorage.setItem('fl_msg', msg || ''); go('#/login'); }

// ---- listing card (the same for found and lost) -------------------------------------
function card(l, { status = false } = {}) {
  const d = distText(l.distanceKm);
  return el('a', { class: 'item', href: '#/item/' + l.id },
    el('div', { class: 'pic' }, l.thumbUrl ? el('img', { src: l.thumbUrl, alt: '', loading: 'lazy', width: 96, height: 96 }) : icon('image'), l.isDemo ? el('span', { class: 'demo' }, 'DEMO') : null),
    el('div', { class: 'body' },
      el('div', { class: 't' }, el('span', {}, l.title), status && l.status !== 'active' ? el('span', { class: 'pill grey' }, l.status) : null, d ? el('span', { class: 'pill' }, d) : null),
      el('div', { class: 'where' }, icon('pin'), el('span', {}, placeText(l.location))),
      l.description ? el('div', { class: 'd' }, l.description) : null));
}

// ---- lists: only the texts and the data differ between Found and Lost ------------------
const TEXT = {
  found: ['Found Items', 'Find something that belongs to you.', 'Search found items…', 'Recently Found'],
  lost: ['Lost Items', 'Search for something you’ve lost.', 'Search lost items…', 'Recently Lost'],
};
route(/^\/(found|lost)$/, '', async (v, type) => {
  const [title, sub, hint, recent] = TEXT[type];
  const state = { page: 1, total: 0, items: 0, q: '', category: '', run: 0 };
  const from = store.from;
  const list = el('div', { class: 'list' });
  const more = el('button', { class: 'btn block', hidden: true, onclick: () => load(false) }, 'Load more');
  const search = el('input', { type: 'search', placeholder: hint, 'aria-label': hint });
  // The label states the order really used: distance needs an area chosen by the visitor (GPS is never used).
  const sort = el('button', { class: 'sort', onclick: () => sortSheet(state.category, (c) => { state.category = c; load(true); }) }, from ? 'Nearby first' : 'Newest first', icon('drop'));
  v.replaceChildren(
    el('div', { class: 'band' }, el('h2', {}, title), el('p', {}, sub), el('div', { class: 'search' }, icon('search'), search)),
    el('div', { class: 'sec' }, el('h3', {}, recent), sort),
    el('div', { class: 'home-list' }, list, more));
  async function load(reset) {
    const run = ++state.run; // answers to an outdated search are ignored
    if (reset) { state.page = 1; state.items = 0; more.hidden = true; list.replaceChildren(el('div', { class: 'center muted' }, 'Loading…')); }
    try {
      const j = await api('/listings' + qs({ type, q: state.q, category: state.category, from: from?.id, page: state.page, pageSize: 20 }));
      if (run !== state.run) return;
      if (reset) list.replaceChildren();
      list.append(j.items.map((l) => card(l))); state.items += j.items.length; state.total = j.total; state.page++;
      if (!state.items) list.append(el('div', { class: 'center' }, icon('image'), 'No items found yet.'));
      more.hidden = state.items >= state.total;
    } catch (e) {
      if (run !== state.run) return;
      if (reset) list.replaceChildren(el('div', { class: 'center' }, el('p', { class: 'error' }, e.message), el('button', { class: 'btn', onclick: () => load(true) }, 'Try again'))); else toast(e.message);
    }
  }
  let t; search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { state.q = search.value.trim(); load(true); }, 400); });
  await load(true);
});
function sortSheet(category, onCategory) {
  const from = store.from;
  const close = (fn) => () => { d.remove(); fn(); };
  const pick = () => { drawChrome(null); pageBar('Browse near…', [], render); pickLocation($('#view').firstChild, (c) => { if (c?.location) store.from = c.location; render(); }); };
  const opt = (ic, label, note, on, fn) => el('button', { class: 'o', onclick: close(fn) }, icon(ic), el('span', {}, label, note ? el('small', {}, note) : null), on ? icon('check', 'tick') : null);
  const d = el('dialog', { class: 'sheet', 'aria-label': 'Sort and filter', onclick: (e) => { if (e.target === d) d.remove(); } },
    opt('pin', 'Nearby first', from ? 'Near ' + from.name : 'Choose your area', !!from, from ? () => {} : pick),
    from ? opt('search', 'Change area', null, false, pick) : null,
    opt('calendar', 'Newest first', null, !from, () => { store.from = null; render(); }),
    el('div', { class: 'chips' }, [['', 'All items'], ...CATS].map(([k, l]) => el('button', { class: 'chip' + (k === category ? ' on' : ''), 'aria-pressed': String(k === category), onclick: close(() => onCategory(k)) }, l))));
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
}

// ---- location picker (no GPS) -------------------------------------------------------
const KIND = { province: '', district: 'District', municipality: '', place: 'Place' };
function pickLocation(v, done, { allowCustom = false } = {}) {
  const trail = []; let run = 0; const box = el('div'); const s = el('input', { type: 'search', placeholder: 'Search a place, municipality or district', 'aria-label': 'Search a place' });
  const choose = (l, path) => done({ location: { id: l.id, kind: l.kind, name: l.name, label: path || l.path || l.name } });
  const opt = (cls, fn, ...kids) => el('button', { type: 'button', class: 'opt ' + cls, onclick: fn }, ...kids);
  const show = async (load) => {
    const mine = ++run;
    try { const kids = await load(); if (mine === run) box.replaceChildren(kids); } catch (e) { if (mine === run) box.replaceChildren(el('p', { class: 'error center' }, e.message)); }
  };
  const showChildren = () => show(async () => {
    const at = trail.at(-1); const j = await api('/locations' + qs({ parentId: at?.id, limit: 100 }));
    return [at ? opt('use', () => choose(at, trail.map((t) => t.name).reverse().join(', ')), icon('check'), 'Use ' + at.name) : null,
      at ? opt('', () => { trail.pop(); showChildren(); }, icon('back'), 'Back') : null,
      j.items.map((l) => opt('', () => (l.kind === 'place' ? choose(l, [l.name, ...trail.map((t) => t.name).reverse()].join(', ')) : (trail.push(l), showChildren())), l.name, el('small', {}, KIND[l.kind])))];
  });
  let t; s.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => {
    const q = s.value.trim(); if (q.length < 2) return showChildren();
    show(async () => { const j = await api('/locations' + qs({ search: q })); return j.items.length ? j.items.map((l) => opt('', () => choose(l), el('span', {}, l.name, el('br'), el('small', {}, l.path || l.kind)))) : el('div', { class: 'center muted' }, 'No matching places.'); });
  }, 300); });
  v.className = 'page';
  v.replaceChildren(s, box,
    allowCustom ? el('button', { type: 'button', class: 'btn block', onclick: () => { const n = prompt('Type a place name (e.g. near the blue tea shop, Dillibazar)', s.value.trim()); if (n && n.trim()) done({ customPlace: n.trim().slice(0, 120) }); } }, "Can't find it? Type a place name") : null,
    el('button', { type: 'button', class: 'btn block', onclick: () => done(null) }, 'Cancel'));
  showChildren();
}

// ---- detail --------------------------------------------------------------------------
const longDate = (d) => new Date(d + 'T00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
route(/^\/item\/([0-9a-f-]{36})$/, 'Item Details', async (v, id) => {
  const { listing: l } = await api('/listings/' + id + qs({ from: store.from?.id }));
  if (!document.contains(v)) return;
  const kind = l.type === 'lost' ? 'Lost' : 'Found'; const d = distText(l.distanceKm); const c = l.contact;
  const open = !l.isOwner && l.status === 'active';
  const tel = open && c.canCall ? 'tel:' + c.phone.replace(/[^+\d]/g, '') : null;
  const message = open && c.canMessage ? () => (loggedIn() ? go('#/chat/new/' + l.id) : needLogin('Log in to send a private message.', '#/chat/new/' + l.id)) : null;
  pageBar('Item Details', [
    tel ? el('a', { class: 'ib', href: tel, 'aria-label': 'Call the poster' }, icon('call')) : null,
    message ? el('button', { class: 'ib', onclick: message, 'aria-label': 'Message the poster' }, icon('chat')) : null]);
  const zoom = () => { const z = el('dialog', { class: 'full', 'aria-label': 'Photo', onclick: () => z.close() }, el('img', { src: l.imageUrl, alt: l.title })); z.addEventListener('close', () => z.remove()); document.body.append(z); z.showModal(); };
  const actions = l.isDemo ? null : l.isOwner ? ownerPanel(l)
    : !open ? el('p', { class: 'muted' }, 'This item is no longer active.')
    : !tel && !message ? el('p', { class: 'muted' }, 'The poster has not made any contact option available.')
    : el('div', { class: 'two' }, tel ? el('a', { class: 'btn primary', href: tel }, icon('call'), 'Call') : null, message ? el('button', { class: 'btn', onclick: message }, icon('chat'), 'Message') : null);
  const info = el('div', { class: 'info' },
    el('h2', {}, l.title, l.isDemo ? el('span', { class: 'demo' }, 'DEMO') : null),
    l.isDemo ? el('p', { class: 'notice' }, `This is a demo listing, shown as an example. It is not a real ${kind.toLowerCase()} item and nobody can be contacted about it. `, el('a', { href: '/photo-credits.txt' }, 'Photo credits')) : null,
    el('div', { class: 'fact' }, icon('pin'), el('span', {}, placeText(l.location, true) + (d ? ' • ' + (d[0] === '<' ? d : '~' + d) : ''))),
    l.eventDate ? el('div', { class: 'fact' }, icon('calendar'), `${kind}: ${longDate(l.eventDate)}`) : null,
    el('p', { class: 'desc' }, l.description || 'No description provided.'),
    l.removedReason ? el('p', { class: 'error' }, 'Removed by moderator: ' + l.removedReason) : null,
    actions,
    l.isDemo ? null : el('div', { class: 'by' }, `${kind} item posted by ${l.posterName} · ${ago(l.createdAt)}`, !l.isOwner ? el('button', { onclick: () => report(l) }, 'Report') : null));
  v.className = 'detail' + (l.imageUrl ? ' has-photo' : '');
  v.replaceChildren(l.imageUrl ? el('button', { class: 'photo', onclick: zoom, 'aria-label': 'Open photo full screen' }, el('img', { src: l.imageUrl, alt: l.title })) : null, info);
  if (l.isOwner && l.status === 'active') {
    const m = await api(`/listings/${l.id}/matches`).catch(() => ({ items: [] }));
    if (m.items.length) info.append(el('h3', {}, 'Possible matches'), el('p', { class: 'muted' }, 'These are only suggestions. Always check before sharing details or returning an item.'), el('div', { class: 'list' }, m.items.map((x) => card(x))));
  }
});
function ownerPanel(l) {
  const act = (label, fn, cls = '') => el('button', { class: 'btn ' + cls, onclick: async (e) => { e.target.disabled = true; try { if ((await fn()) !== false) return; } catch (er) { toast(er.message); } e.target.disabled = false; } }, label);
  const st = (s, msg) => async () => { await api(`/listings/${l.id}/status`, { method: 'POST', body: { status: s } }); toast(msg); render(); };
  return el('div', {}, el('b', {}, 'Manage your listing'),
    l.status === 'active' ? act('Mark as returned', st('returned', 'Marked as returned.'), 'primary block') : null,
    el('div', { class: 'two gap' },
      el('a', { class: 'btn', href: '#/edit/' + l.id }, 'Edit'),
      l.status === 'active' ? act('Close', st('closed', 'Listing closed.')) : act('Reopen', st('active', 'Listing reopened.'))),
    act('Delete listing', async () => { if (!confirm('Delete this listing? This cannot be undone.')) return false; await api('/listings/' + l.id, { method: 'DELETE' }); toast('Listing deleted.'); location.replace('#/account'); }, 'danger block'));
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
  const formTitle = existing ? 'Edit listing' : type === 'lost' ? 'Report Lost Item' : 'Report Found Item';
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
  const showPhone = el('input', { type: 'checkbox', checked: e?.contact.showPhone ?? true });
  const phoneBox = el('div'); const radios = ['message', 'phone', 'both'].map((p) => el('input', { type: 'radio', name: 'pref', value: p, checked: (e?.contact.preference || 'message') === p }));
  const pref = () => radios.find((r) => r.checked).value;
  const syncPhone = () => { const p = pref(); phoneBox.hidden = p === 'message'; showPhoneRow.hidden = p !== 'both'; };
  const showPhoneRow = el('label', { class: 'check' }, showPhone, 'Show my number publicly (if off, people can only message you)');
  phoneBox.append(el('label', {}, 'Phone number *'), f.phone, showPhoneRow);
  radios.forEach((r) => r.addEventListener('change', syncPhone));
  const submit = el('button', { class: 'btn primary block', type: 'submit' }, e ? 'Save changes' : 'Post');
  const form = el('form', { novalidate: true },
    el('label', {}, 'Item name *'), f.title,
    el('label', {}, 'Photo (optional)'), f.photo, prev,
    el('label', {}, 'Category'), f.category, el('label', {}, 'Description (optional)'), f.desc,
    el('label', {}, lost ? 'Where did you lose it? (optional)' : 'Where did you find it? (optional)'),
    el('div', { class: 'pickrow' }, el('button', { type: 'button', class: 'btn', onclick: () => { pageBar(lost ? 'Where did you lose it?' : 'Where did you find it?', [], renderForm); pickLocation(v, (c) => { if (c) picked = c; locText.textContent = c?.location?.label || c?.customPlace || locText.textContent; renderForm(); }, { allowCustom: true }); } }, icon('pin'), 'Choose place'), locText),
    el('label', {}, lost ? 'Date lost (optional)' : 'Date found (optional)'), f.date,
    el('label', {}, 'How should people contact you?'),
    el('div', { class: 'seg' }, ['message', 'phone', 'both'].map((p, i) => el('label', {}, radios[i], el('span', {}, p[0].toUpperCase() + p.slice(1))))),
    phoneBox, err, submit);
  syncPhone(); tieLabels(form);
  function renderForm() { pageBar(formTitle); v.className = 'page'; v.replaceChildren(form); }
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
      toast(e ? 'Saved.' : 'Your listing is live.'); location.replace(e ? '#/item/' + j.listing.id : '#/' + type);
    } catch (er) { err.textContent = er.message; submit.disabled = false; }
  });
  renderForm();
}
route(/^\/post\/(lost|found)$/, 'Report an item', (v, t) => postForm(v, t));
route(/^\/edit\/([0-9a-f-]{36})$/, 'Edit listing', async (v, id) => { if (!loggedIn()) return needLogin(); const { listing } = await api('/listings/' + id); await postForm(v, listing.type, listing); });

// ---- auth ------------------------------------------------------------------------------
route(/^\/login$/, 'Log in', async (v) => {
  let reg = false; const err = el('p', { class: 'error' });
  const msg = sessionStorage.getItem('fl_msg');
  function draw() {
    const name = el('input', { autocomplete: 'name', placeholder: 'Your name' }), email = el('input', { type: 'email', autocomplete: 'email', required: true }), pw = el('input', { type: 'password', autocomplete: reg ? 'new-password' : 'current-password', required: true }), ph = el('input', { type: 'tel', placeholder: 'Optional' });
    const b = el('button', { class: 'btn primary block', type: 'submit' }, reg ? 'Create account' : 'Log in');
    const form = el('form', { novalidate: true }, reg ? [el('label', {}, 'Your name'), name] : null, el('label', {}, 'Email'), email, el('label', {}, 'Password' + (reg ? ' (at least 8 characters)' : '')), pw, reg ? [el('label', {}, 'Phone (optional, only shown if you choose)'), ph] : null, err, b);
    tieLabels(form);
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.textContent = ''; b.disabled = true;
      try {
        const body = { email: email.value.trim(), password: pw.value };
        if (reg) { body.displayName = name.value.trim(); if (ph.value.trim()) body.phone = ph.value.trim(); }
        const j = await api(reg ? '/auth/register' : '/auth/login', { method: 'POST', body });
        store.set(j.accessToken, j.refreshToken); store.user = j.user; updateChrome(); pollNotifications();
        const after = sessionStorage.getItem('fl_after'); sessionStorage.removeItem('fl_after'); sessionStorage.removeItem('fl_msg');
        location.replace(after || '#/found');
      } catch (er) { err.textContent = er.message; b.disabled = false; }
    });
    pageBar(reg ? 'Create account' : 'Log in'); v.replaceChildren(msg ? el('p', { class: 'muted' }, msg) : null, form,
      el('button', { class: 'btn block', onclick: () => { reg = !reg; err.textContent = ''; draw(); } }, reg ? 'I already have an account' : 'New here? Create an account'));
  }
  draw();
});

route(/^\/account$/, 'My account', async (v) => {
  const postButtons = () => [
    el('a', { class: 'btn primary block', href: '#/post/found' }, icon('cube'), 'Report Found Item'),
    el('a', { class: 'btn block', href: '#/post/lost' }, icon('search'), 'Report Lost Item')];
  if (!loggedIn()) {
    pageBar('Account');
    return v.replaceChildren(el('div', { class: 'center tight' }, icon('account'), 'Browsing is open to everyone. Log in to post items, edit your listings and send messages.'),
      el('a', { class: 'btn primary block', href: '#/login' }, 'Log in or create account'), el('div', { class: 'space' }), postButtons());
  }
  const u = store.user; const j = await api('/listings' + qs({ mine: 'true', pageSize: 50 }));
  const changePw = async () => {
    const cur = prompt('Current password'); if (!cur) return; const nw = prompt('New password (at least 8 characters)'); if (!nw) return;
    try { const r = await api('/auth/change-password', { method: 'POST', body: { currentPassword: cur, newPassword: nw } }); store.set(r.accessToken, r.refreshToken); toast('Password changed.'); } catch (e) { toast(e.message); } };
  const logout = async () => { await fetch(API + '/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: store.refresh }) }).catch(() => {}); store.clear(); unread = 0; location.replace('#/found'); };
  v.replaceChildren(el('div', { class: 'me' }, el('i', {}, u.displayName[0].toUpperCase()), el('div', {}, u.displayName, el('div', { class: 'muted' }, u.email))),
    postButtons(), el('div', { class: 'space' }),
    el('a', { class: 'link', href: '#/notifications' }, icon('bell'), 'Notifications', unread ? el('span', { class: 'pill end' }, unread) : icon('chevron', 'end')),
    el('a', { class: 'link', href: '#/messages' }, icon('chat'), 'Messages', icon('chevron', 'end')),
    el('h2', {}, 'My listings'), el('div', { class: 'list' }, j.items.length ? j.items.map((l) => card(l, { status: true })) : el('div', { class: 'center muted' }, 'You have not posted anything yet.')),
    el('button', { class: 'btn block far', onclick: changePw }, 'Change password'), el('button', { class: 'btn block', onclick: logout }, 'Log out'));
});

// ---- messages ----------------------------------------------------------------------------------
route(/^\/messages$/, 'Messages', async (v) => {
  if (!loggedIn()) return needLogin();
  const j = await api('/conversations');
  v.replaceChildren(el('div', { class: 'list' }, j.items.length ? j.items.map((c) => el('a', { class: 'item', href: '#/chat/' + c.id },
    el('div', { class: 'body' }, el('div', { class: 't' }, el('span', {}, c.otherName), c.unread ? el('span', { class: 'pill' }, c.unread + ' new') : null), el('div', { class: 'd' }, c.listingTitle), el('div', { class: 'd' }, c.lastMessage || '')))) : el('div', { class: 'center muted' }, 'No private messages yet.')));
});
route(/^\/chat\/(new\/)?([0-9a-f-]{36})$/, 'Private message', async (v, isNew, id) => {
  if (!loggedIn()) return needLogin('Log in to send a private message.');
  let cid = isNew ? null : id; let blocked = false, timer;
  const box = el('div', { class: 'chat' }); const input = el('textarea', { maxlength: 1000, placeholder: 'Write a message', style: 'min-height:48px' });
  const menu = el('div', { class: 'two' });
  async function load() {
    if (!cid) return box.replaceChildren(el('p', { class: 'muted center' }, 'Say hello. Describe the item so the owner can confirm it is theirs.'));
    const j = await api(`/conversations/${cid}/messages`); if (document.contains(box)) $('#bar h1').textContent = j.otherName; blocked = j.blocked;
    box.replaceChildren(el('p', { class: 'muted' }, 'About: ' + j.listingTitle), j.items.map((m) => el('div', { class: 'bubble' + (m.mine ? ' mine' : '') }, m.body)));
    menu.replaceChildren(el('button', { class: 'chip', onclick: async () => { await api(`/conversations/${cid}/block`, { method: blocked ? 'DELETE' : 'POST' }); toast(blocked ? 'User unblocked.' : 'User blocked.'); load(); } }, blocked ? 'Unblock user' : 'Block user'),
      el('button', { class: 'chip', onclick: async () => { const r = prompt('What happened?'); if (r && r.trim().length >= 3) { await api(`/conversations/${cid}/report`, { method: 'POST', body: { reason: r.trim() } }); toast('Thanks, we will review it.'); } } }, 'Report user'));
  }
  const send = el('button', { class: 'btn primary block', onclick: async (e) => {
    const body = input.value.trim(); if (!body) return; e.target.disabled = true;
    try { if (!cid) cid = (await api(`/listings/${id}/conversations`, { method: 'POST', body: { body } })).conversationId; else await api(`/conversations/${cid}/messages`, { method: 'POST', body: { body } }); input.value = ''; await load(); } catch (er) { toast(er.message); } e.target.disabled = false; } }, 'Send');
  v.replaceChildren(menu, box, input, send);
  await load();
  timer = setInterval(() => { if (!document.contains(box)) return clearInterval(timer); load().catch(() => {}); }, 8000);
});

route(/^\/notifications$/, 'Notifications', async (v) => {
  if (!loggedIn()) return needLogin();
  const j = await api('/notifications');
  if (j.unread) { await api('/notifications/read', { method: 'POST', body: {} }); unread = 0; }
  v.replaceChildren(el('div', { class: 'list' }, j.items.length ? j.items.map((n) => el('a', { class: 'item', href: n.conversationId ? '#/chat/' + n.conversationId : n.listingId ? '#/item/' + n.listingId : '#/notifications' },
    el('div', { class: 'body' }, el('div', { class: 't' }, el('span', {}, n.title), n.read ? null : el('span', { class: 'pill' }, 'new')), el('div', { class: 'd' }, n.body), el('div', { class: 'd' }, ago(n.createdAt))))) : el('div', { class: 'center muted' }, 'You are all caught up.')));
});

visited = 1; render(); pollNotifications();
