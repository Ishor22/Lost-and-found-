'use strict';
// Admin panel. Same look and building blocks as the website (site.css, common.js); only the functions differ.
// Hiding pages here is only for convenience: every /admin request is checked on the server.
let token = sessionStorage.getItem('fl_admin_token');

Object.assign(ICONS, {
  overview: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
  people: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
  demo: 'M17.63 5.84C17.27 5.33 16.67 5 16 5L5 5.01C3.9 5.01 3 5.9 3 7v10c0 1.1.9 1.99 2 1.99L16 19c.67 0 1.27-.33 1.63-.84L22 12l-4.37-6.16z',
  flag: 'M14.4 6L14 4H5v17h2v-7h5.6l.4 2h7V6z',
  logout: 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z',
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  mail: 'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z',
});

async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(API + path, { method, body: body && JSON.stringify(body),
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
  } catch { throw new Error('Cannot reach the server. Check your internet connection.'); }
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (res.status === 401 && token) { signOut('Session expired. Please log in again.'); throw new Error('Session expired'); }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
function signOut(message = '') { token = null; sessionStorage.removeItem('fl_admin_token'); people.clear(); emails.clear(); loginPage(message); }

// Details already seen in a list (the server has no page for a single user, and listings do not carry the owner's email).
const people = new Map(), emails = new Map();
const STATUS = { '': 'Any status', active: 'Active', returned: 'Returned', closed: 'Closed' };
const day = (d) => new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---- questions, in the same sheet as the website's sorting menu -------------------------
/** Resolves to null when cancelled, otherwise to the text typed ('' when there is no text field). */
function ask({ title, text, ok, danger = false, input, min = 0 }) {
  return new Promise((done) => {
    const field = input ? el('input', { 'aria-label': input, placeholder: input, maxlength: 300, minlength: min || null, required: min > 0 }) : null;
    let answer = null;
    const form = el('form', { onsubmit: (e) => { e.preventDefault(); answer = field ? field.value.trim() : ''; if (field && answer.length < min) { answer = null; return; } d.close(); } },
      el('h2', {}, title), text ? el('p', {}, text) : null, field,
      el('div', { class: 'two' }, el('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Cancel'), el('button', { type: 'submit', class: 'btn ' + (danger ? 'stop' : 'primary') }, ok)));
    const d = el('dialog', { class: 'sheet ask', 'aria-label': title, onclick: (e) => { if (e.target === d) d.close(); } }, form);
    d.addEventListener('close', () => { d.remove(); done(answer); });
    document.body.append(d); d.showModal();
  });
}
function choose(label, options, current, onPick) {
  const d = el('dialog', { class: 'sheet', 'aria-label': label, onclick: (e) => { if (e.target === d) d.close(); } },
    Object.entries(options).map(([k, l]) => el('button', { class: 'o', 'aria-pressed': String(k === current), onclick: () => { d.close(); onPick(k); } }, el('span', {}, l), k === current ? icon('check', 'tick') : null)));
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
}
/** Button that runs `fn`, shows any error, and can be used again unless the page changed. */
const act = (label, cls, fn) => el('button', { class: 'btn ' + cls, onclick: async (e) => {
  const b = e.currentTarget; b.disabled = true;
  try { await fn(); } catch (er) { if (token) toast(er.message); }
  b.disabled = false;
} }, label);

// ---- frame --------------------------------------------------------------------------
const MENU = [['overview', 'Overview', 'overview'], ['found', 'Found Listings', 'cube'], ['lost', 'Lost Listings', 'search'], ['demo', 'Demo Listings', 'demo'], ['users', 'Users', 'people'], ['reports', 'Reports', 'flag']];
function drawChrome(section, title) {
  const link = ([k, label, ic]) => el('a', { href: '#/' + k, 'aria-current': k === section ? 'page' : null }, icon(k === 'found' && k !== section ? 'cubeOutline' : ic), label, k === section ? icon('check', 'tick') : null);
  drawDrawer('Admin Panel', [...MENU.map(link), el('a', { href: '#/logout' }, icon('logout'), 'Logout')]);
  const tab = (k, label, kids) => el('a', { href: '#/' + k, 'aria-current': k === section ? 'page' : null }, kids(k === section, label));
  $('#tabs').hidden = !['found', 'lost'].includes(section);
  $('#tabs').replaceChildren(
    tab('found', 'Found Listings', (on, l) => [icon(on ? 'cube' : 'cubeOutline'), l]),
    tab('lost', 'Lost Listings', (on, l) => [on ? icon('search') : null, l, icon('arrow', 'arrow')]));
  $('#bar').className = section ? 'home' : '';
  if (section) {
    $('#bar').replaceChildren(
      el('button', { id: 'menuBtn', class: 'ib', 'aria-label': 'Menu', 'aria-expanded': 'false', onclick: () => setDrawer(true) }, icon('menu')),
      el('h1', {}, 'FOUND & LOST'),
      el('a', { id: 'acct', class: 'ib', href: '#/account', 'aria-label': 'My account' }, icon('account')));
  } else backBar(title, () => (visited > 1 ? history.back() : go('#/overview')));
}
function backBar(title, onBack) {
  $('#bar').className = '';
  $('#bar').replaceChildren(el('button', { class: 'ib', 'aria-label': 'Back', onclick: onBack }, icon('back')), el('h1', {}, title));
}
const band = (title, sub, ...more) => el('div', { class: 'band' }, el('h2', {}, title), el('p', {}, sub), more);
const empty = (ic, text) => el('div', { class: 'center' }, icon(ic), text);

function loginPage(message = '') {
  ++turn; setDrawer(false); document.querySelectorAll('dialog').forEach((d) => d.remove());
  $('#tabs').hidden = true; $('#drawer').replaceChildren();
  backBar('Admin log in', () => { location.href = '/'; });
  const err = el('p', { id: 'loginError', class: 'error', role: 'alert' }, message);
  const email = el('input', { name: 'email', type: 'email', autocomplete: 'username', required: true }), pw = el('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const b = el('button', { class: 'btn primary block', type: 'submit' }, 'Log in');
  const form = tieLabels(el('form', { id: 'loginForm', novalidate: true }, el('label', {}, 'Email'), email, el('label', {}, 'Password'), pw, err, b));
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; b.disabled = true;
    try {
      const r = await api('/auth/login', { method: 'POST', body: { email: email.value.trim(), password: pw.value } });
      if (r.user.role !== 'admin') throw new Error('This account is not an administrator');
      token = r.accessToken; sessionStorage.setItem('fl_admin_token', token); render();
    } catch (er) { err.textContent = er.message; b.disabled = false; }
  });
  $('#view').replaceChildren(el('div', { class: 'page' }, el('p', { class: 'muted' }, 'For administrators of Found & Lost.'), form));
  window.scrollTo(0, 0);
}

