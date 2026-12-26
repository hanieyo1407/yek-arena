// Makes the picture behind the title of the website, from the drawings of the game itself.
//
//   npx tsx scripts/site/hero.ts [--png /tmp/view]
//
// The scene is built with the same React components the website and the game use (the cards, the card backs, the faces),
// laid out with plain CSS in a real browser, and photographed. Nothing is fetched and nothing is drawn by hand twice.
// The result is three pictures in apps/site/public/assets/img: hero-1600.webp, hero-960.webp and hero-tall.webp.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import { Avatar } from '../../apps/site/src/lib/avatars.tsx';
import { CardBack, CardFace, card } from '../../apps/site/src/lib/cards.tsx';

const root = resolve(import.meta.dirname, '../..'), out = join(root, 'apps/site/public/assets/img'), keep = process.argv.includes('--png') ? process.argv[process.argv.indexOf('--png') + 1] : '';
mkdirSync(out, { recursive: true }); if (keep) mkdirSync(keep, { recursive: true });
const b64 = (p: string) => readFileSync(p).toString('base64');
const FONT = b64(join(root, 'apps/site/public/assets/font/archivo-latin-wdth-normal.woff2'));
const EMBLEM = `data:image/png;base64,${b64(join(root, 'apps/site/public/assets/brand/emblem.png'))}`;

const svg = (el: unknown) => renderToStaticMarkup(el as never);
const face = (c: Parameters<typeof CardFace>[0]['card'], cls = '', style = '') => `<div class="cs ${cls}" style="${style}">${svg(<CardFace card={c} />)}</div>`;
const back = (cls = '', style = '') => `<div class="cs ${cls}" style="${style}">${svg(<CardBack emblem={EMBLEM} />)}</div>`;
const who = (id: string, frame: string, style = '') => `<div class="who" style="${style}">${svg(<Avatar id={id} frame={frame} size={96} />)}</div>`;

const fan = (cards: ReturnType<typeof card>[], width: number, spread: number, lift: number) =>
  cards.map((c, i) => { const mid = (cards.length - 1) / 2, d = i - mid; return face(c, '', `width:${width}px;transform:translate(${d * spread}px,${Math.abs(d) * lift}px) rotate(${d * 6}deg);z-index:${10 - Math.abs(d)}`); }).join('');
const hand = (n: number, width: number, spread: number, lift: number) =>
  Array.from({ length: n }, (_, i) => { const mid = (n - 1) / 2, d = i - mid; return back('', `width:${width}px;transform:translate(${d * spread}px,${Math.abs(d) * lift}px) rotate(${d * 7}deg);z-index:${10 - Math.abs(d)}`); }).join('');

const base = `
@font-face{font-family:'Archivo';font-weight:100 900;font-stretch:62% 125%;src:url(data:font/woff2;base64,${FONT}) format('woff2')}
*{box-sizing:border-box}html,body{margin:0;padding:0;background:#141416}
body{font-family:'Archivo',sans-serif;font-stretch:100%}
.stage{position:relative;overflow:hidden;background:#141416}
.card{display:block;width:100%;height:auto;filter:drop-shadow(0 6px 10px rgb(0 0 0 / .55))}
.cs{position:absolute;transform-origin:50% 90%}
.who{position:absolute;line-height:0;filter:drop-shadow(0 8px 12px rgb(0 0 0 / .5))}
.cut{clip-path:polygon(0 0,calc(100% - var(--c)) 0,100% var(--c),100% 100%,var(--c) 100%,0 calc(100% - var(--c)))}
`;

