'use strict';
// Found & Lost website. Talks to the same REST API as the Android app.
// All dynamic text is inserted with textContent (user content is untrusted). Shared helpers are in common.js.
const store = {
  get access() { return localStorage.getItem('fl_access'); }, get refresh() { return localStorage.getItem('fl_refresh'); },
  set(a, r) { localStorage.setItem('fl_access', a); localStorage.setItem('fl_refresh', r); },
  clear() { localStorage.removeItem('fl_access'); localStorage.removeItem('fl_refresh'); localStorage.removeItem('fl_user'); sessionStorage.removeItem('fl_view'); },
  get user() { try { return JSON.parse(localStorage.getItem('fl_user')); } catch { return null; } },
  set user(u) { localStorage.setItem('fl_user', JSON.stringify(u)); },
  get from() { try { return JSON.parse(localStorage.getItem('fl_from')); } catch { return null; } },
  set from(l) { l ? localStorage.setItem('fl_from', JSON.stringify(l)) : localStorage.removeItem('fl_from'); },
  /** The area chosen with "Select Area": { province, district?, municipality? }, each { id, name }. */
  get area() { try { return JSON.parse(localStorage.getItem('fl_area')); } catch { return null; } },
  set area(a) { a ? localStorage.setItem('fl_area', JSON.stringify(a)) : localStorage.removeItem('fl_area'); },
};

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
  if (res.status === 401 && store.refresh) {
    store.clear(); updateChrome();
    if (inAdmin()) { sessionStorage.setItem('fl_after', location.hash); sessionStorage.setItem('fl_msg', 'Session expired. Please log in again.'); location.replace('#/login'); }
  }
  if (res.status === 403 && data.code === 'forbidden' && inAdmin()) checkRole(); // no longer an administrator
  if (!res.ok) { const e = new Error(data.error || `Request failed (${res.status})`); e.status = res.status; throw e; }
  return data;
}
const loggedIn = () => !!store.access && !!store.user;

// ---- roles: one website, one login. Administrators get the admin pages (admin/admin.js) ---------------
// The role only decides which pages are drawn. Every admin request is checked again on the server.
const isAdmin = () => loggedIn() && store.user.role === 'admin';
const inAdmin = () => /^#\/admin(\/|$)/.test(location.hash);
const userView = () => sessionStorage.getItem('fl_view') === 'user';
function switchView(to) { sessionStorage.setItem('fl_view', to); go(to === 'user' ? '#/found' : '#/admin/overview'); }
/** Asks the server who is logged in; the page is drawn again when the role is not what the browser remembered. */
async function checkRole() {
  if (!loggedIn()) return false;
  const before = store.user.role;
  try { store.user = (await api('/auth/me')).user; } catch (e) { if (loggedIn() && e.status !== 403) throw e; if (before === 'admin') store.clear(); return false; }
  if (store.user.role !== before) render();
  return isAdmin();
}
let adminPages; // the admin pages are only fetched once the server has confirmed the role
const loadAdminPages = () => (adminPages ||= checkRole().then((ok) => ok && new Promise((done, fail) => {
  document.head.append(el('link', { rel: 'stylesheet', href: '/admin/admin.css' }));
  document.body.append(el('script', { src: '/admin/admin.js', onload: () => done(true), onerror: () => fail(new Error('Cannot reach the server. Check your internet connection.')) }));
})).then((ok) => { if (!ok) adminPages = null; return ok; }, (e) => { adminPages = null; throw e; }));