// ---- router ----------------------------------------------------------------------------
const routes = []; let visited = 0, turn = 0;
const route = (re, title, fn) => routes.push([re, title, fn]);
const go = (h) => { location.hash = h; };
async function render() {
  const path = location.hash.slice(1) || '/overview';
  if (path === '/logout') { history.replaceState(null, '', '#/overview'); return signOut(); }
  if (!token) return loginPage();
  setDrawer(false); document.querySelectorAll('dialog').forEach((d) => d.remove());
  for (const [re, title, fn] of routes) {
    const m = path.match(re);
    if (!m) continue;
    const mine = ++turn; // a slow page must not overwrite the one opened after it
    const section = MENU.find(([k]) => path === '/' + k)?.[0];
    drawChrome(section, title);
    const v = el('div', { class: section || !['My account', 'User'].includes(title) ? '' : 'page' }, el('div', { class: 'center muted' }, 'Loading…'));
    $('#view').replaceChildren(v); window.scrollTo(0, 0);
    try { await fn(v, ...m.slice(1)); }
    catch (e) { if (mine === turn) v.replaceChildren(el('div', { class: 'center' }, el('p', { class: 'error' }, e.message), el('button', { class: 'btn', onclick: render }, 'Try again'))); }
    return;
  }
  location.replace('#/overview');
}
window.addEventListener('hashchange', () => { visited++; render(); });

