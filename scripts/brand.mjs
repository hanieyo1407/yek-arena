// Makes every logo file, icon, splash picture and installer picture from brand/yek-arena-logo.png. Run: node scripts/brand.mjs
//
// The supplied logo is never redrawn. Its charcoal background is removed and the emblem and the wordmark are cut out;
// everything else is those two pieces, scaled evenly and placed on the logo's own charcoal.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';

const root = join(import.meta.dirname, '..'), at = (...p) => join(root, ...p), COAL = '#141416';
/** Where the pieces are in the supplied picture (x, y, width, height). */
const EMBLEM = [711, 110, 498, 562], WORDMARK = [464, 736, 977, 150], WHOLE = [464, 110, 977, 776];

const browser = await chromium.launch(), page = await browser.newPage();
await page.exposeFunction('emit', (path, base64) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, Buffer.from(base64, 'base64')); });
await page.evaluate(async (src) => {
  const img = new Image(); img.src = src; await img.decode();
  const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const full = make(img.width, img.height), g = full.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  // Lime and white both have a green value close to 255 and the background has 20, so green tells how much of a pixel is logo.
  const d = g.getImageData(0, 0, full.width, full.height), p = d.data, bg = [20, 20, 22];
  for (let i = 0; i < p.length; i += 4) {
    const a = Math.min(1, Math.max(0, (p[i + 1] - bg[1]) / 224)); p[i + 3] = Math.round(a * 255);
    if (a > 0 && a < 1) for (let k = 0; k < 3; k++) p[i + k] = Math.max(0, Math.min(255, Math.round((p[i + k] - (1 - a) * bg[k]) / a)));
  }
  g.putImageData(d, 0, 0);
  window.piece = ([x, y, w, h]) => { const c = make(w, h); c.getContext('2d').drawImage(full, x, y, w, h, 0, 0, w, h); return c; };
  window.white = (c) => { const o = make(c.width, c.height), q = o.getContext('2d'); q.drawImage(c, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#fff'; q.fillRect(0, 0, o.width, o.height); return o; };
  /** Halves the picture until it is close to the wanted size, which keeps thin shards visible in small icons. */
  window.scaled = (c, w, h) => { let s = c; while (s.width > 2 * w) { const n = make(Math.ceil(s.width / 2), Math.ceil(s.height / 2)), q = n.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(s, 0, 0, n.width, n.height); s = n; } const o = make(Math.round(w), Math.round(h)), q = o.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(s, 0, 0, o.width, o.height); return o; };
  window.make = make;
}, `data:image/png;base64,${readFileSync(at('brand/yek-arena-logo.png')).toString('base64')}`);

/** One picture. `items`: [piece, height, centre x, centre y], in shares of the picture's height and width. */
const draw = (path, w, h, items, o = {}) => page.evaluate(async ({ path, w, h, items, o }) => {
  const c = window.make(w, h), g = c.getContext('2d');
  if (o.bg) { const m = (o.margin ?? 0) * w, r = (o.round ?? 0) * (w - 2 * m); g.fillStyle = o.bg; g.beginPath(); g.roundRect(m, m, w - 2 * m, h - 2 * m, r); g.fill(); }
  for (const [x, y, rw, rh, color] of o.rects ?? []) { g.fillStyle = color; g.fillRect(x, y, rw, rh); }
  for (const [box, height, cx, cy] of items) { let p = window.piece(box); if (o.white) p = window.white(p); const ph = height * h, pw = (ph * p.width) / p.height, s = window.scaled(p, pw, ph); g.drawImage(s, Math.round(cx * w - s.width / 2), Math.round(cy * h - s.height / 2)); }
  if (path.endsWith('.bmp')) {
    // Installers only read uncompressed 24-bit bitmaps: rows from the bottom up, each padded to four bytes.
    const px = g.getImageData(0, 0, w, h).data, row = Math.ceil((w * 3) / 4) * 4, b = new Uint8Array(54 + row * h), v = new DataView(b.buffer);
    b[0] = 66; b[1] = 77; v.setUint32(2, b.length, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * h, true);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, k = 54 + (h - 1 - y) * row + x * 3; b[k] = px[i + 2]; b[k + 1] = px[i + 1]; b[k + 2] = px[i]; }
    let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return window.emit(path, btoa(s));
  }
  return window.emit(path, c.toDataURL('image/png').split(',')[1]);
}, { path, w, h, items, o });

const mid = (h) => [[EMBLEM, h, 0.5, 0.5]];

// The interface: the pieces on a transparent background.
const art = at('apps/client/src/assets');
await draw(join(art, 'emblem.png'), EMBLEM[2], EMBLEM[3], mid(1));
await draw(join(art, 'logo.png'), WHOLE[2], WHOLE[3], [[WHOLE, 1, 0.5, 0.5]]);

// The web app. The maskable icon leaves room for systems that cut icons to a circle.
const web = at('apps/client/public');
for (const size of [32, 192, 512, 1024]) await draw(join(web, `icon-${size}.png`), size, size, mid(size < 64 ? 0.84 : 0.7), { bg: COAL, round: size < 64 ? 0.16 : 0.2 });
await draw(join(web, 'icon-180.png'), 180, 180, mid(0.68), { bg: COAL });
await draw(join(web, 'icon-maskable-512.png'), 512, 512, mid(0.56), { bg: COAL });
await draw(join(web, 'social.png'), 1200, 630, [[WHOLE, 0.72, 0.5, 0.5]], { bg: COAL });

// Android shows the middle two thirds of the foreground, cut to a shape of the phone's choice. The notification icon is the emblem's outline in white.
const res = at('apps/mobile/android/app/src/main/res');
for (const [density, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
  await draw(join(res, `mipmap-${density}/ic_launcher.png`), 48 * k, 48 * k, mid(0.72), { bg: COAL, round: 0.2 });
  await draw(join(res, `mipmap-${density}/ic_launcher_round.png`), 48 * k, 48 * k, mid(0.62), { bg: COAL, round: 0.5 });
  await draw(join(res, `mipmap-${density}/ic_launcher_foreground.png`), 108 * k, 108 * k, mid(0.42));
  await draw(join(res, `drawable-${density}/ic_stat_yek.png`), 24 * k, 24 * k, mid(0.88), { white: true });
}

// iOS rounds the corners itself and refuses transparency.
const ios = at('apps/mobile/ios/App/App/Assets.xcassets');
await draw(join(ios, 'AppIcon.appiconset/AppIcon-512@2x.png'), 1024, 1024, mid(0.66), { bg: COAL });
for (const n of ['', '-1', '-2']) await draw(join(ios, `Splash.imageset/splash-2732x2732${n}.png`), 2732, 2732, [[WHOLE, 0.2, 0.5, 0.5]], { bg: COAL });

// Desktop icons. Mac icons carry their own rounded square with a margin.
const desk = at('apps/desktop/src-tauri/icons'), tmp = mkdtempSync(join(tmpdir(), 'yek-icons-'));
await draw(join(tmp, 'square.png'), 1024, 1024, mid(0.72), { bg: COAL, round: 0.16 });
await draw(join(tmp, 'mac.png'), 1024, 1024, mid(0.56), { bg: COAL, margin: 0.098, round: 0.225 });
for (const [from, files] of [['square', ['32x32.png', '128x128.png', '128x128@2x.png', 'icon.ico', 'icon.png']], ['mac', ['icon.icns']]]) {
  execFileSync('npx', ['tauri', 'icon', join(tmp, `${from}.png`), '-o', join(tmp, from)], { cwd: at('apps/desktop'), stdio: 'ignore' });
  for (const f of files) copyFileSync(join(tmp, from, f), join(desk, f));
}
// Installer pictures: Windows setup (.exe and .msi, whose texts are black and need a white part) and the window of the macOS disk image.
const inst = at('apps/desktop/src-tauri/installer');
await draw(join(inst, 'nsis-header.bmp'), 150, 57, [[EMBLEM, 0.76, 0.5, 0.5]], { bg: COAL });
await draw(join(inst, 'nsis-sidebar.bmp'), 164, 314, [[WHOLE, 0.36, 0.5, 0.46]], { bg: COAL });
await draw(join(inst, 'wix-banner.bmp'), 493, 58, [[EMBLEM, 0.76, 0.94, 0.5]], { bg: '#ffffff', rects: [[434, 0, 59, 58, COAL]] });
await draw(join(inst, 'wix-dialog.bmp'), 493, 312, [[WHOLE, 0.36, 82 / 493, 0.46]], { bg: '#ffffff', rects: [[0, 0, 164, 312, COAL]] });
await draw(join(inst, 'dmg-background.png'), 660, 400, [[WORDMARK, 0.1, 0.5, 0.14]], { bg: '#ffffff', rects: [[0, 0, 660, 112, COAL]] }); // Finder writes the names of the icons in black.
await browser.close();