async function logout() {
  await fetch(API + '/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: store.refresh }) }).catch(() => {});
  store.clear(); unread = 0;
  if (adminPages) { history.replaceState(null, '', '#/found'); location.reload(); } // also forgets the lists an administrator has opened
  else location.replace('#/found');
}
// ---- chrome -----------------------------------------------------------------
let unread = 0;
const badge = () => (loggedIn() && unread ? el('b', {}, unread) : null);
/** App bar of the two lists. */
function homeBar(account = '#/account') {
  $('#bar').className = 'home';
  $('#bar').replaceChildren(
    el('button', { id: 'menuBtn', class: 'ib', 'aria-label': 'Menu', 'aria-expanded': 'false', onclick: () => setDrawer(true) }, icon('menu')),
    el('h1', {}, 'FOUND & LOST'),
    el('a', { id: 'acct', class: 'ib', href: account, onclick: forgetAfter, 'aria-label': loggedIn() ? 'My account' : 'Log in' }, icon('account'), badge()));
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
  drawFab(type);
  $('#tabs').replaceChildren(
    link('found', 'Found Item', (on, l) => [icon(on ? 'cube' : 'cubeOutline'), l]),
    link('lost', 'Lost Item', (on, l) => [on ? icon('search') : null, l, icon('arrow', 'arrow')]));
  drawDrawer('Find. Return. Be Helpful.', [
    link('found', 'Found Item', (on, l) => [icon(on ? 'cube' : 'cubeOutline'), l, on ? icon('check', 'tick') : null]),
    link('lost', 'Lost Item', (on, l) => [icon('search'), l, on ? icon('check', 'tick') : null]),
    isAdmin() ? el('a', { href: '#/admin/overview', onclick: () => switchView('admin') }, icon('shield'), 'Admin view') : null]);
}
/** The green + button: opens the form that belongs to the open list. Signed-out visitors log in first and then get the same form. */
function drawFab(type) {
  const fab = $('#fab'); fab.hidden = !type;
  if (!type) return;
  const form = '#/post/' + type;
  fab.href = form; fab.setAttribute('aria-label', postTitle(type)); fab.title = postTitle(type); fab.replaceChildren(icon('add'));
  fab.onclick = (e) => { if (!loggedIn()) { e.preventDefault(); needLogin(POST_LOGIN, form); } };
}
function updateChrome() { const a = $('#acct'); if (a) { a.setAttribute('aria-label', loggedIn() ? 'My account' : 'Log in'); a.replaceChildren(icon('account'), badge()); } }
let pollTimer;
async function pollNotifications() {
  clearTimeout(pollTimer);
  if (!loggedIn()) { unread = 0; return; }
  try { unread = (await api('/notifications')).unread; updateChrome(); } catch {}
  pollTimer = setTimeout(pollNotifications, 60000);
}
// ---- router -------------------------------------------------------------------
const routes = []; let visited = 0, turn = 0;
const route = (re, title, fn, frame) => routes.push([re, title, fn, frame]); // frame: draws bar and menus, returns the page's class
const userFrame = (path, title) => {
  const list = /^\/(found|lost)$/.test(path) ? path.slice(1) : null;
  drawChrome(list); if (list) homeBar(); else pageBar(title);
  return list || title === 'Item Details' ? '' : 'page';
};
async function render() {
  setDrawer(false);
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  const path = (location.hash.slice(1) || '/found').split('?')[0];
  const mine = ++turn; // a slow page must not overwrite the one opened after it
  if (inAdmin()) {
    if (!loggedIn()) { sessionStorage.setItem('fl_after', location.hash); return location.replace('#/login'); }
    if (!isAdmin()) return location.replace('#/found');
    let ok = false;
    try { ok = await loadAdminPages(); } catch (e) {
      if (mine !== turn) return;
      drawChrome(null); pageBar('FOUND & LOST');
      return $('#view').replaceChildren(el('div', { class: 'center' }, el('p', { class: 'error' }, e.message), el('button', { class: 'btn', onclick: render }, 'Try again')));
    }
    if (mine !== turn) return;
    if (!ok) { if (inAdmin()) location.replace('#/found'); return; } // otherwise already sent to the login page
    sessionStorage.setItem('fl_view', 'admin');
  } else if (/^\/(found|lost)$/.test(path) && isAdmin() && !userView()) return location.replace('#/admin/overview');
  for (const [re, title, fn, frame = userFrame] of routes) {
    const m = path.match(re);
    if (!m) continue;
    const v = el('div', { class: frame(path, title) }, el('div', { class: 'center muted' }, 'Loading…'));
    $('#view').replaceChildren(v); window.scrollTo(0, 0);
    try { await fn(v, ...m.slice(1)); } catch (e) { if (mine === turn) v.replaceChildren(el('div', { class: 'center' }, el('p', { class: 'error' }, e.message), el('button', { class: 'btn', onclick: render }, 'Try again'))); }
    return;
  }
  location.replace(inAdmin() ? '#/admin/overview' : '#/found');
}
window.addEventListener('hashchange', () => { visited++; render(); });
const go = (h) => { location.hash = h; };
const postTitle = (type) => (type === 'lost' ? 'Post Lost Item' : 'Post Found Item');
const POST_LOGIN = 'Log in or create an account to post an item.';
/** Opening the login by hand must not continue something the visitor gave up earlier. */
function forgetAfter() { sessionStorage.removeItem('fl_after'); sessionStorage.removeItem('fl_msg'); }
function needLogin(msg, after = location.hash) { sessionStorage.setItem('fl_after', after); sessionStorage.setItem('fl_msg', msg || ''); go('#/login'); }

// ---- lists: only the texts and the data differ between Found and Lost ------------------
const TEXT = {
  found: ['Found Items', 'Find something that belongs to you.', 'Search found items…', 'Recently Found'],
  lost: ['Lost Items', 'Search for something you’ve lost.', 'Search lost items…', 'Recently Lost'],
};
route(/^\/(found|lost)$/, '', async (v, type) => {
  const [title, sub, hint, recent] = TEXT[type];
  const state = { page: 1, total: 0, items: 0, q: '', category: '', run: 0 };
  const from = store.from, area = store.area;
  const list = el('div', { class: 'list' });
  const more = el('button', { class: 'btn block', hidden: true, onclick: () => load(false) }, 'Load more');
  const search = el('input', { type: 'search', placeholder: hint, 'aria-label': hint });
  // The label states the order really used: distance needs an area chosen by the visitor (GPS is never used).
  const sort = el('button', { class: 'sort', onclick: () => sortSheet(state.category, (c) => { state.category = c; load(true); }) }, from ? 'Nearby first' : 'Newest first', icon('drop'));
  v.replaceChildren(
    el('div', { class: 'band' }, el('div', { class: 'top' }, el('h2', {}, title), el('button', { class: 'area', onclick: areaSheet }, icon('pin'), 'Select Area')), el('p', {}, sub), el('div', { class: 'search' }, icon('search'), search)),
    area ? el('div', { class: 'chosen' }, icon('pin'), el('span', {}, areaText(area)), el('button', { onclick: () => setArea(null), 'aria-label': 'Clear area' }, icon('close'), 'Clear')) : null,
    el('div', { class: 'sec' }, el('h3', {}, recent), sort),
    el('div', { class: 'home-list' }, list, more));
  const ask = (page, pageSize) => api('/listings' + qs({ type, q: state.q, category: state.category, ...areaQuery(area), from: from?.id, page, pageSize }));
  const empty = () => el('div', { class: 'center' }, icon('image'), area ? [`No ${type} items in ${areaName(area)} yet.`, el('button', { class: 'btn gap', onclick: () => setArea(null) }, 'Show all areas')] : 'No items found yet.');
  /** Shows what changed elsewhere (for example in the app) without losing the place in the list. */
  async function freshen() {
    const pages = state.page - 1; if (document.hidden || pages < 1 || pages > 2) return;
    const run = state.run;
    try {
      const j = await ask(1, pages * 20);
      if (run !== state.run || !document.contains(list)) return;
      list.replaceChildren(j.items.length ? j.items.map((l) => card(l)) : empty());
      state.items = j.items.length; state.total = j.total; more.hidden = state.items >= state.total;
    } catch { /* the list on screen stays */ }
  }
  const back = () => (document.contains(list) ? freshen() : document.removeEventListener('visibilitychange', back));
  document.addEventListener('visibilitychange', back);
  async function load(reset) {
    const run = ++state.run; // answers to an outdated search are ignored
    if (reset) { state.page = 1; state.items = 0; more.hidden = true; list.replaceChildren(el('div', { class: 'center muted' }, 'Loading…')); }
    try {
      const j = await ask(state.page, 20);
      if (run !== state.run) return;
      if (reset) list.replaceChildren();
      list.append(j.items.map((l) => card(l))); state.items += j.items.length; state.total = j.total; state.page++;
      if (!state.items) list.append(empty());
      more.hidden = state.items >= state.total;
    } catch (e) {
      if (run !== state.run) return;
      if (reset) list.replaceChildren(el('div', { class: 'center' }, el('p', { class: 'error' }, e.message), el('button', { class: 'btn', onclick: () => load(true) }, 'Try again'))); else toast(e.message);
    }
  }
  let t; search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { state.q = search.value.trim(); load(true); }, 400); });
  await load(true);
});
// ---- Select Area: province > district > municipality, always chosen by hand (no GPS) ----------------
const LEVELS = ['province', 'district', 'municipality'];
const areaName = (a) => (a.municipality || a.district || a.province).name;
const areaText = (a) => LEVELS.map((k) => a[k]?.name).filter(Boolean).reverse().join(', ');
const areaQuery = (a) => (!a ? {} : a.municipality ? { municipalityId: a.municipality.id } : a.district ? { districtId: a.district.id } : { provinceId: a.province.id });
const inArea = (a, loc) => LEVELS.every((k) => !a[k] || a[k].name === loc[k]);
function setArea(a) { store.area = a; render(); }
function areaSheet() {
  const chosen = { ...store.area }; const err = el('p', { class: 'error' });
  const ok = el('button', { class: 'btn primary block', onclick: () => { d.remove(); setArea(chosen); } }, 'Show items');
  const boxes = LEVELS.map((k, i) => el('select', { disabled: true, onchange: (e) => {
    const s = e.target; LEVELS.slice(i).forEach((x) => delete chosen[x]);
    if (s.value) chosen[k] = { id: Number(s.value), name: s.selectedOptions[0].textContent };
    sync(i + 1);
  } }));
  const run = [0, 0, 0];
  async function fill(i) { // the choices of one level depend on the level above it
    const k = LEVELS[i], parent = i ? chosen[LEVELS[i - 1]] : null, mine = ++run[i], box = boxes[i];
    const first = (text) => el('option', { value: '' }, text);
    box.disabled = true;
    if (i && !parent) return box.replaceChildren(first(`Choose a ${LEVELS[i - 1]} first`));
    box.replaceChildren(first('Loading…'));
    const j = await api('/locations' + qs({ parentId: parent?.id, kind: k, limit: 100 }));
    if (mine !== run[i]) return;
    box.replaceChildren(first(i ? `All of ${parent.name}` : 'Choose a province'), j.items.map((l) => el('option', { value: l.id, selected: chosen[k]?.id === l.id }, l.name)));
    box.disabled = false;
  }
  function sync(from) {
    err.textContent = ''; ok.disabled = !chosen.province;
    Promise.all(LEVELS.map((_, i) => (i >= from ? fill(i) : null))).catch((e) => { err.replaceChildren(e.message + ' ', el('button', { class: 'chip', onclick: () => sync(from) }, 'Try again')); });
  }
  const d = el('dialog', { class: 'sheet areas', 'aria-label': 'Select Area', onclick: (e) => { if (e.target === d) d.remove(); } },
    tieLabels(el('div', { class: 'page' }, el('h2', {}, 'Select Area'),
      LEVELS.flatMap((k, i) => [el('label', {}, k[0].toUpperCase() + k.slice(1)), boxes[i]]), err, ok,
      el('button', { class: 'btn block', onclick: () => { d.remove(); setArea(null); } }, 'Show all areas'))));
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal(); sync(0);
}
function sortSheet(category, onCategory) {
  const from = store.from;
  const close = (fn) => () => { d.remove(); fn(); };
  const pick = () => { drawChrome(null); pageBar('Browse near…', [], render); pickLocation($('#view').firstChild, (c) => { if (c?.location) store.from = c.location; render(); }); };
  const opt = (ic, label, note, on, fn) => el('button', { class: 'o', onclick: close(fn) }, icon(ic), el('span', {}, label, note ? el('small', {}, note) : null), on ? icon('check', 'tick') : null);
  const d = el('dialog', { class: 'sheet', 'aria-label': 'Sort and filter', onclick: (e) => { if (e.target === d) d.remove(); } },
    opt('pin', 'Nearby first', from ? 'Near ' + from.name : 'Choose a place near you', !!from, from ? () => {} : pick),
    from ? opt('search', 'Change place', null, false, pick) : null,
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
  const actions = l.isDemo ? contact(null, null) : l.isOwner ? ownerPanel(l)
    : !open ? el('p', { class: 'muted' }, 'This item is no longer active.')
    : contact(message, tel, !message ? 'The poster prefers phone calls.' : !tel ? 'The poster has not shared a phone number.' : null);
  const info = el('div', { class: 'info' },
    el('h2', {}, l.title, l.isDemo ? el('span', { class: 'demo' }, 'DEMO') : null),
    l.isDemo ? el('p', { class: 'notice' }, `This is a demo listing, shown as an example. It is not a real ${kind.toLowerCase()} item and nobody can be contacted about it. `, el('a', { href: '/photo-credits.txt' }, 'Photo credits')) : null,
    el('div', { class: 'fact' }, icon('pin'), el('span', {}, placeText(l.location, true) + (d ? ' • ' + (d[0] === '<' ? d : '~' + d) : ''))),
    l.eventDate ? el('div', { class: 'fact' }, icon('calendar'), `${kind}: ${longDate(l.eventDate)}`) : null,
    el('div', { class: 'fact' }, icon('clock'), `Posted: ${longDate(localDay(l.createdAt))}`),
    el('p', { class: 'desc' }, l.description || 'No description provided.'),
    l.removedReason ? el('p', { class: 'error' }, 'Removed by moderator: ' + l.removedReason) : null,
    actions,
    l.isDemo ? null : el('div', { class: 'by' }, `${kind} item posted by ${l.posterName} · ${ago(l.createdAt)}`, !l.isOwner ? el('button', { onclick: () => report(l) }, 'Report') : null));
  v.className = 'detail' + (l.imageUrl ? ' has-photo' : '');
  v.replaceChildren(l.imageUrl ? el('button', { class: 'photo', onclick: () => zoomPhoto(l), 'aria-label': 'Open photo full screen' }, el('img', { src: l.imageUrl, alt: l.title })) : null, info);
  if (l.isOwner && l.status === 'active') {
    const m = await api(`/listings/${l.id}/matches`).catch(() => ({ items: [] }));
    if (m.items.length) info.append(el('h3', {}, 'Possible matches'), el('p', { class: 'muted' }, 'These are only suggestions. Always check before sharing details or returning an item.'), el('div', { class: 'list' }, m.items.map((x) => card(x))));
  }
});
/** Message and Call: always both and in this order; what the poster did not allow is greyed out and explained. */
const contact = (message, tel, why) => el('div', { class: 'contact' },
  el('div', { class: 'two' },
    el('button', { class: 'btn primary', disabled: !message, onclick: message }, icon('chat'), 'Message'),
    tel ? el('a', { class: 'btn', href: tel }, icon('call'), 'Call') : el('button', { class: 'btn', disabled: true }, icon('call'), 'Call')),
  why ? el('p', { class: 'muted' }, why) : null);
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
  if (!loggedIn()) return needLogin(POST_LOGIN);
  const formTitle = existing ? 'Edit listing' : postTitle(type);
  const e = existing; const lost = type === 'lost';
  let picked = null; // { location | customPlace } when the user changed it
  const f = {
    title: el('input', { required: true, maxlength: 120, placeholder: 'e.g. Black leather wallet', value: e?.title || '' }),
    category: el('select', {}, CATS.map(([k, l]) => el('option', { value: k, selected: (e?.category || 'other') === k }, l))),
    desc: el('textarea', { maxlength: 2000, placeholder: 'Colour, brand, marks, what was inside…' }),
    date: el('input', { type: 'date', max: new Date().toISOString().slice(0, 10), value: e?.eventDate || '' }),
    phone: el('input', { type: 'tel', placeholder: '98XXXXXXXX', value: e?.contact.phone || store.user.phone || '' }),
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
      if (!e && store.area && !inArea(store.area, j.listing.location)) store.area = null; // otherwise the new item would be missing from the list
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
        // Administrators always start in the admin view.
        // Someone who was posting or writing a message continues with that instead.
        const resume = /^#\/(post|chat|item)\//.test(after);
        if (isAdmin() && resume) { sessionStorage.setItem('fl_view', 'user'); location.replace(after); }
        else if (isAdmin()) { sessionStorage.setItem('fl_view', 'admin'); location.replace(/^#\/admin\//.test(after) ? after : '#/admin/overview'); }
        else location.replace(after && !after.startsWith('#/admin') ? after : '#/found');
      } catch (er) { err.textContent = er.message; b.disabled = false; }
    });
    pageBar(reg ? 'Create account' : 'Log in'); v.replaceChildren(msg ? el('p', { class: 'muted' }, msg) : null, form,
      el('button', { class: 'btn block', onclick: () => { reg = !reg; err.textContent = ''; draw(); } }, reg ? 'I already have an account' : 'New here? Create an account'));
  }
  draw();
});