// ---- overview --------------------------------------------------------------------------
route(/^\/overview$/, '', async (v) => {
  const { stats: s } = await api('/admin/stats');
  const tile = (href, ic, label, note, n) => el('a', { class: 'item tile', href }, el('div', { class: 'pic' }, icon(ic)),
    el('div', { class: 'body' }, el('div', { class: 't' }, el('span', {}, label)), el('div', { class: 'd' }, note)), el('div', { class: 'n' }, n));
  const fact = (label, n) => el('div', {}, label, el('b', {}, n));
  v.replaceChildren(
    band('Overview', 'Manage listings and users.'),
    el('div', { class: 'sec plain' }, el('h3', {}, 'Manage')),
    el('div', { class: 'home-list' }, el('div', { class: 'tiles' },
      tile('#/found', 'cube', 'Found Listings', 'Posted by users', s.found_total),
      tile('#/lost', 'search', 'Lost Listings', 'Posted by users', s.lost_total),
      tile('#/demo', 'demo', 'Demo Listings', `${s.demo_found} found, ${s.demo_lost} lost`, s.demo_found + s.demo_lost),
      tile('#/users', 'people', 'Users', s.suspended_users ? `${s.suspended_users} suspended` : 'Registered accounts', s.users),
      tile('#/reports', 'flag', 'Reports', 'Waiting for review', s.open_reports))),
    el('div', { class: 'sec plain' }, el('h3', {}, 'User listings')),
    el('div', { class: 'home-list' }, el('div', { class: 'facts' },
      fact('Active', s.active_listings), fact('Returned to owner', s.returned_listings), fact('Hidden by an admin', s.removed_listings), fact('New in the last 7 days', s.listings_last_7_days))));
});

