import type { Server } from 'http';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import jsQR from 'jsqr';
import sharp from 'sharp';
import { appRelease } from '../src/appRelease';
import { query } from '../src/db';
import { seedDemoListings } from '../src/lib/demo';
import { districtNo, loc, newAdmin, newUser, png, pool, post, resetDb } from './helpers';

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
/** The two location fields of the posting form. */
const where = async (p: Page, district: string, place: string) => { await p.getByLabel('District *').selectOption({ label: district }); await p.getByLabel('Specific Location *').fill(place); };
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
  it('Download App opens a public page with the version, the APK button and the QR code', async () => {
    for (const viewport of [{ width: 320, height: 568 }, MOBILE, DESKTOP]) {
      const p = await open('', viewport);
      await p.locator('#menuBtn').click(); await p.locator('#drawer').getByText('Download App').click();
      await p.getByRole('heading', { name: 'Download Found & Lost App' }).waitFor();
      expect(new URL(p.url()).pathname).toBe('/download');
      expect(await p.locator('#version').textContent()).toBe(appRelease.version);
      const button = p.getByRole('link', { name: 'Download APK' });
      expect(await button.getAttribute('href')).toBe('/download/apk');
      const box = (await button.boundingBox())!; expect(box.y + box.height).toBeLessThan(viewport.height); // seen without scrolling
      expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      const qr = p.getByAltText('QR code'); expect(await qr.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
      const shot = await sharp(await qr.screenshot()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect(jsQR(new Uint8ClampedArray(shot.data), shot.info.width, shot.info.height)?.data).toBe('https://found-and-lost-red.vercel.app/download');
      await p.getByRole('link', { name: 'Back to Found & Lost' }).click(); await p.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Found Items');
      await p.context().close();
    }
  });
  it('privacy, terms and account deletion are public, and an account can be deleted there', async () => {
    const p = await open('', { width: 320, height: 568 });
    await p.locator('#menuBtn').click(); await p.locator('#drawer').getByText('Privacy Policy').click();
    await p.getByRole('heading', { name: 'Found & Lost Privacy Policy' }).waitFor();
    for (const path of ['/privacy-policy', '/terms', '/delete-account']) {
      await p.goto(base + path); await p.locator('.doc h2').first().waitFor();
      expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBe(0);
      expect(await p.locator('a[href="mailto:Baaghchal0@gmail.com"]').first().textContent(), path).toBe('Baaghchal0@gmail.com');
    }
    const u = await newUser('Leaving');
    const form = p.locator('#form'), button = p.getByRole('button', { name: 'Delete my account' });
    await form.getByLabel('Email').fill(u.email); await form.getByLabel('Password').fill('password123');
    await button.click(); await p.getByText('Please tick the box').waitFor();
    await p.getByRole('checkbox').check(); await form.getByLabel('Password').fill('wrong-password'); await button.click(); await p.getByText('Incorrect email or password').waitFor();
    await form.getByLabel('Password').fill('password123'); await button.click(); await p.getByText('have been deleted').waitFor();
    expect(await query('SELECT 1 FROM users WHERE id = $1', [u.id])).toHaveLength(0);
    await p.context().close();
  });
  it('side menu has Found Item, Lost Item and Download App, and leads to the lost page with the same layout', async () => {
    const p = await open();
    await p.locator('#menuBtn').click();
    expect(await p.locator('#drawer .dl a').allTextContents()).toEqual(['Found Item', 'Lost Item', 'Download App']);
    await p.locator('#drawer .dl a').nth(1).click();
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
    await p.getByLabel('Item name *').fill('Yellow raincoat'); await where(p, 'Kathmandu', 'Thamel');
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
    const titles = (p: Page) => p.locator('.home-list .item .t').allTextContents();
    const listed = (p: Page, n: number) => p.waitForFunction((x) => document.querySelectorAll('.home-list .item').length === x, n);
    const signIn = async (p: Page, email: string) => { await p.locator('input[type=email]').fill(email); await p.locator('input[type=password]').fill('password123'); await p.locator('main form button').first().click(); };
    const barTitle = (p: Page, t: string) => p.waitForFunction((x) => document.querySelector('#bar h1')?.textContent === x, t);
    const say = async (p: Page, text: string) => { await p.locator('textarea').fill(text); await p.getByRole('button', { name: 'Send' }).click(); await p.locator('.bubble.mine', { hasText: text }).waitFor(); };

    it('Select Area: a district, optionally a specific location; for both lists, kept, changed and cleared', async () => {
      const u = await newUser();
      for (const [type, title, district, place] of [['found', 'Area kettle', 'Kathmandu', 'Thamel, near the bakery'], ['lost', 'Area kettle', 'Kathmandu', 'thamel'], ['found', 'Area lamp', 'Kaski', 'Lakeside, near the boats'], ['found', 'Area stove', 'Kathmandu', 'Kalanki']]) await post(u, { type, title, districtId: String(await districtNo(district)), customPlace: place });
      const p = await open(); const area = p.getByRole('button', { name: 'Select Area' });
      const all = await cards(p).count();
      const box = (await area.boundingBox())!; expect(box.x + box.width).toBeGreaterThan(360); expect(box.y).toBeLessThan(120); // top right
      const d = p.locator('dialog.areas');
      const pick = async (district: string, place = '') => { await area.click(); await d.getByLabel('District *').selectOption({ label: district }); await d.getByLabel('Specific Location').fill(place); await d.getByText('Show items').click(); await d.waitFor({ state: 'detached' }); };
      await area.click(); await d.locator('option', { hasText: 'Kaski' }).waitFor({ state: 'attached' });
      expect(await d.locator('option').count()).toBe(78); // all 77 districts
      expect(await d.locator('select, input').count()).toBe(2); // no province, no municipality
      expect(await d.getByText('Show items').isDisabled()).toBe(true); // a district is needed
      await d.getByRole('button', { name: 'Clear Filter' }).click();
      await pick('Kathmandu');
      expect(await p.locator('.chosen span').textContent()).toBe('Kathmandu');
      await cards(p).filter({ hasText: 'Area stove' }).waitFor();
      expect(await titles(p)).not.toContain('Area lamp'); expect(await titles(p)).toContain('Area kettle');
      for (const w of await p.locator('.where').allTextContents()) expect(w).toContain('Kathmandu');
      await pick('Kathmandu', '  THAMEL   bakery ');
      expect(await p.locator('.chosen span').textContent()).toBe('THAMEL bakery, Kathmandu'); await listed(p, 1);
      await pick('Kathmandu', 'tha mel');
      await p.locator('#tabs a').nth(1).click(); await p.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Lost Items'); // kept on the other page
      expect(await p.locator('.chosen span').textContent()).toBe('tha mel, Kathmandu'); await cards(p).filter({ hasText: 'Area kettle' }).waitFor();
      await p.reload(); await p.locator('.chosen').waitFor(); await p.goto(base + '/#/found'); await p.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Found Items');
      await area.click(); await d.locator('option:checked', { hasText: 'Kathmandu' }).waitFor({ state: 'attached' }); // shows the current choice
      expect(await d.getByLabel('Specific Location').inputValue()).toBe('tha mel'); await d.getByText('Show items').click();
      await pick('Kaski'); await cards(p).filter({ hasText: 'Area lamp' }).waitFor(); expect(await titles(p)).not.toContain('Area kettle');
      await p.getByRole('button', { name: 'Clear Filter' }).click(); await listed(p, all); expect(await p.locator('.chosen').count()).toBe(0);
      await pick('Dolpa'); await p.getByText('No found items in Dolpa yet.').waitFor(); await p.getByRole('button', { name: 'Show all items' }).click(); await listed(p, all);
      expect(all).toBeGreaterThan(10);
      // An area saved by the previous version of the website keeps its district.
      await p.evaluate(() => localStorage.setItem('fl_area', JSON.stringify({ province: { id: 1, name: 'x' } }))); await p.reload(); await listed(p, all);
    });
    it('+ opens the right form without a login or a question; nothing is sent while something is missing', async () => {
      const p = await open(); const sent: string[] = []; p.on('request', (r) => { if (r.method() === 'POST') sent.push(r.url()); });
      await p.getByRole('link', { name: 'Post Found Item' }).click(); await barTitle(p, 'Post Found Item');
      expect(await p.locator('dialog').count()).toBe(0); expect(await p.locator('#fab').isHidden()).toBe(true);
      await p.goBack(); await p.locator('#tabs a').nth(1).click(); await p.getByRole('link', { name: 'Post Lost Item' }).click(); await barTitle(p, 'Post Lost Item');
      const go = p.getByRole('button', { name: 'Post Item' }); const err = p.locator('form .error');
      await go.click(); expect(await err.textContent()).toBe('Please enter the item name.');
      await p.getByLabel('Item name *').fill('Plus hat'); await go.click(); expect(await err.textContent()).toBe('Please choose the district.');
      await p.getByLabel('District *').selectOption({ label: 'Kaski' }); await go.click(); expect(await err.textContent()).toBe('Please enter the specific location.');
      expect(sent).toEqual([]); expect(await p.getByLabel(/Province|Municipality/).count()).toBe(0);
    });
    const fillAll = async (p: Page, title: string) => {
      await p.getByLabel('Item name *').fill(title); await p.getByLabel('Category').selectOption('bags'); await p.getByLabel('Description (optional)').fill('With a blue zip');
      await where(p, 'Lalitpur', 'Jawalakhel, near the parking area'); await p.getByLabel(/Date (lost|found)/).fill('2026-01-15');
      await p.locator('.seg').getByText('Both').click(); await p.getByLabel('Phone number *').fill('9800000000');
    };
    const saved = async (title: string) => query('SELECT l.*, d.name AS district FROM listings l LEFT JOIN locations d ON d.id = l.district_id WHERE title = $1', [title]);
    it('signed out: the filled-in form with its photo survives a cancelled login, then a login posts it once', async () => {
      const u = await newUser(); const p = await open('/#/lost');
      await p.locator('#fab').click(); await fillAll(p, 'Kept umbrella');
      await p.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: await png() });
      await p.getByRole('button', { name: 'Post Item' }).click(); await barTitle(p, 'Log in');
      expect(await p.getByText('New here? Create an account').isVisible()).toBe(true);
      expect(await saved('Kept umbrella')).toHaveLength(0); // nothing before the login
      await p.goBack(); await barTitle(p, 'Post Lost Item'); // cancelled: everything is still there
      expect([await p.getByLabel('Item name *').inputValue(), await p.getByLabel('Specific Location *').inputValue(), await p.getByLabel('Phone number *').inputValue()]).toEqual(['Kept umbrella', 'Jawalakhel, near the parking area', '9800000000']);
      expect(await p.locator('.photo-field img').getAttribute('src')).toMatch(/^blob:/);
      await p.getByRole('button', { name: 'Post Item' }).click(); await barTitle(p, 'Log in'); await signIn(p, u.email);
      await cards(p).filter({ hasText: 'Kept umbrella' }).waitFor(); expect(await p.locator('.band h2').textContent()).toBe('Lost Items');
      const rows = await saved('Kept umbrella'); expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ type: 'lost', category: 'bags', description: 'With a blue zip', district: 'Lalitpur', custom_place: 'Jawalakhel, near the parking area', phone: '9800000000', contact_pref: 'both', show_phone: true, owner_id: u.id });
      expect(rows[0].image_key).toMatch(/^listings\//);
      expect(await cards(p).filter({ hasText: 'Kept umbrella' }).locator('.sample').count()).toBe(0); // a real photo, although "umbrella" has a sample
      await p.locator('#fab').click(); await barTitle(p, 'Post Lost Item'); expect(await p.getByLabel('Item name *').inputValue()).toBe(''); // a new form
    });
    it('signed out: registering also continues, with the sample picture and the type kept', async () => {
      const p = await open(); await p.locator('#fab').click(); await fillAll(p, 'Kept wallet');
      await p.locator('.photo-field .sample').waitFor();
      await p.getByRole('button', { name: 'Post Item' }).click(); await barTitle(p, 'Log in');
      await p.getByText('New here? Create an account').click(); await p.getByLabel('Your name').fill('Newcomer');
      await p.locator('main input[type=email]').fill('newcomer@example.com'); await p.locator('main input[type=password]').fill('password123');
      await p.locator('main form button').click(); await p.getByText('Please accept the Terms of Use').waitFor();
      await p.getByRole('checkbox').check(); await p.locator('main form button').click();
      const c = cards(p).filter({ hasText: 'Kept wallet' }); await c.waitFor(); expect(await p.locator('.band h2').textContent()).toBe('Found Items');
      expect(await c.locator('.sample').textContent()).toBe('SAMPLE'); expect(await c.locator('img').getAttribute('src')).toBe('/samples/wallet.webp');
      const rows = await saved('Kept wallet'); expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ type: 'found', image_key: 'sample:wallet', district: 'Lalitpur' });
    });
    it('an ended session and impatient tapping still give exactly one listing', async () => {
      const u = await newUser(); const p = await open(); await login(p, u.email); await p.goto(base + '/#/post/found'); await fillAll(p, 'Once only bag');
      await query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1', [u.id]); await p.evaluate(() => localStorage.setItem('fl_access', 'old'));
      const tap = () => p.evaluate(() => { const b = document.querySelector<HTMLButtonElement>('main form button[type=submit]')!; b.click(); b.click(); b.form!.requestSubmit(); });
      await tap(); await barTitle(p, 'Log in'); await signIn(p, u.email);
      await cards(p).filter({ hasText: 'Once only bag' }).waitFor(); expect(await saved('Once only bag')).toHaveLength(1);
      await p.goto(base + '/#/post/found'); await fillAll(p, 'Twice tapped bag'); await tap();
      await cards(p).filter({ hasText: 'Twice tapped bag' }).waitFor(); expect(await saved('Twice tapped bag')).toHaveLength(1);
    });
    it('an administrator who posts signed out stays with the item; opening the login by hand leads to the admin view', async () => {
      const a = await newAdmin(); const p = await open();
      await p.locator('#fab').click(); await fillAll(p, 'Admin posted cap'); await p.getByRole('button', { name: 'Post Item' }).click(); await barTitle(p, 'Log in'); await signIn(p, a.email);
      await cards(p).filter({ hasText: 'Admin posted cap' }).waitFor();
      const q = await open(); await q.locator('#acct').click(); await q.getByText('Log in or create account').click(); await signIn(q, a.email);
      await q.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Overview');
      expect(await q.locator('#fab').isHidden()).toBe(true);
    });
    it('one sample picture per item name, always marked; a real photo replaces it; unknown names get none', async () => {
      const u = await newUser(); const p = await open(); await login(p, u.email); await p.goto(base + '/#/post/found');
      const field = p.locator('.photo-field'), name = p.getByLabel('Item name *');
      const shows = async (title: string, key: string) => { await name.fill(title); await field.locator(`img[src="/samples/${key}.webp"]`).waitFor(); expect(await field.locator('img').count()).toBe(1); expect(await field.locator('.sample').textContent()).toBe('SAMPLE'); };
      await shows('Wallet', 'wallet'); await shows('pen', 'pen'); await shows('Mobile Phone', 'phone');
      await name.fill('Strange thing'); await field.locator('img').waitFor({ state: 'detached' }); expect(await field.locator('.sample').count()).toBe(0);
      await shows('Green school bag', 'school-bag');
      await p.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: await png() });
      await field.locator('img[src^="blob:"]').waitFor(); expect(await field.locator('.sample').count()).toBe(0);
      await field.getByText('Remove photo').click(); await field.locator('.sample').waitFor();
      await field.getByText('No picture').click(); expect(await field.locator('img').count()).toBe(0); await field.getByText('Use sample picture').click(); await field.locator('.sample').waitFor();
      await where(p, 'Kathmandu', 'Kalanki'); await p.getByRole('button', { name: 'Post Item' }).click();
      await cards(p).filter({ hasText: 'Green school bag' }).click(); await p.getByText('Manage your listing').waitFor();
      expect(await p.locator('.photo .sample').textContent()).toBe('SAMPLE'); expect(await p.getByText('is not a photo of this item').isVisible()).toBe(true);
      expect(await p.locator('.fact').first().textContent()).toBe('Kalanki, Kathmandu');
      // Editing: the sample follows the name, then a real photo takes its place.
      await p.getByText('Edit', { exact: true }).click(); await field.locator('.sample').waitFor();
      expect(await p.getByLabel('Specific Location *').inputValue()).toBe('Kalanki'); await p.locator('option:checked', { hasText: 'Kathmandu' }).waitFor({ state: 'attached' });
      await shows('Black umbrella', 'umbrella'); await p.getByText('Save changes').click(); await p.locator('.photo img[src="/samples/umbrella.webp"]').waitFor();
      await p.getByText('Edit', { exact: true }).click(); await p.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: await png() });
      await p.getByText('Save changes').click(); await p.locator('button.photo img').waitFor(); expect(await p.locator('.sample').count()).toBe(0);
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
      expect(await p.locator('#drawer .dl a').allTextContents()).toEqual(['Found Item', 'Lost Item', 'Download App']);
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
    it('an answer that is cut off halfway does not log anybody out', async () => {
      const a = await newAdmin(); const p = await open('/#/login'); await signIn(p, a.email); await h2(p, 'Overview');
      await p.route('**/auth/me', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"user":{"id' }));
      await p.reload(); await p.getByText('Cannot reach the server').waitFor();
      await p.unroute('**/auth/me'); await p.reload(); await h2(p, 'Overview');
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
      expect(await p.locator('#drawer .dl a').allTextContents()).toEqual(['Overview', 'Found Listings', 'Lost Listings', 'Demo Listings', 'Users', 'Reports', 'User view', 'Download App', 'Logout']);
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
      const pub = async () => (await (await fetch(base + '/api/v1/listings?type=found&q=Red%20umbrella')).json() as any).total;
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
