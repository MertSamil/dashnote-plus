'use strict';
// Renders app/img/*.svg into electron/icon.ico (16-256 px) and electron/icon.png. Run after editing the SVGs.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const root = path.join(__dirname, '..');
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];

function ico(images) {
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + i * 16;
    head.writeUInt8(size >= 256 ? 0 : size, at);
    head.writeUInt8(size >= 256 ? 0 : size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map((x) => x.png)]);
}

(async () => {
  const read = (n) => fs.readFileSync(path.join(root, 'app', 'img', n)).toString('base64');
  const big = read('icon.svg');
  const small = read('icon-small.svg');
  const browser = await chromium.launch({ channel: process.env.DN_BROWSER || 'msedge' });
  const page = await browser.newPage();
  const images = [];
  for (const size of SIZES) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>html,body{margin:0;background:transparent}img{display:block;width:${size}px;height:${size}px}</style><img src="data:image/svg+xml;base64,${size <= 32 ? small : big}">`);
    images.push({ size, png: await page.screenshot({ omitBackground: true }) });
  }
  await browser.close();
  fs.writeFileSync(path.join(root, 'electron', 'icon.ico'), ico(images));
  fs.writeFileSync(path.join(root, 'electron', 'icon.png'), images[images.length - 1].png);
  console.log('icons written:', SIZES.join(', '));
})().catch((e) => { console.error(e); process.exit(1); });
