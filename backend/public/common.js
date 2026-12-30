'use strict';
// Shared by the user pages (app.js) and the admin pages (admin/admin.js), so both always look the same.
const API = '/api/v1';
const CATS = [['mobile_phones','Mobile phones'],['wallets','Wallets'],['bags','Bags'],['documents','Documents'],['keys','Keys'],['jewelry','Jewelry'],['money','Money'],['vehicles','Vehicles'],['pets','Pets'],['other','Other']];
const $ = (s) => document.querySelector(s);
// DOM replaceChildren/append do not accept arrays or null: flatten them so views can be built declaratively.
for (const m of ['replaceChildren', 'append']) {
  const orig = Element.prototype[m];
  Element.prototype[m] = function (...kids) { return orig.apply(this, kids.flat(Infinity).filter((k) => k != null && k !== false)); };
}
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

const qs = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v != null && v !== '') p.set(k, v); const s = p.toString(); return s ? '?' + s : ''; };
const ago = (d) => { const m = Math.floor((Date.now() - new Date(d)) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + ' h ago' : m < 10080 ? Math.floor(m / 1440) + ' d ago' : new Date(d).toLocaleDateString(); };
const distText = (km) => (km == null ? null : km < 1 ? '< 1 km' : Math.round(km) + ' km'); // null = unknown, never invented

const shortLevel = (name) => name?.replace(/ (Sub-Metropolitan City|Metropolitan City|Rural Municipality|Municipality)$/, '');
// "New Baneshwor, Kathmandu" / "Pokhara, Kaski" / "Lalitpur", like the Android app. What the poster typed comes first.
function placeText(loc) {
  const level = shortLevel(loc.municipality);
  const parts = [loc.customPlace || loc.place || level, loc.district].filter(Boolean);
  return parts.filter((p, i) => parts.findIndex((x) => x.toLowerCase() === p.toLowerCase()) === i).join(', ') || loc.province || loc.label || 'Location not specified';
}

/** One line for a card: a long specific location is shortened, the district after it stays readable. */
function whereLine(text, district) {
  const tail = district && text.endsWith(', ' + district) ? ', ' + district : '';
  return el('div', { class: 'where' }, icon('pin'), el('span', {}, tail ? text.slice(0, -tail.length) : text), tail ? el('span', { class: 'tail' }, tail) : null);
}

// ---- icons (Material, same as the app) ----------------------------------------
const ICONS = {
  menu: 'M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z',
  download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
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
  shield: 'M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  clock: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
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

function setDrawer(open) {
  const was = !$('#drawer').hidden;
  $('#drawer').hidden = !open; $('#scrim').hidden = !open; $('#menuBtn')?.setAttribute('aria-expanded', open);
  if (open) $('#drawer a[aria-current]')?.focus(); else if (was) $('#menuBtn')?.focus();
}
$('#scrim').addEventListener('click', () => setDrawer(false));
$('#drawer').addEventListener('click', (e) => { if (e.target.closest('a')) setDrawer(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrawer(false); });

/** Ties each label to the field after it, so tapping a label works and screen readers announce it. */
let fieldId = 0;
function tieLabels(form) {
  form.querySelectorAll('label + input, label + select, label + textarea').forEach((f) => { f.id ||= 'f' + ++fieldId; f.previousElementSibling.htmlFor = f.id; });
  return form;
}
// ---- pictures: a photo of the item, or a sample picture that is always marked as SAMPLE ---------
const hasPicture = (l) => !!(l.imageUrl || l.sample);
const sampleBadge = () => el('span', { class: 'sample' }, 'SAMPLE');
const sampleNote = (l) => (l.sample ? el('p', { class: 'notice' }, 'Sample picture. It only shows the kind of item and is not a photo of this item.') : null);
const bigPhoto = (l) => (l.imageUrl ? el('button', { class: 'photo', onclick: () => zoomPhoto(l), 'aria-label': 'Open photo full screen' }, el('img', { src: l.imageUrl, alt: l.title }))
  : l.sample ? el('div', { class: 'photo is-sample' }, el('img', { src: l.sample.url, alt: 'Sample picture: ' + l.sample.name }), sampleBadge()) : null);
// ---- listing card (the same for found and lost) -------------------------------------
function card(l, { status = false, note = null, base = '#/item/' } = {}) {
  const d = distText(l.distanceKm);
  return el('a', { class: 'item', href: base + l.id },
    el('div', { class: 'pic' }, l.thumbUrl || l.sample ? el('img', { src: l.thumbUrl || l.sample.url, alt: '', loading: 'lazy', width: 96, height: 96 }) : icon('image'), l.isDemo ? el('span', { class: 'demo' }, 'DEMO') : l.sample ? sampleBadge() : null),
    el('div', { class: 'body' },
      el('div', { class: 't' }, el('span', {}, l.title), l.removedAt && note ? el('span', { class: 'pill bad' }, 'hidden') : null, status && l.status !== 'active' ? el('span', { class: 'pill grey' }, l.status) : null, d ? el('span', { class: 'pill' }, d) : null),
      whereLine(placeText(l.location), l.location.district),
      note ? el('div', { class: 'd note' }, note) : l.description ? el('div', { class: 'd' }, l.description) : null));
}

const localDay = (t) => { const d = new Date(t); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
const longDate = (d) => new Date(d + 'T00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
/** Opens the photo full screen; a tap closes it. */
function zoomPhoto(l) { const z = el('dialog', { class: 'full', 'aria-label': 'Photo', onclick: () => z.close() }, el('img', { src: l.imageUrl, alt: l.title })); z.addEventListener('close', () => z.remove()); document.body.append(z); z.showModal(); }
/** Menu item for everybody; its page (download.html) needs no login. */
const downloadLink = () => el('a', { href: '/download' }, icon('download'), 'Download App');
const legalLinks = () => el('p', { class: 'legal' }, el('a', { href: '/privacy-policy' }, 'Privacy Policy'), ' · ', el('a', { href: '/terms' }, 'Terms of Use'));
/** Side menu: green header with the logo, links, footer. */
function drawDrawer(tagline, links) {
  $('#drawer').replaceChildren(
    el('div', { class: 'dh' }, icon('cube'), el('strong', {}, 'FOUND & LOST'), el('span', {}, tagline)),
    el('div', { class: 'dl' }, links),
    el('div', { class: 'df' }, icon('heart'), 'Powered by Found & Lost', legalLinks()));
}