route(/^\/account$/, 'My account', async (v) => {
  const postButtons = () => [
    el('a', { class: 'btn primary block', href: '#/post/found' }, icon('cube'), postTitle('found')),
    el('a', { class: 'btn block', href: '#/post/lost' }, icon('search'), postTitle('lost'))];
  if (!loggedIn()) {
    pageBar('Account');
    return v.replaceChildren(el('div', { class: 'center tight' }, icon('account'), 'Browsing is open to everyone. Log in to post items, edit your listings and send messages.'),
      el('a', { class: 'btn primary block', href: '#/login', onclick: forgetAfter }, 'Log in or create account'), el('div', { class: 'space' }), postButtons());
  }
  const u = store.user; const j = await api('/listings' + qs({ mine: 'true', pageSize: 50 }));
  const changePw = async () => {
    const cur = prompt('Current password'); if (!cur) return; const nw = prompt('New password (at least 8 characters)'); if (!nw) return;
    try { const r = await api('/auth/change-password', { method: 'POST', body: { currentPassword: cur, newPassword: nw } }); store.set(r.accessToken, r.refreshToken); toast('Password changed.'); } catch (e) { toast(e.message); } };
  v.replaceChildren(el('div', { class: 'me' }, el('i', {}, u.displayName[0].toUpperCase()), el('div', {}, u.displayName, el('div', { class: 'muted' }, u.email))),
    postButtons(), el('div', { class: 'space' }),
    isAdmin() ? el('a', { class: 'link', href: '#/admin/overview', onclick: () => switchView('admin') }, icon('shield'), 'Admin view', icon('chevron', 'end')) : null,
    el('a', { class: 'link', href: '#/notifications' }, icon('bell'), 'Notifications', unread ? el('span', { class: 'pill end' }, unread) : icon('chevron', 'end')),
    el('a', { class: 'link', href: '#/messages' }, icon('chat'), 'Messages', icon('chevron', 'end')),
    el('h2', {}, 'My listings'), el('div', { class: 'list' }, j.items.length ? j.items.map((l) => card(l, { status: true })) : el('div', { class: 'center muted' }, 'You have not posted anything yet.')),
    el('button', { class: 'btn block far', onclick: changePw }, 'Change password'), el('button', { class: 'btn block', onclick: logout }, 'Log out'));
});

route(/^\/logout$/, '', logout);

// ---- messages ----------------------------------------------------------------------------------
route(/^\/messages$/, 'Messages', async (v) => {
  if (!loggedIn()) return needLogin();
  const j = await api('/conversations');
  v.replaceChildren(el('div', { class: 'list' }, j.items.length ? j.items.map((c) => el('a', { class: 'item', href: '#/chat/' + c.id },
    el('div', { class: 'body' }, el('div', { class: 't' }, el('span', {}, c.otherName), c.unread ? el('span', { class: 'pill' }, c.unread + ' new') : null), el('div', { class: 'd' }, c.listingTitle), el('div', { class: 'd' }, c.lastMessage || '')))) : el('div', { class: 'center muted' }, 'No private messages yet.')));
});
route(/^\/chat\/(new\/)?([0-9a-f-]{36})$/, 'Private message', async (v, isNew, id) => {
  if (!loggedIn()) return needLogin('Log in to send a private message.');
  let cid = isNew ? (await api(`/listings/${id}/conversations`)).conversationId : id; let blocked = false, timer;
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
if (loggedIn() && !inAdmin()) checkRole().catch(() => {}); // picks up a role that changed since the last visit
