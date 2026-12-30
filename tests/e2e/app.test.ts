import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DESKTOP, LANDSCAPE, PHONE, play, register, relay, world, type Seat, type World } from './world.ts';

let w: World; beforeAll(async () => { w = await world(); }); afterAll(async () => { await w?.stop(); });
afterEach(async () => { for (const s of w.seats.splice(0)) { expect(s.errors, `${s.name} logged errors`).toEqual([]); await s.close(); } });
const text = (s: Seat, id: string) => s.page.getByTestId(id).first().textContent();

describe('offline', () => {
  it('plays a practice match to the end, survives a reload half way, and records it on the device', async () => {
    const a = await w.device('Chikondi', PHONE); await a.go('practice'); await a.page.getByTestId('practice-start').click(); await a.page.getByTestId('hand').waitFor(); await a.shot('dealt');
    await play([a], { stop: (n) => n >= 3 }); await a.page.reload(); await a.page.getByTestId('hand').waitFor(); await a.go('home'); await a.page.getByText('You have a game waiting').click(); await a.page.getByTestId('hand').waitFor();
    await play([a]); await a.shot('over'); expect(await text(a, 'outcome')).toMatch(/You win|You finished in place/); await a.page.getByTestId('leave-result').click();
    await a.go('history'); expect(await a.page.getByTestId('history-row').count()).toBe(1); await a.shot('history'); await a.go('profile'); await a.page.getByText(/\/100 XP|\/\d+ XP/).first().waitFor(); await a.shot('profile');
  });
  it('answers the Android back button: closes a sheet, asks before leaving a match, goes back, then leaves the app', async () => {
    const a = await w.device('Yankho', PHONE), press = async () => { await a.page.evaluate(() => { dispatchEvent(new Event('test-back')); }); await a.page.waitForTimeout(300); }, hash = () => a.page.evaluate(() => location.hash), left = () => a.page.evaluate(() => document.documentElement.dataset.left === '1');
    await a.go('home'); await a.go('settings'); await press(); expect(await hash()).toBe('#/home'); expect(await left()).toBe(false);
    await a.go('practice'); await a.page.getByTestId('practice-start').click(); await a.page.getByTestId('hand').waitFor(); await press(); expect(await a.page.locator('dialog[open]').count()).toBe(1); expect(await hash()).toBe('#/table'); await a.shot('back-asks');
    await press(); expect(await a.page.locator('dialog[open]').count()).toBe(0); expect(await a.page.getByTestId('hand').isVisible()).toBe(true);
    await a.go('home'); await press(); expect(await left()).toBe(true);
  });
  it('records a match somebody left as lost, without disturbing the next one', async () => {
    const a = await w.device('Limbani', PHONE), start = async () => { await a.go('practice'); await a.page.getByTestId('practice-start').click(); await a.page.getByTestId('hand').waitFor(); }, lost = () => a.page.evaluate(() => (JSON.parse(localStorage.getItem('yek:profile')!) as { history: { forfeited: boolean }[] }).history.filter((m) => m.forfeited).length);
    await start(); await a.page.getByRole('button', { name: 'Leave' }).first().click(); await a.page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click(); await a.page.getByTestId('table').waitFor({ state: 'detached' }); await start();
    await expect.poll(lost, { timeout: 100_000 }).toBe(1); expect(await a.page.getByTestId('match-over').count()).toBe(0); expect(await a.page.getByTestId('hand').isVisible()).toBe(true);
  });
  it('checks and rewards a challenge', { timeout: 600_000 }, async () => {
    const a = await w.device('Thoko', DESKTOP); await a.go('challenges'); await a.shot('challenges'); const card = a.page.locator('article', { hasText: 'YEK! Master' }).first(); let done = false;
    // The goal counts YEK! calls across matches, so playing on must complete it sooner or later. How many matches that takes is up to the cards, hence the longer limit.
    for (let i = 0; i < 8 && !done; i++) { await a.go('challenges'); await card.getByRole('button').click(); await a.page.getByTestId('hand').waitFor(); await play([a]); done = await a.page.getByText('Challenge complete').isVisible(); if (done) await a.shot('complete'); await a.page.getByTestId('leave-result').click(); }
    expect(done).toBe(true); await a.go('challenges'); await a.page.getByText('1 of 36 complete').waitFor();
  });
  it('runs a tournament with computer players to its champion', async () => {
    const a = await w.device('Mphatso', LANDSCAPE); await a.go('cups?mode=local'); await a.page.getByTestId('new-cup').click(); await a.page.getByTestId('cup-name').fill('Kitchen Cup');
    await a.page.getByTestId('cup-ok').click(); await a.page.getByTestId('cup-join').click(); await a.page.getByTestId('cup-bot').click(); await a.page.getByTestId('bots-one').click(); await a.page.getByTestId('cup-bot').click(); await a.page.getByTestId('bots-one').click(); await a.page.getByTestId('cup-bot').click(); await a.page.getByTestId('bots-one').click();
    await a.page.getByText('4 / 8').waitFor(); await a.page.getByTestId('cup-start').click();
    for (let i = 0; i < 4; i++) { const where = await Promise.race([a.page.getByTestId('hand').waitFor({ timeout: 120_000 }).then(() => 'table'), a.page.getByTestId('champion').waitFor({ timeout: 120_000 }).then(() => 'done')]); if (where === 'done') break; await play([a]); await a.shot('cup-match'); await a.page.getByRole('button', { name: 'Back to the bracket' }).click(); await a.shot('bracket'); }
    await a.page.getByTestId('champion').waitFor({ timeout: 120_000 }); await a.shot('champion');
  });
});