// ---- listings --------------------------------------------------------------------------
const LISTS = {
  found: ['Found Listings', 'All found items on the website.', 'Recently Found', { type: 'found' }],
  lost: ['Lost Listings', 'All lost items on the website.', 'Recently Lost', { type: 'lost' }],
  demo: ['Demo Listings', 'Examples only, not real items.', 'All demo items', { demo: 'true' }],
  all: ['All Listings', 'Found and lost items together.', 'Newest first', {}],
};
/** Search field that calls `onSearch` shortly after typing stops. */
function searchBox(hint, value, onSearch) {
  const i = el('input', { type: 'search', placeholder: hint, 'aria-label': hint, value }); let t;
  i.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => onSearch(i.value.trim()), 350); });
  return el('div', { class: 'search' }, icon('search'), i);
}
/** List with "Load more"; answers to an outdated search are ignored. */
function pager(fetchPage, draw, none) {
  const list = el('div', { class: 'list' }); let page = 1, run = 0, shown = 0;
  const more = el('button', { class: 'btn block', hidden: true, onclick: () => load(false) }, 'Load more');
  async function load(reset = true) {
    const mine = ++run;
    if (reset) { page = 1; shown = 0; more.hidden = true; }
    try {
      const items = await fetchPage(page);
      if (mine !== run) return;
      if (reset) list.replaceChildren();
      list.append(items.map(draw)); page++; shown += items.length;
      if (!shown) list.append(none());
      more.hidden = items.length < 50; // the server sends 50 at a time
    } catch (e) { if (mine === run) list.replaceChildren(el('p', { class: 'error center' }, e.message)); }
  }
  return { list, more, load };
}
async function removeListing(l) {
  const sure = await ask({ title: `Delete “${l.title}”?`, text: 'The listing and its photo are deleted. This cannot be undone.', ok: 'Delete', danger: true });
  if (sure === null) return false;
  await api('/listings/' + l.id, { method: 'DELETE' }); toast('Listing deleted.'); return true;
}
route(/^\/(found|lost|demo|all)(?:\/(.+))?$/, 'Listings', async (v, kind, owner) => {
  const [title, sub, recent, filter] = LISTS[kind];
  const state = { q: owner ? decodeURIComponent(owner) : '', status: '' };
  const p = pager(async (page) => (await api('/admin/listings' + qs({ ...filter, q: state.q, status: state.status, page }))).items, (l) => {
    emails.set(l.id, l.ownerEmail);
    const c = card(l, { status: true, note: l.isDemo ? null : `${ago(l.createdAt)} · ${l.ownerEmail}` });
    return kind !== 'demo' ? c : el('div', { class: 'row' }, c, el('button', { class: 'trash', 'aria-label': 'Delete ' + l.title, onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { if (await removeListing(l)) return p.load(); } catch (er) { toast(er.message); } b.disabled = false; } }, icon('trash')));
  }, () => empty('image', state.q || state.status ? 'Nothing matches your search.' : kind === 'demo' ? 'There are no demo listings.' : 'No listings yet.'));
  const status = el('button', { class: 'sort', onclick: () => choose('Status', STATUS, state.status, (s) => { state.status = s; status.firstChild.textContent = STATUS[s]; p.load(); }) }, STATUS[''], icon('drop'));
  v.replaceChildren(
    band(title, sub, searchBox('Search title or owner email…', state.q, (q) => { state.q = q; p.load(); })),
    el('div', { class: 'sec' }, el('h3', {}, recent), status),
    el('div', { class: 'home-list' }, kind === 'demo' ? act([icon('trash'), 'Delete all demo listings'], 'warn block', async () => {
      const { stats: s } = await api('/admin/stats'); const n = s.demo_found + s.demo_lost;
      if (!n) return toast('There are no demo listings.');
      if ((await ask({ title: `Delete all ${plural(n, 'demo listing')}?`, text: 'Real listings from users are not affected. Demo listings are not added again.', ok: 'Delete all', danger: true })) === null) return;
      const { deleted } = await api('/admin/demo-listings', { method: 'DELETE' });
      toast(`${plural(deleted, 'demo listing')} deleted. Real listings were not touched.`); await p.load();
    }) : null, p.list, p.more));
  await p.load();
});

