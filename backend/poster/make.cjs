// Makes the printable poster from poster.html: node poster/make.cjs  (set CHROME_PATH when Chrome is not in the usual place)
const path = require('path');
const { chromium } = require('playwright-core');
(async () => {
  const out = path.join(__dirname, '../public/poster/found-and-lost-poster-a4');
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 3 });
  await page.goto('file://' + path.join(__dirname, 'poster.html')); await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: out + '.pdf', preferCSSPageSize: true, printBackground: true });
  await page.screenshot({ path: out + '.png' });
  await browser.close();
})();