describe('online', () => {
  it('shows a pending draw immediately, suppresses repeats and rolls back a delayed Hub refusal', async () => {
    const a = await w.device('Latency', PHONE), page = a.page;
    let draws = 0, staleId = '';
    const replies: (() => void)[] = [];
    await page.routeWebSocket('**/ws', (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((data) => {
        const msg = JSON.parse(String(data));
        // Force a real STALE reply, then hold it until the UI has been checked.
        if (msg.t === 'move' && msg.move.t === 'draw' && ++draws === 1) {
          staleId = msg.i;
          server.send(JSON.stringify({ ...msg, v: msg.v + 1 }));
        } else server.send(data);
      });
      server.onMessage((data) => {
        const msg = JSON.parse(String(data));
        if (msg.t === 'err' && msg.i === staleId) replies.push(() => socket.send(data));
        else socket.send(data);
      });
    });
    await register(a, 'latency');
    for (const id of ['open-room', 'create-ok', 'fill', 'start']) await page.getByTestId(id).click();
    await page.getByTestId('hand').waitFor();
    await play([a], { until: '[data-testid=draw]:enabled', ms: 20_000 });
    const draw = page.getByTestId('draw'), pile = page.getByTestId('pile');
    const hand = () => page.locator('[data-card]').evaluateAll((cards) => cards.map((c) => c.getAttribute('data-card')));
    const before = await hand();
    await draw.tap();
    expect(await draw.getAttribute('aria-busy')).toBe('true');
    expect(await pile.isDisabled()).toBe(true);
    expect(await hand()).toEqual(before);
    await draw.dispatchEvent('click');
    await page.keyboard.press('d');
    await expect.poll(() => replies.length).toBe(1);
    expect(draws).toBe(1);
    replies[0]!();
    await page.getByText('The table changed before your move arrived').waitFor();
    expect(await draw.isEnabled()).toBe(true);
    expect(await pile.getAttribute('aria-busy')).toBe('false');
    expect(await hand()).toEqual(before);
    await pile.tap();
    await expect.poll(async () => (await hand()).length).toBeGreaterThan(before.length);
    expect(draws).toBe(2);
  });

  it('keeps the room dialog in view when changing rules below the fold', async () => {
    const a = await w.device('RuleHost', PHONE);
    await register(a, 'rule_host');
    await a.page.getByTestId('open-room').click();
    const dialog = a.page.getByRole('dialog', { name: 'Open a room' });
    await dialog.getByText('Every rule').click();
    const same = dialog.getByText('Same kind', { exact: true });
    await same.scrollIntoViewIfNeeded();

    // Only the inner rules pane should scroll. A blank dialog still passes isVisible().
    const checkDialog = async () => {
      expect(await dialog.evaluate((el) => el.scrollTop)).toBe(0);
      expect(await dialog.getByTestId('create-ok').evaluate((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      })).toBe(true);
    };
    await same.tap();
    await checkDialog();
    const stacking = dialog.getByRole('radio', { name: 'Same kind' });
    expect(await stacking.isChecked()).toBe(true);

    await dialog.getByText('Seven-Zero', { exact: true }).tap();
    await checkDialog();
    expect(await dialog.getByRole('switch', { name: /^Seven-Zero/ }).isChecked()).toBe(true);
    expect(await stacking.isChecked()).toBe(true);
  });

  it('a phone and a computer share a room, chat, lose their connection, and finish the match', async () => {
    const a = await w.device('PhoneOne', PHONE), b = await w.device('DeskTwo', DESKTOP); await register(a, 'phone_one'); await register(b, 'desk_two');
    await a.page.getByTestId('open-room').click(); await a.page.getByTestId('create-ok').click(); const code = (await text(a, 'code'))!; expect(code).toHaveLength(5); await a.shot('room');
    await b.page.getByTestId('room-code').fill(code); await b.page.getByTestId('join-code').click(); await b.page.getByTestId('waiting').waitFor();
    await b.page.getByPlaceholder('Message').first().fill('Moni nonse'); await b.page.getByPlaceholder('Message').first().press('Enter'); await a.page.getByRole('button', { name: /^Chat/ }).click(); await a.page.locator('dialog').getByText('Moni nonse').waitFor(); await a.shot('chat'); await a.page.getByRole('button', { name: 'Close' }).click();
    await a.page.getByTestId('fill').click(); await b.page.getByTestId('ready').click(); await a.page.getByText('Everybody is ready').waitFor(); await b.shot('room'); await a.page.getByTestId('start').click(); await b.page.getByTestId('hand').waitFor();
    await play([a, b], { stop: (n) => n >= 4 }); await b.page.reload(); await b.page.getByTestId('hand').waitFor(); await b.shot('back');
    await play([a, b]); await a.shot('over'); await b.shot('over'); expect([await text(a, 'outcome'), await text(b, 'outcome')].filter((x) => x === 'You win').length).toBeLessThanOrEqual(1);
    await a.page.getByTestId('again').click(); await a.page.getByTestId('waiting').waitFor(); await b.page.getByTestId('waiting').waitFor();
  });
  it('keeps a match going across a server restart', async () => {
    const a = await w.device('Restart', DESKTOP); await register(a, 'restarter'); await a.page.getByTestId('open-room').click(); await a.page.getByTestId('create-ok').click(); await a.page.getByTestId('fill').click(); await a.page.getByTestId('start').click(); await a.page.getByTestId('hand').waitFor(); await play([a], { stop: (n) => n >= 2 });
    await w.restart(); await a.page.getByText('Connection lost. Reconnecting…').waitFor({ state: 'hidden', timeout: 30_000 }); await play([a]);
  });
  it('matches two strangers for a ranked game and ranks them', async () => {
    const a = await w.device('RankA', PHONE), b = await w.device('RankB', DESKTOP); await register(a, 'rank_a'); await register(b, 'rank_b');
    await a.page.getByTestId('queue-duel').click(); await a.shot('searching'); await b.page.getByTestId('queue-duel').click();
    await a.page.getByTestId('hand').waitFor(); await b.page.getByTestId('hand').waitFor(); await play([a, b]); await a.page.getByText(/^Rating [+−-]/).waitFor(); await a.shot('rated');
    await a.page.getByTestId('leave-result').click(); await a.go('ranks'); await a.page.getByText('rank_b').waitFor(); await a.page.getByText('rank_a').first().waitFor(); await a.shot('ranks'); await a.go('history'); await a.page.getByText(/Ranked/).first().waitFor();
  });
  it('friends find, accept, see and invite each other', async () => {
    const a = await w.device('FriendA', PHONE), b = await w.device('FriendB', DESKTOP); await register(a, 'friend_a'); await register(b, 'friend_b'); await a.go('friends'); await a.page.getByTestId('friend-search').fill('friend_b'); await a.page.getByTestId('friend-find').click(); await a.page.getByTestId('friend-add').click();
    await b.go('friends'); await b.page.getByRole('button', { name: 'Accept' }).click(); await a.page.getByText('Online now').waitFor(); await a.shot('friends'); await a.go('online'); await a.page.getByTestId('open-room').click(); await a.page.getByTestId('create-ok').click();
    await a.page.getByRole('button', { name: 'Friends' }).click(); await a.page.getByRole('button', { name: 'Invite' }).click(); await b.shot('invited'); await b.page.getByRole('button', { name: 'Join' }).first().click(); await b.page.getByTestId('waiting').waitFor();
  });
  it('a captain creates a team, and a tournament runs between people', async () => {
    const a = await w.device('Capt', DESKTOP), b = await w.device('Mate', PHONE); await register(a, 'captain_c'); await register(b, 'mate_m'); await a.go('teams'); await a.page.getByTestId('new-team').click(); await a.page.getByTestId('team-name').fill('Lake Stars'); await a.page.getByTestId('team-tag').fill('LAKE'); await a.shot('team-form'); await a.page.getByTestId('team-ok').click(); await a.page.getByText('No ranked team matches yet.').waitFor();
    await a.page.getByPlaceholder('Player name').fill('mate_m'); await a.page.getByRole('button', { name: 'Invite' }).click(); await b.go('teams'); await b.page.getByText('Lake Stars invites you').waitFor(); await b.page.getByRole('button', { name: 'Join', exact: true }).click(); await b.page.getByText(/2 members/).waitFor(); await a.shot('team'); await a.page.getByRole('button', { name: 'Close' }).click();
    await a.go('cups?mode=online'); await a.page.getByTestId('new-cup').click(); await a.page.getByTestId('cup-name').fill('Lilongwe Open'); await a.page.getByTestId('cup-ok').click(); await a.page.getByTestId('cup-join').click(); await b.go('cups?mode=online'); await b.page.getByTestId('cup-row').first().click(); await b.page.getByTestId('cup-join').click(); await a.page.getByText('2 / 8').waitFor(); await a.page.getByTestId('cup-start').click();
    await a.page.getByTestId('hand').waitFor(); await b.page.getByTestId('hand').waitFor(); await play([a, b]); await a.page.getByRole('button', { name: 'Back to the bracket' }).click(); await a.page.getByTestId('champion').waitFor(); await a.shot('champion');
  });
});

