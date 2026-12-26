import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { register, world, type Seat, type World } from './world.ts';

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const SIZES = { small: [320, 568], phone: [390, 844], landscape: [844, 390], tablet: [768, 1024], desktop: [1366, 768] } as const;
const SCREENS = ['home', 'play', 'practice', 'online', 'lan', 'compete', 'challenges', 'teams', 'cups', 'ranks', 'friends', 'profile', 'history', 'settings', 'help', 'auth'];
let w: World, a: Seat; beforeAll(async () => { w = await world(); }); afterAll(async () => { await w?.stop(); });

/** What a person would trip over: sideways scrolling, controls too small to hit, text cut off inside a button. */
const faults = (s: Seat) => s.page.evaluate(() => {
  const out: string[] = [], W = document.documentElement.clientWidth, name = (e: Element) => `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40)}"`;
  if (document.documentElement.scrollWidth > W + 1) { const e = [...document.querySelectorAll('main *, header *')].filter((x) => x.getBoundingClientRect().right > W + 1 && !x.closest('.overflow-x-auto')).slice(0, 3); out.push(`scrolls sideways to ${document.documentElement.scrollWidth}: ${e.map(name).join(', ')}`); }
  for (const e of document.querySelectorAll<HTMLElement>('button, a[href], input:not(.sr-only), select, summary')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest('.sr-only') || e.classList.contains('sr-only') || getComputedStyle(e).display === 'inline' || (e as HTMLInputElement).type === 'range') continue;
    if (r.height < 32 || r.width < 32) out.push(`small target ${Math.round(r.width)}x${Math.round(r.height)}: ${name(e)}`); if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible') out.push(`cut off: ${name(e)}`);
    if (e.matches('.btn, .grid a, [role=radio]') && [...e.querySelectorAll('span')].some((x) => !x.classList.contains('truncate') && x.getBoundingClientRect().right > r.right + 1)) out.push(`text sticks out: ${name(e)}`);
  }
  // Words that are wider than the box that holds them, or that run over a picture. Every piece of text is measured, not only elements.
  const walk = document.createTreeWalker(document.querySelector('main') ?? document.body, NodeFilter.SHOW_TEXT), pics = [...document.querySelectorAll('main img')].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
  while (walk.nextNode()) {
    const t = walk.currentNode, up = t.parentElement!; if (!t.textContent!.trim() || up.closest('svg, select, .sr-only, .truncate, .no-bar, .overflow-x-auto, [aria-hidden=true], [data-card]') || !up.checkVisibility()) continue;
    let box = up; while (getComputedStyle(box).display === 'inline' && box.parentElement) box = box.parentElement; const range = document.createRange(); range.selectNodeContents(t); const b = box.getBoundingClientRect(), say = `"${t.textContent!.trim().slice(0, 40)}"`;
    for (const r of range.getClientRects()) { if (r.right > b.right + 1.5 || r.left < b.left - 1.5) out.push(`wider than its box: ${say}`); if (pics.some((p) => Math.min(p.right, r.right) - Math.max(p.left, r.left) > 1 && Math.min(p.bottom, r.bottom) - Math.max(p.top, r.top) > 4)) out.push(`runs over a picture: ${say}`); }
  }
  return [...new Set(out)];
});
/** On the table nothing may cover the seats, the piles, the hand or the player's own row. Only a hand that is swiped sideways may go past the edge. */
const overlaps = (s: Seat) => s.page.evaluate(() => {
  const box = (sel: string) => [...document.querySelectorAll(sel)].map((e) => ({ n: `${sel.replace(/.*=|\]/g, '')} ${e.getAttribute('aria-label') ?? ''}`, r: e.getBoundingClientRect() })), hand = document.querySelector('[data-testid=hand]'), swiped = !!hand && hand.scrollWidth > hand.clientWidth + 1, all = [...box('[data-testid=seat]'), ...box('[data-at=pile]'), ...box('[data-at=discard]'), ...box('[data-testid=color]'), ...box('[data-card]'), ...box('table header')], out: string[] = [], pad = 3;
  for (let i = 0; i < all.length; i++) { const a = all[i]!; if ((a.r.left < -1 || a.r.right > innerWidth + 1 || a.r.top < -1) && !(swiped && a.n.startsWith('[data-card'))) out.push(`${a.n} leaves the screen`); for (const b of all.slice(i + 1)) if (a.r.left + pad < b.r.right && b.r.left + pad < a.r.right && a.r.top + pad < b.r.bottom && b.r.top + pad < a.r.bottom && !(a.n.startsWith('pile') && b.n.startsWith('color')) && !(a.n.startsWith('discard') && b.n.startsWith('color')) && !(a.n.startsWith('[data-card') && b.n.startsWith('[data-card'))) out.push(`${a.n} overlaps ${b.n}`); }
  return out;
});
const access = async (s: Seat) => { await s.page.evaluate(axe); return s.page.evaluate(async () => { const r = await (window as unknown as { axe: { run(c: object, o: object): Promise<{ violations: { id: string; impact: string; nodes: { target: string[]; failureSummary: string }[] }[] }> } }).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }); return r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${n.failureSummary.split('\n')[1] ?? ''}`).join(' | ')}`); }); };

