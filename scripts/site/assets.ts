// Makes the pictures of the website from what is already in the project.
//
//   npx tsx scripts/site/assets.ts            brand marks, fonts, icons, share picture, screenshots of the game
//   npx tsx scripts/site/hero.tsx             the picture behind the title
//   npx tsx scripts/site/screenshots.ts …     the screenshots of the real game (see the head of that file)
//
// The logo is the supplied one, the icons are the icons of the game, the fonts come with their licence, and every
// picture of the game is a photograph of the game running. Nothing is fetched and nothing is drawn twice.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const root = resolve(import.meta.dirname, '../..'), site = join(root, 'apps/site/public/assets'), shots = resolve(process.env.SHOTS ?? '/tmp/shots');
const client = join(root, 'apps/client'), font = join(root, 'node_modules/@fontsource-variable/archivo/files');
for (const d of ['brand', 'font', 'icons', 'img']) mkdirSync(join(site, d), { recursive: true });
const have = (p: string) => existsSync(p);

/** The logo, the emblem and the icons of the game, and the type with its licence. */
async function marks() {
  copyFileSync(join(client, 'src/assets/logo.png'), join(site, 'brand/logo.png'));
  copyFileSync(join(client, 'src/assets/emblem.png'), join(site, 'brand/emblem.png'));
  await sharp(join(client, 'src/assets/emblem.png')).resize({ height: 192 }).webp({ lossless: true, effort: 6 }).toFile(join(site, 'brand/emblem-96.webp'));
  for (const i of ['icon-32', 'icon-180', 'icon-192', 'icon-512', 'icon-maskable-512']) if (have(join(client, 'public', `${i}.png`))) copyFileSync(join(client, 'public', `${i}.png`), join(site, 'icons', `${i}.png`));
  for (const f of ['archivo-latin-wdth-normal.woff2', 'archivo-latin-ext-wdth-normal.woff2', 'archivo-latin-standard-normal.woff2']) if (have(join(font, f))) copyFileSync(join(font, f), join(site, 'font', f));
  if (have(join(root, 'node_modules/@fontsource-variable/archivo/LICENSE'))) copyFileSync(join(root, 'node_modules/@fontsource-variable/archivo/LICENSE'), join(site, 'font/LICENSE.txt'));
  console.log('brand marks');
}
/** The picture shown when the website is shared: the name, the line and the emblem, in the type of the website. */
async function share() {
  const b64 = (p: string) => readFileSync(p).toString('base64');
  const page = await (await chromium.launch()).newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
    @font-face{font-family:'Archivo';font-weight:100 900;font-stretch:62% 125%;src:url(data:font/woff2;base64,${b64(join(site, 'font/archivo-latin-wdth-normal.woff2'))}) format('woff2')}
    html,body{margin:0;padding:0;background:#141416}
    div{position:relative;width:1200px;height:630px;background:#141416;overflow:hidden}
    .dark{position:absolute;left:700px;top:0;width:500px;height:630px;background:#0d0d0f;clip-path:polygon(220px 0,100% 0,100% 100%,0 100%)}
    .em{position:absolute;left:812px;top:64px;width:308px}
    .bar{position:absolute;left:88px;top:112px;width:64px;height:8px;background:#c6ff00}
    h1{position:absolute;left:78px;top:158px;margin:0;font-family:'Archivo';font-weight:900;font-stretch:125%;font-size:168px;line-height:.86;letter-spacing:-.03em;color:#fff;text-transform:uppercase}
    h1 i{color:#c6ff00;font-style:normal}
    p{position:absolute;left:88px;top:512px;margin:0;font-family:'Archivo';font-weight:800;font-stretch:112%;font-size:40px;color:#c6ff00;letter-spacing:.01em}
    .foot{position:absolute;left:0;bottom:0;width:1200px;height:12px;background:#c6ff00}
  </style></head><body><div><div class="dark"></div><img class="em" src="data:image/png;base64,${b64(join(site, 'brand/emblem.png'))}" alt=""><div class="bar"></div><h1>YEK<i>!</i><br>Arena</h1><p>The Next Move Is Yours.</p><div class="foot"></div></div></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  const og = await page.screenshot({ type: 'png' });
  await page.context().browser()?.close();
  writeFileSync(join(site, 'brand/og.png'), og); writeFileSync(join(root, 'apps/site/public/og.png'), og);
  console.log('share picture', og.length, 'bytes');
}
/** The screenshots of the game, smaller and as WebP. Only the pictures the website uses are made. */
const SHOTS: [string, string][] = [['table', 'table'], ['room', 'room'], ['lan', 'lan'], ['practice', 'practice'], ['lobby', 'online-lobby']];
async function screenshots() {
  let n = 0;
  for (const [out, src] of SHOTS) {
    if (!have(join(shots, `${src}.png`))) { console.log('missing screenshot:', src); continue; }
    for (const w of [1600, 960]) { await sharp(join(shots, `${src}.png`)).resize({ width: w, withoutEnlargement: true }).webp({ quality: 78, effort: 5 }).toFile(join(site, 'img', `${out}-${w}.webp`)); n++; }
  }
  if (have(join(shots, 'table-phone.png'))) { await sharp(join(shots, 'table-phone.png')).resize({ width: 780, withoutEnlargement: true }).webp({ quality: 80, effort: 5 }).toFile(join(site, 'img/table-phone-780.webp')); n++; }
  console.log('screenshots', n);
}
await marks();
if (!process.argv.includes('--no-share')) await share();
if (!process.argv.includes('--no-shots')) await screenshots();