describe.runIf(relay)('local network', () => {
  it('finds a game by itself, joins it, and plays with no server and no account', async () => {
    const host = await w.device('HostPhone', PHONE, true), guest = await w.device('GuestDesk', DESKTOP, true); let calls = 0; guest.page.on('request', (r) => { if (r.url().includes('/api')) calls++; });
    await guest.go('lan'); await host.go('lan'); await host.page.getByTestId('host').click(); await host.page.getByTestId('waiting').waitFor(); await host.shot('hosting'); expect(await text(host, 'code')).toMatch(/^[0-9A-Z-]{6,9}$/);
    await guest.page.getByText('Game of HostPhone').waitFor({ timeout: 20_000 }); await guest.shot('found'); await guest.page.getByTestId('found-join').click(); await guest.page.getByTestId('waiting').waitFor(); await guest.shot('joined'); expect(await text(guest, 'mode')).toBe('Local network');
    await host.page.getByTestId('fill').click(); await guest.page.getByTestId('ready').click(); await host.page.getByTestId('start').click(); await guest.page.getByTestId('hand').waitFor(); await play([host, guest]); await guest.shot('over'); expect(calls).toBe(0);
    // The result stays readable when the host leaves, and the guest is told why there is no next match.
    host.relayDies(); await guest.page.getByTestId('cut-off').waitFor({ timeout: 30_000 }); expect(await text(guest, 'outcome')).toMatch(/You win|You finished in place/); await guest.shot('cut-off');
  });
  it('joins by code and by address, and says so when nobody answers', async () => {
    const host = await w.device('HostDesk', DESKTOP, true), guest = await w.device('GuestPhone', PHONE, true), web = await w.device('Browser', LANDSCAPE); await host.go('lan'); await host.page.getByTestId('host').click(); const code = (await text(host, 'code'))!, address = (await host.page.getByText(/^\d+\.\d+\.\d+\.\d+:\d+$/).first().textContent())!;
    await guest.go('lan'); await guest.page.getByTestId('lan-code').fill('192.168.255.254:7777'); await guest.page.getByTestId('lan-join').click(); await guest.page.getByTestId('lan-error').waitFor({ timeout: 30_000 }); await guest.shot('unreachable'); await guest.page.getByTestId('lan-code').fill(code); await guest.page.getByTestId('lan-join').click(); await guest.page.getByTestId('waiting').waitFor();
    // A plain browser cannot discover or host, but it can join by address.
    await web.go('lan'); expect(await web.page.getByTestId('host').count()).toBe(0); await web.page.getByTestId('lan-code').fill(address); await web.page.getByTestId('lan-join').click(); await web.page.getByTestId('waiting').waitFor(); await host.page.getByText('Browser').first().waitFor();
  });
  it('a guest who drops out returns to the same hand, and learns when the host is gone', async () => {
    const host = await w.device('HostA', DESKTOP, true), guest = await w.device('GuestA', PHONE, true); await host.go('lan'); await host.page.getByTestId('host').click(); const code = (await text(host, 'code'))!; await guest.go('lan'); await guest.page.getByTestId('lan-code').fill(code); await guest.page.getByTestId('lan-join').click(); await guest.page.getByTestId('waiting').waitFor();
    await host.page.getByTestId('fill').click(); await guest.page.getByTestId('ready').click(); await host.page.getByTestId('start').click(); await play([host, guest], { stop: (n) => n >= 3 });
    await guest.page.reload(); await guest.go('lan'); await guest.page.getByTestId('lan-code').fill(code); await guest.page.getByTestId('lan-join').click(); await guest.page.getByTestId('hand').waitFor({ timeout: 20_000 }); await guest.shot('returned');
    host.relayDies(); await guest.page.getByText('Connection lost. Reconnecting…').first().waitFor({ timeout: 30_000 }); await guest.shot('host-gone');
  });
  it('a host who closes the app can open it again and carry the match on', async () => {
    const host = await w.device('HostB', PHONE, true), guest = await w.device('GuestB', DESKTOP, true); await host.go('lan'); await host.page.getByTestId('host').click(); const code = (await text(host, 'code'))!; await guest.go('lan'); await guest.page.getByTestId('lan-code').fill(code); await guest.page.getByTestId('lan-join').click(); await guest.page.getByTestId('waiting').waitFor();
    await host.page.getByTestId('fill').click(); await guest.page.getByTestId('ready').click(); await host.page.getByTestId('start').click(); await play([host, guest], { stop: (n) => n >= 3 }); await host.page.waitForTimeout(1800);
    await host.page.reload(); await host.go('home'); await host.page.getByRole('button', { name: 'Resume hosting' }).click(); await host.page.getByTestId('hand').waitFor(); await guest.page.getByText('Connection lost. Reconnecting…').first().waitFor({ state: 'hidden', timeout: 40_000 }); await play([host, guest]);
  });
});
