// Google Play icon and feature graphic: node pages/store.cjs (set CHROME_PATH when Chrome is elsewhere)
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright-core');
const sharp = require('sharp');
const pub = path.join(__dirname, '../public'), out = path.join(__dirname, '../../play-store-assets');
const data = (f, type) => `data:${type};base64,${fs.readFileSync(path.join(pub, f)).toString('base64')}`;
const cube = (fill, line) => `<path d="M12 .7l9.8 5.7v11.2L12 23.3l-9.8-5.7V6.4z" fill="${fill}"/><path d="M2.2 6.4 12 12l9.8-5.6M12 12v11.3M7.1 3.5l9.8 5.7v3.6" fill="none" stroke="${line}" stroke-width="1.3" stroke-linecap="round"/>`;
(async () => {
  // Full square: Google Play rounds the corners itself. Same box as the app's launcher icon.
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 72 72"><rect width="72" height="72" fill="#028536"/><g transform="translate(10.8 10.8) scale(2.1)">${cube('#fff', '#028536')}</g></svg>`;
  await sharp(Buffer.from(icon)).resize(512, 512).ensureAlpha().png({ compressionLevel: 9, palette: false }).toFile(path.join(out, 'play-store-icon-512.png'));
  const tile = (k, x, y, size, turn) => `<div class="t" style="left:${x}px;top:${y}px;width:${size}px;height:${size}px;transform:rotate(${turn}deg)"><img src="${data(`samples/${k}.webp`, 'image/webp')}"></div>`;
  const html = `<style>
@font-face{font-family:R;font-weight:100 900;src:url(${data('fonts/roboto.woff2', 'font/woff2')})}
body{margin:0;width:1024px;height:500px;overflow:hidden;font-family:R;color:#fff;background:linear-gradient(120deg,#028536,#026b2d)}
.b{position:absolute;left:56px;top:96px;width:520px}.n{display:flex;align-items:center;gap:18px;font-size:58px;font-weight:800;white-space:nowrap}
h1{margin:30px 0 0;font-size:38px;line-height:1.3;font-weight:700}p{margin:22px 0 0;font-size:23px;color:#daf6e1;font-weight:500}
.c{position:absolute;left:720px;top:170px;width:160px;height:160px;border-radius:50%;background:#fff;box-shadow:0 0 0 18px #ffffff26,0 0 0 40px #ffffff14;display:flex;align-items:center;justify-content:center}
.t{position:absolute;border-radius:24px;background:#fff;box-shadow:0 8px 22px #0004;overflow:hidden}.t img{width:100%;height:100%;object-fit:cover}
</style>
<div class="b"><div class="n"><svg width="72" height="72" viewBox="0 0 24 24">${cube('#fff', '#028536')}</svg>FOUND &amp; LOST</div>
<h1>Find Lost Items.<br>Report Found Items.</h1><p>Help belongings get back to their owners.</p></div>
<div class="c"><svg width="96" height="96" viewBox="0 0 24 24" fill="#028536"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg></div>
${tile('wallet', 598, 52, 132, -8)}${tile('keys', 842, 46, 124, 9)}${tile('phone', 872, 300, 130, -6)}${tile('school-bag', 612, 320, 136, 7)}`;
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1024, height: 500 } });
  await page.setContent(html); await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
  await sharp(await page.screenshot()).removeAlpha().png({ compressionLevel: 9 }).toFile(path.join(out, 'play-store-feature-graphic-1024x500.png'));
  await browser.close();
})();
