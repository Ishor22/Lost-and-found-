import type { Server } from 'http';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { query } from '../src/db';
import { seedDemoListings } from '../src/lib/demo';
import { loc, newAdmin, newUser, png, pool, post, resetDb } from './helpers';

// Drives the real website in Chrome. Set CHROME_PATH when Chrome is not installed in the usual place.
let server: Server; let browser: Browser; let base: string; const errors: string[] = [];
const MOBILE = { width: 390, height: 844 }; const DESKTOP = { width: 1280, height: 800 };

async function open(hash = '', viewport = MOBILE): Promise<Page> {
  const ctx = await browser.newContext({ viewport });
  const p = await ctx.newPage(); p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) errors.push(m.text()); });
  await p.goto(base + hash); await p.waitForLoadState('networkidle');
  return p;
}
const cards = (p: Page) => p.locator('.home-list .item');
const login = async (p: Page, email: string) => {
  await p.goto(base + '/#/login'); await p.locator('input[type=email]').fill(email);
  await p.locator('input[type=password]').fill('password123'); await p.locator('main form button').first().click();
  await p.waitForFunction(() => !location.hash.includes('login'));
};

beforeAll(async () => {
  await resetDb(); await seedDemoListings();
  base = process.env.PUBLIC_BASE_URL!; // photo links use this address, so the server must listen on it
  server = createApp().listen(Number(new URL(base).port));
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
});
afterAll(async () => { await browser?.close(); server?.close(); await pool.end(); });

