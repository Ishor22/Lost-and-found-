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
    expect(await p.locator('.info .btn, .info button, #bar a, a[href^="tel:"]').count()).toBe(0);
    await p.locator('#bar button').click();
    await p.waitForFunction(() => document.querySelector('.band h2')?.textContent === 'Found Items');
  });
  it('real listings offer only what the poster allowed; messaging asks for login, then works', async () => {
    const owner = await newUser('Owner'); const buyer = await newUser('Buyer');
    const both = (await post(owner, { type: 'found', title: 'Red helmet', contactPreference: 'both', phone: '9800000000', locationId: String(await loc('Thamel')) }, await png())).body.listing;
    const phone = (await post(owner, { type: 'found', title: 'Grey cap', contactPreference: 'phone', phone: '9800000000' })).body.listing;
    const p = await open('/#/item/' + both.id);
    expect(await p.locator('.info .btn').allTextContents()).toEqual(['Call', 'Message']);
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
    expect(await p.locator('.info .btn').allTextContents()).toEqual(['Call']);
  });
  it('posts an item with a photo, and only the owner gets the management buttons', async () => {
    const u = await newUser('Poster'); const p = await open();
    await login(p, u.email);
    await p.locator('#acct').click(); await p.getByText('Report Lost Item').click();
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
  it('admin page: ordinary accounts are refused; an admin removes one demo, then all, and real items stay', async () => {
    const u = await newUser(); const admin = await newAdmin();
    const real = (await query('SELECT count(*)::int AS n FROM listings WHERE NOT is_demo'))[0].n;
    const p = await open('/admin/', DESKTOP); p.on('dialog', (d) => d.accept());
    const signIn = async (email: string) => { await p.locator('[name=email]').fill(email); await p.locator('[name=password]').fill('password123'); await p.locator('#loginForm button').click(); };
    await signIn('nobody@example.com'); await p.getByText('Incorrect email or password').waitFor();
    await signIn(u.email); await p.getByText('not an administrator').waitFor();
    await signIn(admin.email); await p.locator('.stat').first().waitFor();
    await p.getByRole('button', { name: 'Demo listings' }).click();
    await p.waitForFunction(() => document.querySelectorAll('tbody tr').length === 20);
    await p.locator('tbody tr').first().getByRole('button', { name: 'Delete' }).click();
    await p.waitForFunction(() => document.querySelectorAll('tbody tr').length === 19);
    await p.getByRole('button', { name: 'Remove ALL demo listings' }).click();
    await p.getByText('Nothing to show.').waitFor();
    await p.getByRole('button', { name: 'All items' }).click();
    await p.waitForFunction((n) => document.querySelectorAll('tbody tr').length === n, real);
  });
  it('produced no script errors', () => expect(errors).toEqual([]));
});