route(/^\/item\/([0-9a-f-]{36})$/, 'Item Details', async (v, id) => {
  const { listing: l } = await api('/listings/' + id);
  if (!document.contains(v)) return;
  const kind = l.type === 'lost' ? 'Lost' : 'Found', phone = l.contact.phone, email = emails.get(l.id);
  const post = (path, body, msg) => async () => { await api(`/admin/listings/${l.id}/${path}`, { method: 'POST', body }); toast(msg); render(); };
  const hide = async () => {
    const reason = await ask({ title: 'Hide this listing?', text: 'It disappears from the website. The owner sees your reason.', input: 'Reason', min: 3, ok: 'Hide', danger: true });
    if (reason !== null) await post('remove', { remove: true, reason }, 'Listing hidden.')();
  };
  const del = act('Delete listing', 'danger block', async () => { if (await removeListing(l)) (visited > 1 ? history.back() : go('#/' + (l.isDemo ? 'demo' : l.type))); });
  const fact = (ic, text) => el('div', { class: 'fact' }, icon(ic), el('span', {}, text));
  v.className = 'detail' + (l.imageUrl ? ' has-photo' : '');
  v.replaceChildren(
    l.imageUrl ? el('button', { class: 'photo', onclick: () => zoomPhoto(l), 'aria-label': 'Open photo full screen' }, el('img', { src: l.imageUrl, alt: l.title })) : null,
    el('div', { class: 'info' },
      el('h2', {}, l.title, l.isDemo ? el('span', { class: 'demo' }, 'DEMO') : null, l.removedAt ? el('span', { class: 'pill bad' }, 'hidden') : null, l.status !== 'active' ? el('span', { class: 'pill grey' }, l.status) : null),
      l.isDemo ? el('p', { class: 'notice' }, `This is a demo listing, shown as an example. It is not a real ${kind.toLowerCase()} item. `, el('a', { href: '/photo-credits.txt' }, 'Photo credits')) : null,
      fact('pin', placeText(l.location, true)),
      l.eventDate ? fact('calendar', `${kind}: ${longDate(l.eventDate)}`) : null,
      l.isDemo ? null : fact('account', email ? `${l.posterName} (${email})` : l.posterName),
      phone ? fact('call', phone + (l.contact.showPhone ? '' : ' (not shown to the public)')) : null,
      el('p', { class: 'desc' }, l.description || 'No description provided.'),
      l.removedReason ? el('p', { class: 'error' }, 'Hidden by an admin: ' + l.removedReason) : null,
      el('b', {}, 'Manage listing'),
      l.isDemo ? null : [
        l.status === 'active' ? act('Mark as returned', 'primary block', post('status', { status: 'returned' }, 'Marked as returned.')) : act('Reopen', 'primary block', post('status', { status: 'active' }, 'Listing reopened.')),
        el('div', { class: 'two gap' },
          l.status === 'active' ? act('Close', '', post('status', { status: 'closed' }, 'Listing closed.')) : null,
          l.removedAt ? act('Show again', '', post('remove', { remove: false }, 'Listing is visible again.')) : act('Hide', '', hide))],
      del,
      el('div', { class: 'by' }, `${kind} item posted ${ago(l.createdAt)}`)));
});

// ---- users -----------------------------------------------------------------------------
// example.com is reserved for tests and can never be a real person's address.
const isTest = (u) => /@example\.(com|org|net)$/i.test(u.email);
const tags = (u) => [u.role === 'admin' ? el('span', { class: 'pill' }, 'admin') : null, u.suspended ? el('span', { class: 'pill bad' }, 'suspended') : null, isTest(u) ? el('span', { class: 'pill grey' }, 'test') : null];
const initial = (u) => el('div', { class: 'who', 'aria-hidden': 'true' }, (u.displayName.trim()[0] || '?').toUpperCase());
route(/^\/users$/, '', async (v) => {
  let q = '';
  const p = pager(async (page) => (await api('/admin/users' + qs({ q, page }))).items, (u) => {
    people.set(u.id, u);
    return el('a', { class: 'item person', href: '#/user/' + u.id }, initial(u), el('div', { class: 'body' },
      el('div', { class: 't' }, el('span', {}, u.displayName), tags(u)), el('div', { class: 'd note' }, u.email), el('div', { class: 'd note' }, `${plural(u.listings, 'listing')} · joined ${day(u.createdAt)}`)));
  }, () => empty('people', 'No users found.'));
  v.replaceChildren(band('Users', 'People with an account.', searchBox('Search name or email…', '', (s) => { q = s; p.load(); })),
    el('div', { class: 'sec plain' }, el('h3', {}, 'Newest accounts')), el('div', { class: 'home-list' }, p.list, p.more));
  await p.load();
});
route(/^\/user\/([0-9a-f-]{36})$/, 'User', async (v, id) => {
  const u = people.get(id);
  if (!u) return location.replace('#/users'); // opened directly: pick the person from the list
  const set = async (suspended, reason) => { await api(`/admin/users/${id}/suspend`, { method: 'POST', body: { suspended, ...(reason ? { reason } : {}) } }); Object.assign(u, { suspended, suspendedReason: reason || null }); toast(suspended ? 'Account suspended.' : 'Account reinstated.'); render(); };
  const fact = (ic, text) => el('div', { class: 'fact' }, icon(ic), el('span', {}, text));
  v.className = 'detail';
  v.replaceChildren(el('div', { class: 'info' }, el('h2', {}, u.displayName, tags(u)),
    fact('mail', u.email), u.phone ? fact('call', u.phone) : null, fact('calendar', 'Joined ' + day(u.createdAt)), fact('cubeOutline', plural(u.listings, 'listing')),
    isTest(u) ? el('p', { class: 'notice' }, 'This address can only belong to a test account.') : null,
    u.suspended ? el('p', { class: 'error' }, 'Suspended' + (u.suspendedReason ? ': ' + u.suspendedReason : '')) : null,
    u.listings ? el('a', { class: 'btn primary block', href: '#/all/' + encodeURIComponent(u.email) }, 'View listings') : null,
    u.role === 'admin' ? el('p', { class: 'muted' }, 'Administrator accounts cannot be suspended.')
      : u.suspended ? act('Reinstate account', 'block', () => set(false))
      : act('Suspend account', 'warn block', async () => { const reason = await ask({ title: `Suspend ${u.displayName}?`, text: 'They are logged out and cannot use their account until you reinstate it.', input: 'Reason (optional)', ok: 'Suspend', danger: true }); if (reason !== null) await set(true, reason); })));
});