describe('website', () => {
  it('opens on Found Items with the header, search, sorting and labelled demo cards', async () => {
    const p = await open();
    expect(await p.locator('#bar h1').textContent()).toBe('FOUND & LOST');
    expect(await p.locator('.band h2').textContent()).toBe('Found Items');
    expect(await p.locator('.sec h3').textContent()).toBe('Recently Found');
    expect(await p.locator('.sort').textContent()).toBe('Newest first');
    expect(await cards(p).count()).toBe(10);
    expect(await cards(p).locator('.demo').count()).toBe(10);
    expect(await cards(p).locator('.pill').count()).toBe(0); // no area chosen: no distance
    expect(await p.locator('.pic img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  });
  it('side menu has only Found Item and Lost Item, and leads to the lost page with the same layout', async () => {
    const p = await open();
    await p.locator('#menuBtn').click();
    expect(await p.locator('#drawer a').allTextContents()).toEqual(['Found Item', 'Lost Item']);
    await p.locator('#drawer a').nth(1).click();
    await p.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Lost Items');
    await p.waitForFunction(() => document.querySelectorAll('.home-list .item').length === 10);
    expect(await p.locator('#drawer').isHidden()).toBe(true);
    expect(await p.locator('.search input').getAttribute('placeholder')).toBe('Search lost items…');
    expect(await p.locator('.sec h3').textContent()).toBe('Recently Lost');
  });
  it('searches', async () => {
    const p = await open();
    await p.locator('.search input').fill('suitcase');
    await p.waitForFunction(() => document.querySelectorAll('.home-list .item').length === 1);
    expect(await cards(p).locator('.t').textContent()).toContain('Black Suitcase');
  });
  it('shows approximate distances once an area is chosen, nearest first', async () => {
    const p = await open();
    await p.locator('.sort').click(); await p.getByText('Nearby first').click();
    await p.locator('.page input[type=search]').fill('Koteshwor');
    await p.locator('.opt', { hasText: 'Koteshwor' }).first().click();
    await p.waitForFunction(() => document.querySelectorAll('.home-list .item .pill').length === 10);
    const km = (await p.locator('.home-list .item .pill').allTextContents()).map((t) => (t.startsWith('<') ? 0 : parseInt(t, 10)));
    expect(km).toEqual([...km].sort((a, b) => a - b));
    expect(await p.locator('.sort').textContent()).toBe('Nearby first');
  });
  it('demo details show photo, place, date and notice but no way to contact anyone', async () => {
    const p = await open();
    await cards(p).filter({ hasText: 'Black Wallet' }).click();
    await p.locator('.info h2').waitFor();
    expect(await p.locator('.info').textContent()).toMatch(/Black Wallet.*DEMO.*not a real found item.*New Baneshwor, Kathmandu.*Found: /s);
    expect(await p.locator('.photo img').isVisible()).toBe(true);
    expect(await p.locator('.info .btn').evaluateAll((b) => b.map((x) => [x.textContent, (x as HTMLButtonElement).disabled]))).toEqual([['Message', true], ['Call', true]]);
    expect(await p.locator('#bar a, a[href^="tel:"]').count()).toBe(0);
    await p.locator('#bar button').click();
    await p.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Found Items');
  });
  it('real listings offer only what the poster allowed; messaging asks for login, then works', async () => {
    const owner = await newUser('Owner'); const buyer = await newUser('Buyer');
    const both = (await post(owner, { type: 'found', title: 'Red helmet', contactPreference: 'both', phone: '9800000000', locationId: String(await loc('Thamel')) }, await png())).body.listing;
    const phone = (await post(owner, { type: 'found', title: 'Grey cap', contactPreference: 'phone', phone: '9800000000' })).body.listing;
    const p = await open('/#/item/' + both.id);
    expect(await p.locator('.info .btn').allTextContents()).toEqual(['Message', 'Call']);
    expect(await p.locator('.info a.btn').getAttribute('href')).toBe('tel:9800000000');
    expect(await p.locator('.demo').count()).toBe(0);
    await p.locator('.info button.btn').click();
    await p.waitForFunction(() => location.hash === '#/login');
    await p.locator('input[type=email]').fill(buyer.email); await p.locator('input[type=password]').fill('password123');
    await p.locator('main form button').first().click();
    await p.locator('textarea').fill('Is this mine?'); await p.locator('textarea').press('Tab'); await p.getByRole('button', { name: 'Send' }).click();
    await p.locator('.bubble.mine').waitFor();
    await p.goto(base + '/#/item/' + phone.id); await p.locator('.info h2').waitFor();
    await p.waitForFunction(() => document.querySelector('.info h2')?.textContent === 'Grey cap');
    expect(await p.locator('.info .btn').allTextContents()).toEqual(['Message', 'Call']);
    expect(await p.locator('.info button.btn').isDisabled()).toBe(true); // Message
    expect(await p.locator('.info a.btn').getAttribute('href')).toBe('tel:9800000000');
    await p.getByText('The poster prefers phone calls.').waitFor();
  });
  it('posts an item with a photo, and only the owner gets the management buttons', async () => {
    const u = await newUser('Poster'); const p = await open();
    await login(p, u.email);
    await p.locator('#acct').click(); await p.getByText('Post Lost Item').click();
    await p.locator('main form input').first().waitFor();
    await p.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: await png() });
    await p.getByLabel('Item name *').fill('Yellow raincoat');
    await p.locator('main form button[type=submit], main form .btn.primary').last().click();
    await p.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Lost Items');
    await cards(p).filter({ hasText: 'Yellow raincoat' }).click();
    await p.getByText('Manage your listing').waitFor();
    expect(await p.locator('.photo img').isVisible()).toBe(true);
    const visitor = await open(new URL(p.url()).hash ? '/' + new URL(p.url()).hash : '');
    await visitor.locator('.info h2').waitFor();
    expect(await visitor.getByText('Manage your listing').count()).toBe(0);
  });
  it('never scrolls sideways on phones or desktops', async () => {
    const [d] = await query('SELECT id FROM listings WHERE is_demo LIMIT 1');
    await Promise.all([{ width: 320, height: 640 }, MOBILE, DESKTOP].map(async (v) => {
      for (const h of ['/#/found', '/#/lost', '/#/item/' + d.id, '/#/login', '/#/account', '/#/post/found']) {
        const p = await open(h, v);
        expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${v.width} ${h}`).toBeLessThanOrEqual(0);
        await p.context().close();
      }
    }));
  }, 60000);
  describe('select area, + button, message and call', () => {
    const choose = (p: Page, label: string, option: string) => p.locator('dialog.areas').getByLabel(label).selectOption({ label: option });
    const titles = (p: Page) => p.locator('.home-list .item .t').allTextContents();
    const listed = (p: Page, n: number) => p.waitForFunction((x) => document.querySelectorAll('.home-list .item').length === x, n);
    const signIn = async (p: Page, email: string) => { await p.locator('input[type=email]').fill(email); await p.locator('input[type=password]').fill('password123'); await p.locator('main form button').first().click(); };
    const barTitle = (p: Page, t: string) => p.waitForFunction((x) => document.querySelector('#bar h1')?.textContent === x, t);
    const say = async (p: Page, text: string) => { await p.locator('textarea').fill(text); await p.getByRole('button', { name: 'Send' }).click(); await p.locator('.bubble.mine', { hasText: text }).waitFor(); };

    it('filters both lists by province, district and municipality, keeps the area, and can change and clear it', async () => {
      const u = await newUser();
      for (const [type, title, place] of [['found', 'Area kettle', 'Thamel'], ['lost', 'Area kettle', 'Thamel'], ['found', 'Area lamp', 'Lakeside (Pokhara)']]) await post(u, { type, title, locationId: String(await loc(place)) });
      const p = await open(); const area = p.getByRole('button', { name: 'Select Area' });
      const all = await cards(p).count();
      const box = (await area.boundingBox())!; expect(box.x + box.width).toBeGreaterThan(360); expect(box.y).toBeLessThan(120); // top right
      await area.click();
      const d = p.locator('dialog.areas');
      await d.locator('option', { hasText: 'Bagmati Province' }).waitFor({ state: 'attached' });
      expect(await d.getByLabel('Province').locator('option').count()).toBe(8); // 7 provinces
      expect([await d.getByLabel('District').isDisabled(), await d.getByLabel('Municipality').isDisabled(), await d.getByText('Show items').isDisabled()]).toEqual([true, true, true]);
      await choose(p, 'Province', 'Gandaki Province'); await choose(p, 'District', 'Kaski');
      await choose(p, 'Province', 'Bagmati Province'); // a new province resets the district
      expect(await d.locator('option', { hasText: /^Kaski$/ }).count()).toBe(0);
      expect(await d.getByLabel('Municipality').isDisabled()).toBe(true);
      await choose(p, 'District', 'Kathmandu'); await choose(p, 'Municipality', 'Kathmandu Metropolitan City');
      await d.getByText('Show items').click();
      expect(await p.locator('.chosen span').textContent()).toBe('Kathmandu Metropolitan City, Kathmandu, Bagmati Province');
      await cards(p).filter({ hasText: 'Area kettle' }).waitFor();
      expect(await titles(p)).not.toContain('Area lamp');
      for (const w of await p.locator('.where').allTextContents()) expect(w).toContain('Kathmandu');
      await p.locator('#tabs a').nth(1).click(); await p.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Lost Items'); // kept on the other page
      expect(await p.locator('.chosen').isVisible()).toBe(true); await cards(p).filter({ hasText: 'Area kettle' }).waitFor();
      await p.reload(); await p.locator('.chosen').waitFor(); await p.goto(base + '/#/found'); await p.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Found Items');
      await area.click(); await d.locator('option:checked', { hasText: 'Kathmandu Metropolitan City' }).waitFor({ state: 'attached' }); // shows the current choice
      await choose(p, 'Province', 'Gandaki Province'); await d.getByText('Show items').click(); // a province alone is enough
      await cards(p).filter({ hasText: 'Area lamp' }).waitFor(); expect(await titles(p)).not.toContain('Area kettle');
      await p.getByRole('button', { name: 'Clear area' }).click(); await listed(p, all); expect(await p.locator('.chosen').count()).toBe(0);
      await area.click(); await choose(p, 'Province', 'Karnali Province'); await choose(p, 'District', 'Dolpa'); await d.getByText('Show items').click();
      await p.getByText('No found items in Dolpa yet.').waitFor(); await p.getByRole('button', { name: 'Show all areas' }).click(); await listed(p, all);
      expect(all).toBeGreaterThan(10);
    });
    it('the + button opens the form of the open page at once, after the login when signed out', async () => {
      const u = await newUser(); const p = await open();
      await p.getByRole('link', { name: 'Post Found Item' }).click(); await barTitle(p, 'Log in');
      await p.goBack(); await p.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Found Items'); // back is not a trap
      await p.locator('#tabs a').nth(1).click(); await p.getByRole('link', { name: 'Post Lost Item' }).click(); await barTitle(p, 'Log in');
      await signIn(p, u.email); await barTitle(p, 'Post Lost Item');
      await p.goto(base + '/#/found'); await p.getByRole('link', { name: 'Post Found Item' }).click(); await barTitle(p, 'Post Found Item');
      expect(await p.locator('dialog').count()).toBe(0); expect(await p.locator('#fab').isHidden()).toBe(true);
      await p.getByLabel('Item name *').fill('Plus button hat'); await p.locator('main form button[type=submit]').click();
      await cards(p).filter({ hasText: 'Plus button hat' }).waitFor();
      expect(await p.locator('.band h2').textContent()).toBe('Found Items');
    });
    it('an administrator who logs in through + gets the form too; an abandoned one is forgotten', async () => {
      const a = await newAdmin(); const p = await open();
      await p.locator('#fab').click(); await barTitle(p, 'Log in'); await signIn(p, a.email); await barTitle(p, 'Post Found Item');
      const q = await open(); await q.locator('#fab').click(); await barTitle(q, 'Log in'); await q.goBack();
      await q.locator('#acct').click(); await q.getByText('Log in or create account').click(); await signIn(q, a.email);
      await q.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Overview');
      expect(await q.locator('#fab').isHidden()).toBe(true);
    });
    it('the last card, tabs and area button stay clear of the + button', async () => {
      await Promise.all([{ width: 320, height: 568 }, MOBILE, DESKTOP].map(async (v) => {
        const p = await open('', v); await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        const [fab, last, tabs] = await Promise.all(['#fab', '.home-list .item:last-child', '#tabs'].map(async (s) => (await p.locator(s).last().boundingBox())!));
        expect(fab.x + fab.width).toBeLessThanOrEqual(v.width); expect(fab.y + fab.height, `${v.width} tabs`).toBeLessThanOrEqual(tabs.y);
        expect(last.y + last.height <= fab.y || last.x + last.width <= fab.x, `${v.width} card`).toBe(true);
      }));
    });
    it('a listing without a shared number has Call greyed out; lists never contain numbers; owners get neither button', async () => {
      const o = await newUser(); const hidden = (await post(o, { type: 'found', title: 'Quiet scarf', contactPreference: 'both', phone: '9811112222', showPhone: 'false' })).body.listing;
      await post(o, { type: 'found', title: 'Loud scarf', contactPreference: 'both', phone: '9833334444' });
      const p = await open('/#/item/' + hidden.id); await p.getByText('The poster has not shared a phone number.').waitFor();
      expect(await p.locator('.info button.btn', { hasText: 'Call' }).isDisabled()).toBe(true); expect(await p.content()).not.toContain('9811112222');
      await p.getByText(/^Posted: /).waitFor();
      const list = await (await fetch(base + '/api/v1/listings?type=found&q=scarf')).text(); expect(list).toContain('Loud scarf'); expect(list).not.toMatch(/98111|98333/);
      await login(p, o.email); await p.goto(base + '/#/item/' + hidden.id); await p.getByText('Manage your listing').waitFor(); expect(await p.locator('.contact').count()).toBe(0);
    });
    it('two people talk; the conversation continues from the item and after logging in again', async () => {
      const a = await newUser('Asker'); const b = await newUser('Bearer'); const l = (await post(b, { type: 'lost', title: 'Chatty bag' })).body.listing;
      const pa = await open('/#/item/' + l.id); await pa.locator('.info button', { hasText: 'Message' }).click(); await barTitle(pa, 'Log in');
      await signIn(pa, a.email); await say(pa, 'I found your bag');
      const pb = await open(); await login(pb, b.email); await pb.goto(base + '/#/messages'); await pb.locator('.item', { hasText: 'Chatty bag' }).click();
      await pb.locator('.bubble:not(.mine)', { hasText: 'I found your bag' }).waitFor(); await say(pb, 'Thank you!');
      await pa.locator('.bubble:not(.mine)', { hasText: 'Thank you!' }).waitFor({ timeout: 12000 }); // arrives without a reload
      await pa.goto(base + '/#/account'); await pa.getByRole('button', { name: 'Log out' }).click(); await pa.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Found Items'); await login(pa, a.email);
      await pa.goto(base + '/#/item/' + l.id); await pa.locator('.info button', { hasText: 'Message' }).click();
      await pa.locator('.bubble', { hasText: 'Thank you!' }).waitFor(); expect(await pa.locator('.bubble').count()).toBe(2);
    }, 40000);
  });
  describe('admin view (same website, same login)', () => {
    const signIn = async (p: Page, email: string) => { await p.locator('input[type=email]').fill(email); await p.locator('input[type=password]').fill('password123'); await p.locator('main form button').first().click(); };
    const h2 = (p: Page, text: string) => p.waitForFunction((t) => document.querySelector('.band h2')?.textContent === t, text);
    const adminPage = async (viewport = MOBILE) => { const a = await newAdmin(); const p = await open('/#/login', viewport); await signIn(p, a.email); await p.locator('.tile').first().waitFor(); return p; };
    const menu = async (p: Page, name: string) => { await p.locator('#menuBtn').click(); await p.locator('#drawer').getByText(name, { exact: true }).click(); };
    const items = (p: Page, n: number) => p.waitForFunction((x) => document.querySelectorAll('.home-list .list .item').length === x, n);
    const adminRequests = (p: Page) => { const seen: string[] = []; p.on('request', (r) => { if (/\/admin/.test(new URL(r.url()).pathname)) seen.push(r.url()); }); return seen; };

    it('the one login opens the user view for users and the admin view for administrators', async () => {
      const u = await newUser(); const a = await newAdmin();
      const p = await open(); const seen = adminRequests(p);
      await h2(p, 'Found Items'); // visitors
      await p.locator('#acct').click(); await p.getByText('Log in or create account').click();
      await signIn(p, u.email); await h2(p, 'Found Items');
      await p.locator('#menuBtn').click();
      expect(await p.locator('#drawer .dl a').allTextContents()).toEqual(['Found Item', 'Lost Item']);
      await p.keyboard.press('Escape'); await p.locator('#acct').click(); await p.getByText('My listings').waitFor();
      expect(await p.getByText('Admin view').count()).toBe(0);
      await p.goto(base + '/#/admin/users'); await h2(p, 'Found Items'); // typed address: not for normal users
      expect(seen).toEqual([]); // not even the admin script is fetched
      await p.locator('#acct').click(); await p.getByRole('button', { name: 'Log out' }).click(); await h2(p, 'Found Items');
      await p.goto(base + '/#/login'); await signIn(p, a.email); await h2(p, 'Overview');
      expect(new URL(p.url()).pathname).toBe('/');
      await p.goto(base + '/'); await h2(p, 'Overview'); // the plain address opens the admin view again
    });
    it('an administrator can switch to the user view and back; a reload keeps the view', async () => {
      const p = await adminPage();
      await menu(p, 'User view'); await h2(p, 'Found Items');
      await p.reload(); await h2(p, 'Found Items');
      await menu(p, 'Lost Item'); await h2(p, 'Lost Items');
      await p.locator('#acct').click(); await p.getByText('Post Found Item').waitFor(); // everything a user has
      await p.locator('main').getByText('Admin view').click(); await h2(p, 'Overview');
      await p.locator('#acct').click(); await p.locator('main').getByText('User view').click(); await h2(p, 'Found Items');
      await menu(p, 'Admin view'); await h2(p, 'Overview');
    });
    it('a role changed in the browser gives nothing: the server decides', async () => {
      const u = await newUser(); const p = await open(); await login(p, u.email); const seen = adminRequests(p);
      await p.evaluate(() => localStorage.setItem('fl_user', JSON.stringify({ ...JSON.parse(localStorage.getItem('fl_user')!), role: 'admin' })));
      await p.goto(base + '/#/admin/users'); await p.reload(); await h2(p, 'Found Items');
      expect(seen).toEqual([]);
      expect(await p.evaluate(() => JSON.parse(localStorage.getItem('fl_user')!).role)).toBe('user');
      expect(await p.evaluate(async () => (await fetch('/api/v1/admin/users', { headers: { Authorization: 'Bearer ' + localStorage.getItem('fl_access') } })).status)).toBe(403);
    });
    it('an administrator who loses the role is moved to the user view', async () => {
      const a = await newAdmin(); const p = await open('/#/login'); await signIn(p, a.email); await h2(p, 'Overview');
      await query("UPDATE users SET role='user' WHERE email=$1", [a.email]);
      await menu(p, 'Users'); await h2(p, 'Found Items');
      expect(await p.locator('.person').count()).toBe(0);
    });
    it('logout ends access; admin pages ask for the login and then continue', async () => {
      const p = await adminPage(); await menu(p, 'Logout'); await h2(p, 'Found Items');
      expect(await p.evaluate(() => [localStorage.getItem('fl_access'), localStorage.getItem('fl_refresh'), sessionStorage.getItem('fl_view')])).toEqual([null, null, null]);
      const a = await newAdmin();
      await p.goto(base + '/#/admin/users'); await signIn(p, a.email); await h2(p, 'Users');
      await p.getByText(a.email).waitFor();
    });
    it('an expired session returns to the login page with a message', async () => {
      const p = await adminPage(); await p.evaluate(() => { localStorage.setItem('fl_access', 'expired'); localStorage.setItem('fl_refresh', 'expired'); }); await p.reload();
      await p.getByText('Session expired').waitFor(); expect(await p.locator('input[type=password]').isVisible()).toBe(true);
    });
    it('the old /admin address leads to the same website', async () => {
      const p = await adminPage();
      await p.goto(base + '/admin/#/users'); await h2(p, 'Users');
      const visitor = await open('/admin/'); await visitor.locator('input[type=password]').waitFor();
      expect(new URL(visitor.url()).pathname + new URL(visitor.url()).hash).toBe('/#/login');
    });
    it('user features work for an administrator in the user view', async () => {
      const owner = await newUser('Owner'); const l = (await post(owner, { type: 'found', title: 'Admin chat item' })).body.listing;
      const p = await adminPage(); await menu(p, 'User view'); await h2(p, 'Found Items');
      await p.goto(base + '/#/item/' + l.id); await p.locator('.info button.btn', { hasText: 'Message' }).click();
      await p.locator('textarea').fill('Hello'); await p.getByRole('button', { name: 'Send' }).click(); await p.locator('.bubble.mine').waitFor();
    });
    it('uses the same header, title band, cards and menu as the website', async () => {
      const [site, p] = [await open(), await adminPage()]; await p.goto(base + '/#/admin/found'); await h2(p, 'Found Listings'); await cards(p).first().waitFor();
      await p.mouse.move(0, 0); // no hover colours
      const look = (x: Page) => x.evaluate(() => ['#bar', '#bar h1', '.band', '.band h2', '.band p', '.search input', '.sec h3', '.sort', '.item', '.pic', '.item .t', '#tabs', '#tabs a[aria-current]'].map((s) => {
        const c = getComputedStyle(document.querySelector(s)!); const r = document.querySelector(s)!.getBoundingClientRect();
        return [s, c.backgroundColor, c.color, c.fontFamily, c.fontSize, c.fontWeight, c.borderRadius, c.boxShadow, c.padding, s === '.sort' ? 0 : Math.round(r.left), s === '.sort' || s === '.band h2' ? 0 : Math.round(r.width)];
      }));
      expect(await look(p)).toEqual(await look(site));
      await p.locator('#menuBtn').click();
      expect(await p.locator('#drawer .dl a').allTextContents()).toEqual(['Overview', 'Found Listings', 'Lost Listings', 'Demo Listings', 'Users', 'Reports', 'User view', 'Logout']);
    });
    it('finds a listing, shows its photo and details, and hides, closes and deletes it', async () => {
      const u = await newUser('Seller');
      expect((await post(u, { type: 'found', title: 'Red umbrella', phone: '9800000001', contactPref: 'both', showPhone: 'false' }, await png())).status).toBe(201);
      const p = await adminPage(); await menu(p, 'Found Listings'); await cards(p).first().waitFor();
      await p.locator('.search input').fill(u.email); await items(p, 1);
      expect(await cards(p).textContent()).toContain(u.email);
      await cards(p).click(); await p.getByText('Manage listing').waitFor();
      expect(await p.locator('.photo img').evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth))).toBeGreaterThan(0);
      await p.getByText('9800000001 (not shown to the public)').waitFor();
      await p.getByRole('button', { name: 'Hide' }).click(); await p.getByLabel('Reason').fill('Not allowed'); await p.locator('dialog .stop').click();
      await p.getByText('Hidden by an admin: Not allowed').waitFor();
      const pub = async () => (await (await fetch(base + '/api/v1/listings?type=found&q=umbrella')).json() as any).total;
      expect(await pub()).toBe(0);
      await p.getByRole('button', { name: 'Show again' }).click(); await p.getByRole('button', { name: 'Hide' }).waitFor(); expect(await pub()).toBe(1);
      await p.getByRole('button', { name: 'Close' }).click(); await p.getByRole('button', { name: 'Reopen' }).click(); await p.getByRole('button', { name: 'Mark as returned' }).waitFor();
      await p.getByRole('button', { name: 'Delete listing' }).click(); await p.locator('dialog').getByText('Cancel').click();
      expect(await pub()).toBe(1);
      await p.getByRole('button', { name: 'Delete listing' }).click(); await p.locator('dialog .stop').click();
      await p.getByText('Recently Found').waitFor(); expect(await pub()).toBe(0);
    });
    it('lists users, marks test accounts, suspends and reinstates', async () => {
      const u = await newUser('Badguy'); const p = await adminPage(); await menu(p, 'Users'); await p.locator('.person').first().waitFor();
      await p.locator('.search input').fill(u.email); await items(p, 1);
      expect(await p.locator('.person .pill').allTextContents()).toEqual(['test']);
      await p.locator('.person').click(); await p.getByRole('button', { name: 'Suspend account' }).click(); await p.locator('dialog .stop').click();
      await p.getByRole('button', { name: 'Reinstate account' }).waitFor();
      expect((await fetch(base + '/api/v1/auth/me', { headers: u.auth })).status).toBe(403);
      await p.getByRole('button', { name: 'Reinstate account' }).click(); await p.getByRole('button', { name: 'Suspend account' }).waitFor();
      expect((await fetch(base + '/api/v1/auth/me', { headers: u.auth })).status).toBe(200);
    });
    it('shows and resolves reports', async () => {
      const u = await newUser(); const l = (await post(await newUser(), { title: 'Odd thing' })).body.listing;
      await fetch(`${base}/api/v1/listings/${l.id}/report`, { method: 'POST', headers: { ...u.auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'Looks like spam' }) });
      const p = await adminPage(); await menu(p, 'Reports'); await p.getByText('Looks like spam').waitFor();
      await p.getByRole('button', { name: 'Resolve' }).click(); await p.locator('dialog .primary').click(); await p.getByText('No open reports.').waitFor();
    });
    it('never scrolls sideways', async () => {
      await Promise.all([{ width: 320, height: 640 }, MOBILE, { width: 820, height: 1180 }, DESKTOP].map(async (v) => {
        const p = await adminPage(v);
        for (const h of ['overview', 'found', 'lost', 'demo', 'users', 'reports', 'account']) {
          await p.goto(base + '/#/admin/' + h); await p.waitForLoadState('networkidle');
          expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${v.width} ${h}`).toBeLessThanOrEqual(0);
        }
      }));
    }, 60000);
    it('deletes one demo, then all, and never a real listing', async () => {
      const real = async () => (await query('SELECT id FROM listings WHERE NOT is_demo AND deleted_at IS NULL ORDER BY id')).map((r) => r.id);
      await post(await newUser(), { title: 'Real one' }); const before = await real();
      const p = await adminPage(); await menu(p, 'Demo Listings'); await items(p, 20);
      await p.locator('.trash').first().click(); await p.locator('dialog .stop').click(); await items(p, 19);
      await p.getByRole('button', { name: 'Delete all demo listings' }).click(); await p.getByText('Delete all 19 demo listings?').waitFor();
      await p.locator('dialog').getByText('Cancel').click(); await items(p, 19);
      await p.getByRole('button', { name: 'Delete all demo listings' }).click(); await p.locator('dialog .stop').click();
      await p.getByText('There are no demo listings.').waitFor();
      expect(before.length).toBeGreaterThan(0); expect(await real()).toEqual(before);
    });
  });
  it('produced no script errors', () => expect(errors).toEqual([]));
});