it('every screen fits every size', async () => {
  a = await w.device('Layout'); await register(a, 'layout_check'); const bad: string[] = [];
  for (const [size, [width, height]] of Object.entries(SIZES)) { await a.page.setViewportSize({ width, height }); for (const s of SCREENS) { await a.go(s); await a.page.waitForTimeout(120); for (const f of await faults(a)) bad.push(`${size} ${s}: ${f}`); await a.shot(`${size}-${s}`); } }
  expect(bad).toEqual([]);
});
it('every screen passes the accessibility rules, in dark, with white panels and in large text', async () => {
  const bad: string[] = []; await a.page.setViewportSize({ width: 390, height: 844 });
  for (const mode of ['dark', 'white', 'large']) {
    await a.go('settings'); if (mode === 'white') await a.page.getByLabel('Dark panels').click({ force: true }); if (mode === 'large') await a.page.getByLabel('Larger text').click({ force: true });
    for (const s of SCREENS) { await a.go(s); await a.page.waitForTimeout(450); for (const f of await access(a)) bad.push(`${mode} ${s}: ${f}`); if (mode !== 'dark') { for (const f of await faults(a)) bad.push(`${mode} ${s}: ${f}`); await a.shot(`${mode}-${s}`); } }
  }
  await a.go('settings'); await a.page.getByLabel('Dark panels').click({ force: true }); await a.page.getByLabel('Larger text').click({ force: true }); expect(bad).toEqual([]);
});
it('every screen fits in French and Portuguese', async () => {
  const bad: string[] = [];
  for (const lang of ['fr', 'pt']) { await a.go('settings'); await a.page.locator('select').filter({ hasText: 'Português' }).selectOption(lang); for (const size of ['small', 'phone', 'desktop'] as const) { const [width, height] = SIZES[size]; await a.page.setViewportSize({ width, height }); for (const s of SCREENS) { await a.go(s); await a.page.waitForTimeout(120); for (const f of await faults(a)) bad.push(`${lang} ${size} ${s}: ${f}`); await a.shot(`${lang}-${size}-${s}`); } } }
  await a.go('settings'); await a.page.locator('select').filter({ hasText: 'Português' }).selectOption('en'); expect(bad).toEqual([]);
});
it('the table fits every size and passes the accessibility rules', async () => {
  const bad: string[] = [];
  for (const seats of [4, 7, 10]) {
    await a.go('practice'); const more = a.page.getByRole('group', { name: 'Seats' }).getByRole('button', { name: 'More' }); while ((await a.page.getByRole('group', { name: 'Seats' }).locator('output').textContent()) !== String(seats)) await more.click();
    await a.page.getByTestId('practice-start').click(); await a.page.getByTestId('hand').waitFor(); await a.page.waitForTimeout(2600);
    for (const [size, [width, height]] of Object.entries(SIZES)) { await a.page.setViewportSize({ width, height }); await a.page.waitForTimeout(350); for (const f of [...(await faults(a)), ...(await overlaps(a))]) bad.push(`${size} ${seats}: ${f}`); await a.shot(`${size}-table-${seats}`); }
    for (const f of await access(a)) bad.push(`table ${seats}: ${f}`); await a.page.getByRole('button', { name: 'Leave' }).first().click(); await a.page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click(); await a.page.getByTestId('table').waitFor({ state: 'detached' });
  }
  expect(bad).toEqual([]); expect(a.errors).toEqual([]);
});
it('a big hand stays inside the screen or is swiped, and never hides the only card that fits', async () => {
  const bad: string[] = [];
  for (const n of [9, 13, 16, 22]) {
    await a.page.setViewportSize({ width: 1366, height: 768 }); await a.page.evaluate(() => localStorage.removeItem('yek:practice')); await a.go('practice'); await a.page.getByTestId('practice-start').click(); await a.page.getByTestId('hand').waitFor(); await a.page.waitForTimeout(1500);
    // Rewrites the saved game: my turn, n cards in hand, of which only the last one fits. This page must not save over it before it goes.
    await a.page.evaluate((n) => {
      type C = { c: string | null; k: string; n: number }; const saved = JSON.parse(localStorage.getItem('yek:local-hub')!), room = saved.snap.rooms.find((x: { seats: { bot: string | null; left: boolean }[] }) => x.seats.some((s) => !s.bot && !s.left)), me = room.seats.find((s: { bot: string | null }) => !s.bot).pid, r = room.match.round, seat = r.seats.find((s: { pid: string }) => s.pid === me);
      const all: C[] = [...seat.hand, ...r.draw, ...r.discard], take = (f: (c: C) => boolean) => { const i = all.findIndex(f); if (i < 0) throw new Error('no such card left for the hand'); return all.splice(i, 1)[0]!; }, top = take((c) => c.c === 'yellow' && c.k === 'num'); seat.hand = [take((c) => c.c === 'yellow' && c.k === 'num')];
      while (seat.hand.length < n) seat.hand.push(take((c) => !!c.c && c.c !== 'yellow' && c.k === 'num' && c.n !== top.n)); Object.assign(r, { discard: [top], draw: all, color: 'yellow', phase: 'turn', pending: 0, drawnId: null, w4: null, turn: r.seats.indexOf(seat) });
      localStorage.setItem('yek:local-hub', JSON.stringify(saved)); Storage.prototype.setItem = () => {};
    }, n);
    await a.page.reload(); await a.page.getByTestId('hand').waitFor(); await expect.poll(() => a.page.locator('[data-testid=hand] [data-card]').count()).toBe(n); expect(await a.page.locator('[data-testid=hand] [data-playable]').count()).toBe(1);
    for (const [size, [width, height]] of Object.entries(SIZES)) {
      await a.page.setViewportSize({ width, height }); await a.page.waitForTimeout(700); for (const f of [...(await faults(a)), ...(await overlaps(a))]) bad.push(`${size} ${n}: ${f}`); await a.shot(`${size}-hand-${n}`);
      const seen = await a.page.locator('[data-testid=hand] [data-playable]').evaluate((e) => { const r = e.getBoundingClientRect(), h = e.closest('[data-testid=hand]')!.getBoundingClientRect(); return r.left >= h.left - 1 && r.left + 26 <= h.right; }); if (!seen) bad.push(`${size} ${n}: the card that fits is out of sight`);
    }
    await a.page.getByRole('button', { name: 'Leave' }).first().click(); await a.page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click(); await a.page.getByTestId('table').waitFor({ state: 'detached' });
  }
  expect(bad).toEqual([]); expect(a.errors).toEqual([]);
});