// ---- reports ---------------------------------------------------------------------------
route(/^\/reports$/, '', async (v) => {
  const names = { open: 'Open', resolved: 'Resolved', dismissed: 'Dismissed' }; let status = 'open';
  const list = el('div', { class: 'list' });
  const done = async (r, body, msg) => { await api(`/admin/reports/${r.id}/resolve`, { method: 'POST', body }); toast(msg); await load(); };
  const load = async () => {
    const { items } = await api('/admin/reports?status=' + status);
    list.replaceChildren(items.length ? items.map((r) => el('div', { class: 'item report' },
      el('div', { class: 't' }, r.targetType === 'listing' && r.targetLabel ? el('a', { href: '#/item/' + r.targetId }, r.targetLabel) : el('span', {}, r.targetLabel || 'Deleted ' + r.targetType), el('span', { class: 'pill grey' }, r.targetType)),
      el('p', { class: 'reason' }, r.reason), el('div', { class: 'd' }, `Reported by ${r.reporterEmail} · ${ago(r.createdAt)}`),
      r.adminNote ? el('div', { class: 'd' }, 'Note: ' + r.adminNote) : null,
      r.status === 'open' ? el('div', { class: 'two gap' },
        act('Resolve', 'primary', async () => { const note = await ask({ title: 'Resolve this report?', input: 'Note (optional)', ok: 'Resolve' }); if (note !== null) await done(r, { status: 'resolved', note }, 'Report resolved.'); }),
        act('Dismiss', '', () => done(r, { status: 'dismissed' }, 'Report dismissed.'))) : null)) : empty('flag', `No ${names[status].toLowerCase()} reports.`));
  };
  const pick = el('button', { class: 'sort', onclick: () => choose('Status', names, status, (s) => { status = s; pick.firstChild.textContent = names[s]; load().catch((e) => toast(e.message)); }) }, names[status], icon('drop'));
  v.replaceChildren(band('Reports', 'Problems reported by users.'), el('div', { class: 'sec' }, el('h3', {}, 'Newest reports'), pick), el('div', { class: 'home-list' }, list));
  await load();
});

// ---- account ---------------------------------------------------------------------------
route(/^\/account$/, 'My account', async (v) => {
  const { user: u } = await api('/auth/me');
  v.replaceChildren(el('div', { class: 'me' }, el('i', {}, u.displayName[0].toUpperCase()), el('div', {}, u.displayName, el('div', { class: 'muted' }, u.email))),
    el('a', { class: 'link', href: '/' }, icon('cube'), 'Open the website', icon('chevron', 'end')),
    el('button', { class: 'btn block far', onclick: () => signOut() }, 'Log out'));
});

visited = 1; render();