/** The wide picture: a card table seen from above, pushed to the right so that the words of the page have room on the left. */
function wide() {
  const W = 1600, H = 900;
  const seats = [['fox', 'quad', 0], ['owl', 'notch', 1], ['cat', 'laurel', 2]] as const;
  return `<div class="stage" style="width:${W}px;height:${H}px">
    <div style="position:absolute;inset:0;background:radial-gradient(62% 76% at 66% 42%,#2a2a31 0%,#1a1a1e 44%,#0e0e10 100%)"></div>
    <div class="table cut" style="--c:64px;position:absolute;left:480px;top:20px;width:1200px;height:860px;transform:rotate(-3.5deg);background:#212228;box-shadow:inset 0 0 0 2px #34353c, 0 40px 90px rgb(0 0 0 / .6)">
      <div class="cut" style="--c:54px;position:absolute;inset:22px;box-shadow:inset 0 0 0 3px rgb(198 255 0 / .4)"></div>
      <div class="cut" style="--c:44px;position:absolute;inset:44px;background:radial-gradient(70% 90% at 34% 26%,#1e1f25 0%,#17181d 55%,#111116 100%);box-shadow:inset 0 0 0 2px #2f3037"></div>
    </div>
    ${seats.map(([id, frame, i]) => `<div style="position:absolute;left:${700 + i * 296}px;top:${78 + Math.abs(i - 1) * 22}px;width:200px;height:210px">
        ${who(id, frame, 'left:52px;top:0')}
        <div style="position:absolute;left:100px;top:132px">${hand(4, 76, 22, 5)}</div>
      </div>`).join('')}
    <div style="position:absolute;left:968px;top:322px;width:300px;height:236px">
      <div style="position:absolute;inset:0;border:3px dashed rgb(198 255 0 / .9);clip-path:polygon(0 0,calc(100% - 26px) 0,100% 26px,100% 100%,26px 100%,0 calc(100% - 26px))"></div>
      ${back('', 'left:28px;top:34px;width:132px;transform:rotate(-7deg)')}
      ${back('', 'left:34px;top:28px;width:132px;transform:rotate(-4deg)')}
      ${face(card('yellow', 'num', 7), '', 'left:152px;top:42px;width:132px;transform:rotate(9deg);z-index:12')}
    </div>
    <div style="position:absolute;left:1318px;top:372px;width:250px;height:190px">
      ${face(card('blue', 'skip'), '', 'left:0;top:12px;width:108px;transform:rotate(-13deg)')}
      ${face(card('red', 'num', 3), '', 'left:66px;top:0;width:108px;transform:rotate(3deg)')}
      ${face(card('green', 'draw2'), '', 'left:128px;top:16px;width:108px;transform:rotate(15deg);z-index:12')}
    </div>
    <div style="position:absolute;left:1132px;top:648px;width:190px;height:150px">${hand(3, 82, 26, 6)}</div>
    <div style="position:absolute;left:684px;top:606px;width:620px;height:250px">
      ${fan([card('red', 'num', 5), card('blue', 'reverse'), card(null, 'wild'), card('yellow', 'num', 2), card('green', 'skip')], 128, 86, 15)}
    </div>
    <div style="position:absolute;inset:0;background:linear-gradient(90deg,#141416 0%,#141416 21%,rgb(20 20 22 / .93) 33%,rgb(20 20 22 / .55) 47%,rgb(20 20 22 / .1) 63%,rgb(20 20 22 / 0) 75%)"></div>
    <div style="position:absolute;inset:0;background:linear-gradient(0deg,rgb(17 17 19 / .9) 0%,rgb(17 17 19 / .12) 16%,rgb(17 17 19 / 0) 30%)"></div>
    <div style="position:absolute;inset:0;background:radial-gradient(74% 84% at 60% 44%,rgb(0 0 0 / 0) 42%,rgb(6 6 7 / .68) 100%)"></div>
  </div>`;
}
/** The tall picture for telephones: the same table, seen closer, in the upper half of the frame. */
function tall() {
  const W = 900, H = 1200;
  const seats = [['fox', 'quad', 0], ['owl', 'notch', 1], ['cat', 'laurel', 2]] as const;
  return `<div class="stage" style="width:${W}px;height:${H}px">
    <div style="position:absolute;inset:0;background:radial-gradient(80% 40% at 50% 22%,#2a2a31 0%,#1a1a1e 46%,#0e0e10 100%)"></div>
    <div class="table cut" style="--c:46px;position:absolute;left:-60px;top:16px;width:1020px;height:560px;transform:rotate(-2.5deg);background:#212228;box-shadow:inset 0 0 0 2px #34353c, 0 30px 60px rgb(0 0 0 / .6)">
      <div class="cut" style="--c:38px;position:absolute;inset:16px;box-shadow:inset 0 0 0 3px rgb(198 255 0 / .4)"></div>
      <div class="cut" style="--c:30px;position:absolute;inset:32px;background:radial-gradient(70% 90% at 40% 24%,#1e1f25 0%,#17181d 55%,#111116 100%);box-shadow:inset 0 0 0 2px #2f3037"></div>
    </div>
    ${seats.map(([id, frame, i]) => `<div style="position:absolute;left:${92 + i * 264}px;top:${62 + Math.abs(i - 1) * 16}px;width:176px;height:160px">
        ${who(id, frame, 'left:40px;top:0')}
        <div style="position:absolute;left:88px;top:100px">${hand(4, 60, 17, 4)}</div>
      </div>`).join('')}
    <div style="position:absolute;left:330px;top:212px;width:248px;height:196px">
      <div style="position:absolute;inset:0;border:3px dashed rgb(198 255 0 / .9);clip-path:polygon(0 0,calc(100% - 22px) 0,100% 22px,100% 100%,22px 100%,0 calc(100% - 22px))"></div>
      ${back('', 'left:22px;top:26px;width:108px;transform:rotate(-7deg)')}
      ${back('', 'left:28px;top:20px;width:108px;transform:rotate(-4deg)')}
      ${face(card('yellow', 'num', 7), '', 'left:126px;top:30px;width:108px;transform:rotate(9deg);z-index:12')}
    </div>
    <div style="position:absolute;left:54px;top:200px;width:210px;height:160px">
      ${face(card('blue', 'skip'), '', 'left:0;top:10px;width:78px;transform:rotate(-13deg)')}
      ${face(card('red', 'num', 3), '', 'left:48px;top:0;width:78px;transform:rotate(3deg)')}
      ${face(card('green', 'draw2'), '', 'left:98px;top:12px;width:78px;transform:rotate(15deg);z-index:12')}
    </div>
    ${who('panda', 'plain', 'left:726px;top:300px')}
    <div style="position:absolute;left:150px;top:430px;width:620px;height:240px">
      ${fan([card('red', 'num', 5), card('blue', 'reverse'), card(null, 'wild'), card('yellow', 'num', 2), card('green', 'skip')], 118, 82, 13)}
    </div>
    <div style="position:absolute;inset:0;background:linear-gradient(0deg,#141416 0%,#141416 33%,rgb(20 20 22 / .96) 41%,rgb(20 20 22 / .5) 53%,rgb(20 20 22 / 0) 72%)"></div>
    <div style="position:absolute;inset:0;background:radial-gradient(84% 40% at 50% 24%,rgb(0 0 0 / 0) 44%,rgb(6 6 7 / .6) 100%)"></div>
  </div>`;
}
const browser = await chromium.launch();
async function shoot(html: string, w: number, h: number, file: string, scale = 2) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  page.on('pageerror', (e) => console.log('PAGE ERROR', String((e as Error).stack)));
  await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${base}</style></head><body>${html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ type: 'png' });
  await page.close();
  const img = sharp(png, { density: 72 });
  if (keep) writeFileSync(join(keep, file.replace('.webp', '.png')), png);
  await img.resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).webp({ quality: 80, effort: 6, smartSubsample: true }).toFile(join(out, file));
  console.log(file, `${w}×${h}`, `${(await sharp(join(out, file)).metadata()).size ?? ''}`.trim());
}
await shoot(wide(), 1600, 900, 'hero-1600.webp');
await shoot(wide(), 1600, 900, 'hero-960.webp', 1).catch(() => {});
await shoot(tall(), 900, 1200, 'hero-tall.webp');
// The smaller wide picture is the same scene, scaled down.
await sharp(join(out, 'hero-1600.webp')).resize(960, 540, { kernel: 'lanczos3' }).webp({ quality: 80, effort: 6, smartSubsample: true }).toFile(join(out, 'hero-960.webp'));
await browser.close();
console.log('done');
