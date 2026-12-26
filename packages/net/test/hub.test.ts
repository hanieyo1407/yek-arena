import { describe, expect, it } from 'vitest';
import { Hub, lanCode, Matchmaker, memoryDial, parseLanCode, parseLanTarget, parseRequest, QUEUES, type Push, type Socket } from '../src/index.ts';
import { hub, join, Player, until } from './util.ts';

const err = async (p: Promise<unknown>) => p.then(() => 'ok', (e: { code: string }) => e.code);

describe('a room from lobby to result', () => {
  it('four people play a complete match and nobody sees a hidden card', async () => {
    const h = hub(), ps = await join(h, 'ann', 'ben', 'cat', 'dan'), [ann] = ps as [Player];
    const { code } = (await ann.req('create', { config: { seats: 4, match: { target: { kind: 'rounds', n: 3 }, rules: { stacking: 'mixed', sevenZero: true, jumpIn: true } } } })) as { code: string };
    expect(await err(ann.req('start', {}))).toBe('TOO_FEW');
    for (const p of ps.slice(1)) await p.req('join', { code: code.toLowerCase() });
    expect(await err(ann.req('start', {}))).toBe('NOT_READY'); expect(await err(ps[1]!.req('start', {}))).toBe('NOT_HOST');
    for (const p of ps.slice(1)) await p.req('ready', { ready: true });
    expect(new Set(ps.map((p) => JSON.stringify(p.room!.config))).size).toBe(1);
    ps.forEach((p) => { p.auto = true; }); await ann.req('start', {});
    await until(() => ps.every((p) => p.result()), 20_000, 'results');
    expect(new Set(ps.map((p) => JSON.stringify(p.result()!.result))).size).toBe(1); expect(ps.flatMap((p) => p.leaks)).toEqual([]);
    expect(ann.result()!.result.rounds).toBeGreaterThanOrEqual(3); h.stop();
  });
  it('spectators see the table and no hands', async () => {
    const h = hub(), [a, s] = (await join(h, 'a', 's')) as [Player, Player]; const { code } = (await a.req('create', { config: { seats: 3 }, bots: 2 })) as { code: string };
    await s.req('join', { code, spectate: true }); a.auto = true; await a.req('start', {}); await until(() => a.result());
    expect(s.log.filter((m) => m.t === 'game').length).toBeGreaterThan(5); expect(s.leaks).toEqual([]); expect(await err(s.req('move', { v: 1, move: { t: 'draw' } }))).not.toBe('ok'); h.stop();
  });
  it('teams: uneven sides are refused, relay works, team chat stays in the team', async () => {
    const h = hub(), ps = await join(h, 'a', 'b', 'c', 'd'), [a, b, c, d] = ps as [Player, Player, Player, Player];
    const { code } = (await a.req('create', { config: { teams: true, sides: 2, teamSize: 2, match: { format: 'relay' } } })) as { code: string }; for (const p of [b, c, d]) await p.req('join', { code });
    expect(await err(b.req('seat', { side: 0 }))).toBe('FULL'); await b.req('ready', { ready: true }); await c.req('ready', { ready: true }); await d.req('ready', { ready: true });
    await a.req('chat', { text: 'only us', team: true }); const mates = ps.filter((p) => a.room!.seats.find((s) => s.pid === p.pid)!.side === a.room!.seats.find((s) => s.pid === 'a')!.side);
    await until(() => mates.every((p) => p.log.some((m) => m.t === 'chat'))); expect(ps.filter((p) => p.log.some((m) => m.t === 'chat'))).toHaveLength(2);
    ps.forEach((p) => { p.auto = true; }); await a.req('start', {}); await until(() => ps.every((p) => p.result())); expect(a.result()!.result.rounds).toBeGreaterThanOrEqual(2); expect(ps.flatMap((p) => p.leaks)).toEqual([]); h.stop();
  });
  it('changing the rules clears everybody else\'s ready mark', async () => {
    const h = hub(), [a, b] = (await join(h, 'a', 'b')) as [Player, Player]; const { code } = (await a.req('create', {})) as { code: string }; await b.req('join', { code }); await b.req('ready', { ready: true });
    await a.req('config', { config: { match: { rules: { handSize: 5 } } } }); await until(() => b.room!.config.match.rules.handSize === 5); expect(b.room!.seats[1]!.ready).toBe(false); expect(await err(b.req('config', { config: {} }))).toBe('NOT_HOST'); h.stop();
  });
  it('a kicked player cannot come back, and the host role moves on', async () => {
    const h = hub(), [a, b, c] = (await join(h, 'a', 'b', 'c')) as [Player, Player, Player]; const { code } = (await a.req('create', {})) as { code: string }; await b.req('join', { code }); await c.req('join', { code });
    await a.req('kick', { pid: 'b' }); await until(() => b.room === null); expect(await err(b.req('join', { code }))).toBe('KICKED'); await a.req('leave', {}); await until(() => c.room!.hostPid === 'c'); h.stop();
  });
});

describe('unreliable networks', () => {
  /** A dial whose link can be cut and which can swallow answers. */
  const flaky = (h: Hub) => { const st = { socket: null as Socket | null, down: false, eatAnswers: false }; const dial = async () => { if (st.down) throw new Error('no network'); const s = await memoryDial(h)(); st.socket = s; const w: Socket = { send: (t) => s.send(t), close: () => s.close(), onmessage: null, onclose: null }; s.onmessage = (t) => { if (!(st.eatAnswers && t.startsWith('{"t":"ok"'))) w.onmessage?.(t); }; s.onclose = () => w.onclose?.(); return w; }; return { st, dial, cut: () => { const s = st.socket!; s.close(); } }; };

  it('reconnects into the same seat mid-game with the same hand', async () => {
    const h = hub({ pace: { grace: 5000 } }), f = flaky(h), a = new Player('a', f.dial), [b] = (await join(h, 'b')) as [Player]; await a.connect();
    const { code } = (await a.req('create', {})) as { code: string }; await b.req('join', { code }); await b.req('ready', { ready: true }); await a.req('start', {}); await until(() => a.view?.hand.length);
    const hand = JSON.stringify(a.view!.hand), v = a.view!.v; f.cut(); await until(() => b.room!.seats.find((s) => s.pid === 'a')!.connected === false); a.view = null;
    await until(() => a.client.state === 'online' && a.view); expect(JSON.stringify(a.view!.hand)).toBe(hand); expect(a.view!.v).toBe(v); await until(() => b.room!.seats[0]!.connected); h.stop();
  });
  it('repeats a request whose answer was lost without playing twice', async () => {
    const h = hub({ pace: { grace: 5000 } }), f = flaky(h), a = new Player('a', f.dial), [b] = (await join(h, 'b')) as [Player]; await a.connect();
    const { code } = (await a.req('create', { config: { match: { rules: { playDrawn: false, turnSeconds: 0 } } } })) as { code: string }; await b.req('join', { code }); await b.req('ready', { ready: true }); await a.req('start', {}); await until(() => a.view && b.view);
    if (a.view!.turn !== 'a') { await b.req('move', { v: b.view!.v, move: { t: b.view!.phase === 'challenge' ? 'accept' : 'draw' } }); await until(() => a.view!.turn === 'a'); }
    const drawn = () => h.rooms.get(code)!.match!.round!.seats.find((s) => s.pid === 'a')!.stats.drawn, before = drawn(), n = a.view!.players.find((p) => p.pid === 'a')!.count; f.st.eatAnswers = true; const p = a.req('move', { v: a.view!.v, move: { t: 'draw' } }); await until(() => b.view!.players.find((x) => x.pid === 'a')!.count > n);
    f.st.eatAnswers = false; f.cut(); await p; expect(drawn()).toBe(before + 1); h.stop();
  });
  it('a computer covers for a lost player and hands the seat back', async () => {
    const h = hub({ pace: { grace: 20, botMin: 8, botMax: 12 } }), f = flaky(h), a = new Player('a', f.dial), [b] = (await join(h, 'b')) as [Player]; b.auto = true; await a.connect();
    const { code } = (await a.req('create', { config: { match: { target: { kind: 'rounds', n: 9 }, rules: { turnSeconds: 0 } } } })) as { code: string }; await b.req('join', { code }); await b.req('ready', { ready: true }); await a.req('start', {}); await until(() => a.view);
    f.st.down = true; f.cut(); await until(() => b.room!.seats[0]!.autopilot, 5000, 'autopilot'); const v = b.view!.v, r = b.view!.roundNo; await until(() => b.view!.v > v + 3 || b.view!.roundNo > r, 5000, 'progress');
    f.st.down = false; a.client.kickstart(); await until(() => a.client.state === 'online' && !b.room!.seats[0]!.autopilot, 9000, 'return'); h.stop();
  });
  it('gives up after the limit, and silence counts as a lost connection', async () => {
    const h = hub(), f = flaky(h), a = new Player('a', f.dial, { giveUpMs: 300 }); await a.connect(); f.st.down = true; f.cut(); await until(() => a.client.state === 'lost', 8000); expect(a.client.lastError).toMatch(/stopped responding/);
    const mute = new Player('m', async () => { const s = await memoryDial(h)(); let on = true; setTimeout(() => { on = false; }, 50); const w: Socket = { send: (t) => { if (on) s.send(t); }, close: () => { s.close(); }, onmessage: null, onclose: null }; s.onmessage = (t) => { if (on) w.onmessage?.(t); }; s.onclose = () => w.onclose?.(); return w; }, { heartbeatMs: 40 });
    await mute.connect(); let dropped = false; mute.client.onState((s) => { if (s === 'reconnecting') dropped = true; }); await until(() => dropped, 5000); h.stop();
  });
  it('a restarted host carries on with the same match', async () => {
    const h1 = hub({ pace: { grace: 5000, empty: 5000 } }); let current = h1; const dial = () => memoryDial(current)(); const a = new Player('a', dial), b = new Player('b', dial); await a.connect(); await b.connect();
    const { code } = (await a.req('create', { config: { match: { target: { kind: 'rounds', n: 2 } } } })) as { code: string }; await b.req('join', { code }); await b.req('ready', { ready: true }); await a.req('start', {}); await until(() => a.view?.hand.length);
    const saved = JSON.parse(JSON.stringify(h1.snapshot())), hand = JSON.stringify(a.view!.hand); const h2 = hub({ pace: { grace: 5000, empty: 5000 } }); h2.restore(saved); current = h2; a.view = null;
    for (const s of h1.sessions.values()) s.wire?.close(); await until(() => a.client.state === 'online' && a.view && b.client.state === 'online'); expect(JSON.stringify(a.view!.hand)).toBe(hand);
    a.auto = b.auto = true; void a.act(); void b.act(); await until(() => a.result() && b.result(), 15_000, 'result after restart'); h2.stop(); h1.stop();
  });
  it('computers finish a match everybody has left, quickly', async () => {
    const h = hub({ pace: { empty: 60_000, botMin: 40, botMax: 41 } }), [a] = (await join(h, 'a')) as [Player]; await a.req('create', { bots: 1, config: { match: { rules: { handSize: 3 } } } }); await a.req('start', {}); await until(() => a.view); const t = Date.now(); await a.req('leave', {});
    await until(() => a.result(), 20_000, 'result'); expect(a.result()!.forfeited).toBe(true); expect(Date.now() - t).toBeLessThan(a.result()!.result.players.reduce((n, p) => n + p.stats.cardsPlayed + p.stats.drawn, 0) * 40); h.stop();
  });
  it('leaving counts as a loss and the others finish', async () => {
    const h = hub(), [a, b, c] = (await join(h, 'a', 'b', 'c')) as [Player, Player, Player]; const { code } = (await a.req('create', {})) as { code: string }; for (const p of [b, c]) { await p.req('join', { code }); await p.req('ready', { ready: true }); }
    a.auto = b.auto = true; await a.req('start', {}); await c.req('leave', {}); expect(c.room).toBeNull(); await until(() => a.result() && b.result()); expect(h.rooms.get(code)!.snapshot().seats.find((s) => s.pid === 'c')!.left).toBe(true); h.stop();
  });
});

describe('hostile clients', () => {
  it('rejects malformed, oversized and unknown messages without falling over', async () => {
    const h = hub(), out: Push[] = [], side = h.attach({ send: (t) => out.push(JSON.parse(t) as Push), close: () => {} });
    for (const t of ['', 'null', '[]', '{', '{"i":"1","t":"move"}', '{"i":"1","t":"__proto__"}', '{"i":"1","t":"constructor"}', 'x'.repeat(20_000), '{"i":"1","t":"create"}']) await side.receive(t);
    expect(out.every((m) => m.t === 'err')).toBe(true); expect(h.sessions.size).toBe(0); expect(() => parseRequest('{"i":"1","t":"move","v":1,"move":{"t":"play","card":"1"}}')).toThrow(); h.stop();
  });
  it('cannot take another device\'s seat, act for others, or play from an old view', async () => {
    const h = hub(), [a, b] = (await join(h, 'a', 'b')) as [Player, Player]; const thief = new Player('a', memoryDial(h), { secret: 'wrong-secret-0123456789' }); expect(await err(thief.connect())).toBe('ID_TAKEN'); expect(a.client.state).toBe('online');
    const { code } = (await a.req('create', {})) as { code: string }; await b.req('join', { code }); await b.req('ready', { ready: true }); await a.req('start', {}); await until(() => a.view && b.view);
    const off = a.view!.turn === 'a' ? b : a; expect(await err(off.req('move', { v: off.view!.v, move: { t: 'draw' } }))).toBe('NOT_YOUR_TURN'); expect(await err(off.req('move', { v: off.view!.v - 1, move: { t: 'draw' } }))).toBe('STALE');
    const on = off === a ? b : a; expect(await err(on.req('move', { v: on.view!.v, move: { t: 'play', card: 99999 } }))).toBe('NO_SUCH_CARD'); h.stop();
  });
  it('limits floods and masks abuse in chat', async () => {
    const h = hub({ rate: 10 }), [a, b] = (await join(h, 'a', 'b')) as [Player, Player]; const { code } = (await a.req('create', {})) as { code: string }; await b.req('join', { code });
    const r = await Promise.all(Array.from({ length: 60 }, () => err(a.req('sync', {})))); expect(r.filter((x) => x === 'SLOW_DOWN').length).toBeGreaterThan(20); await new Promise((x) => setTimeout(x, 600));
    await b.req('chat', { text: 'well \u202e shit   happens' }); await until(() => b.log.some((m) => m.t === 'chat')); expect((b.log.find((m) => m.t === 'chat') as { text: string }).text).toBe('well **** happens'); h.stop();
  });
  it('survives 5,000 random messages in the middle of a game', async () => {
    const h = hub(), [a, b] = (await join(h, 'a', 'b')) as [Player, Player]; const { code } = (await a.req('create', { config: { seats: 3 }, bots: 1 })) as { code: string }; await b.req('join', { code }); await b.req('ready', { ready: true }); await a.req('start', {});
    const side = h.attach({ send: () => {}, close: () => {} }); await side.receive(JSON.stringify({ i: '0', t: 'hello', proto: 1, pid: 'evil', secret: 'evil-secret-0123456789' })); const s = h.sessions.get('evil')!, bits = ['move', 'join', 'start', 'kick', 'config', 'tCreate', 'tJoin', 'seat', 'leave', 'create', 'again', 'chat'];
    for (let i = 0; i < 5000; i++) { s.tokens = 30; await side.receive(JSON.stringify({ i: `${i}`, t: bits[i % bits.length], code, pid: 'a', v: i % 50, move: { t: ['draw', 'uno', 'play', 'accept'][i % 4], card: i % 200 }, side: i % 5, config: { seats: i % 12 }, id: 'x', text: 'hi', name: 'n', format: 'single', visibility: 'public', teamSize: 1, max: 4 })); }
    expect(h.rooms.get(code)!.snapshot().seats.map((x) => x.pid)).not.toContain('evil'); expect(a.leaks).toEqual([]); h.stop();
  });
});

describe('tournaments', () => {
  for (const format of ['single', 'double', 'robin'] as const) it(`${format}: people and computers play it through to a champion`, async () => {
    const h = hub(), ps = await join(h, 'a', 'b', 'c'), [a] = ps as [Player]; ps.forEach((p) => { p.auto = true; });
    const { id } = (await a.req('tCreate', { name: 'Cup', format, visibility: 'public', teamSize: 1, max: 8 })) as { id: string }; for (const p of ps) await p.req('tJoin', { id }); expect(await err(ps[1]!.req('tStart', { id }))).toBe('NOT_HOST'); for (let i = 0; i < 2; i++) await a.req('tBot', { id, level: 'easy' });
    await a.req('tStart', { id }); await until(() => { for (const p of ps) if (p.room?.phase === 'ended') void p.req('leave', {}).then(() => p.req('tEnter', { id })).catch(() => {}); else if (!p.room && p.tourneys.get(id)?.status === 'running') void p.req('tEnter', { id }).catch(() => {}); return a.tourneys.get(id)?.status === 'done'; }, 40_000, `${format} champion`);
    const t = a.tourneys.get(id)!; expect(t.bracket!.ranking).toHaveLength(5); expect(ps.flatMap((p) => p.leaks)).toEqual([]); h.stop();
  }, 60_000);
  it('teams sign up by name and a no-show loses by walkover', async () => {
    const h = hub(), ps = await join(h, 'a', 'b', 'c', 'd'), [a] = ps as [Player]; const { id } = (await a.req('tCreate', { name: 'Pairs', format: 'single', visibility: 'private', teamSize: 2, max: 4 })) as { id: string };
    for (const [i, p] of ps.entries()) await p.req('tJoin', { id, team: i < 2 ? 'Reds' : 'blues' }); const e = a.tourneys.get(id)!.entrants; expect(e.map((x) => x.members.length)).toEqual([2, 2]); ps[2]!.client.close(); ps[3]!.client.close();
    await a.req('tStart', { id }); await until(() => a.tourneys.get(id)!.status === 'done'); const t = a.tourneys.get(id)!; expect(t.entrants.find((x) => x.id === t.bracket!.ranking[0])!.name).toBe('Reds'); expect(t.bracket!.matches[0]!.walkover).toBe(true); h.stop();
  });
  it('goes on when a player leaves the table before the match starts, and lets them come back', async () => {
    const h = hub({ pace: { autoStart: 60, checkIn: 5000, empty: 30, botMin: 2, botMax: 4 } }), [a] = (await join(h, 'a')) as [Player]; const { id } = (await a.req('tCreate', { name: 'Cup', format: 'single', visibility: 'public', teamSize: 1, max: 4 })) as { id: string };
    await a.req('tJoin', { id }); for (let i = 0; i < 3; i++) await a.req('tBot', { id, level: 'easy' }); await a.req('tStart', { id }); await a.req('tEnter', { id }); await until(() => a.room?.startsAt); await a.req('leave', {}); expect(a.room).toBeNull();
    await a.req('tEnter', { id }); expect(a.room!.seats.find((s) => s.pid === 'a')).toMatchObject({ connected: true, autopilot: false }); await a.req('leave', {});
    // If the computer wins this match for them, the player is called to the final and plays it.
    a.auto = true; await until(() => a.tourneys.get(id)!.status === 'done', 20_000, 'champion'); expect(a.tourneys.get(id)!.bracket!.matches.every((m) => m.winner && !m.walkover)).toBe(true); h.stop();
  }, 30_000);
  it('computers hurry only while nobody plays or watches', async () => {
    const h = hub({ pace: { autoStart: 2, botMin: 200, botMax: 201 } }), inside = h as unknown as { env: { quiet(r: unknown): boolean } }, [a, b] = (await join(h, 'a', 'b')) as [Player, Player]; const { id } = (await a.req('tCreate', { name: 'Cup', format: 'single', visibility: 'public', teamSize: 1, max: 4 })) as { id: string };
    await a.req('tJoin', { id }); for (let i = 0; i < 3; i++) await a.req('tBot', { id, level: 'easy' }); const quiet = () => { const t = h.tourneys.all.get(id)!; return Object.values(t.live).map((c) => inside.env.quiet(h.rooms.get(c)!)); };
    await a.req('tStart', { id }); await a.req('tEnter', { id }); await until(() => a.view); expect(quiet()).toEqual([false, false]);
    await a.req('leave', {}); expect(quiet()).toEqual([true, true]); await b.req('join', { code: Object.values(h.tourneys.all.get(id)!.live)[0], spectate: true }); expect(quiet()).toEqual([false, false]); h.stop();
  });
  it('starts on schedule', async () => {
    const h = hub(), [a, b] = (await join(h, 'a', 'b')) as [Player, Player]; const { id } = (await a.req('tCreate', { name: 'Later', format: 'single', visibility: 'public', teamSize: 1, max: 4, startsAt: Date.now() + 300 })) as { id: string }; await a.req('tJoin', { id }); await b.req('tJoin', { id }); expect(a.tourneys.get(id)!.status).toBe('open'); await until(() => a.tourneys.get(id)!.status === 'running', 3000); h.stop();
  });
});

describe('matchmaking', () => {
  const who = (pid: string) => ({ pid, name: pid, avatar: 'fox', frame: 'plain' });
  it('pairs similar ratings first and widens with time', () => {
    let now = 0; const got: string[][] = [], q = new Matchmaker(() => now, (_, g) => got.push(g.map((x) => x.ticket.person.pid).sort())); q.add('duel', { person: who('low'), rating: 900, since: 0 }); q.add('duel', { person: who('high'), rating: 1700, since: 0 }); q.tick(); expect(got).toEqual([]);
    q.add('duel', { person: who('low2'), rating: 950, since: 0 }); q.tick(); expect(got).toEqual([['low', 'low2']]); q.add('duel', { person: who('mid'), rating: 1200, since: 0 }); now = 46_000; q.tick(); expect(got[1]).toEqual(['high', 'mid']); expect(q.waiting('duel')).toBe(0);
  });
  it('balances teams', () => { const t = [1800, 1500, 1400, 1100].map((rating, i) => ({ person: who(`p${i}`), rating, since: 0 })), s = Matchmaker.sides(t, QUEUES.find((q) => q.id === 'team2')!); const sum = (k: number) => s.filter((x) => x.side === k).reduce((a, x) => a + x.ticket.rating, 0); expect(Math.abs(sum(0) - sum(1))).toBeLessThanOrEqual(200); });
  it('is refused away from the online server', async () => { const h = hub(), [a] = (await join(h, 'a')) as [Player]; expect(await err(a.req('queue', { mode: 'duel' }))).toBe('NOT_ONLINE'); h.stop(); });
  it('leaving a found match before it starts is a loss, and the others still get their match', async () => {
    const h = hub({ mode: 'online', pace: { autoStart: 60 } }), ps = await join(h, 'a', 'b'), [a, b] = ps as [Player, Player]; b.auto = true; await Promise.all(ps.map((p) => p.req('queue', { mode: 'duel' }))); await until(() => a.room && b.room); await a.req('leave', {});
    await until(() => b.result(), 15_000, 'result'); expect(b.result()!.result.players).toHaveLength(2); expect(b.result()!.forfeited).toBe(false); expect(a.result()!.forfeited).toBe(true); h.stop();
  });
  it('seats a found match and starts it', async () => { const h = hub({ mode: 'online' }), ps = await join(h, 'a', 'b'); ps.forEach((p) => { p.auto = true; }); await Promise.all(ps.map((p) => p.req('queue', { mode: 'duel' }))); await until(() => ps.every((p) => p.result()), 15_000); expect(ps[0]!.room!.ranked).toBe(true); h.stop(); });
});

describe('LAN codes', () => {
  it('round-trips every private range', () => {
    for (const ip of ['192.168.0.1', '192.168.43.255', '192.168.255.254', '10.0.0.1', '10.255.255.254', '172.16.0.9', '172.31.255.1', '169.254.0.21', '100.64.3.9', '255.255.255.254']) for (const port of [7777, 7780, 7792]) { const c = lanCode(ip, port)!; expect(c).toMatch(/^[A-Z2-9]{6,9}$/); expect(parseLanCode(c)).toEqual({ host: ip, port }); }
    expect(lanCode('192.168.1.1', 9000)).toBeNull();
  });
  it('spots most typing mistakes', () => { const c = lanCode('192.168.1.23', 7777)!; let caught = 0, n = 0; for (let i = 0; i < c.length; i++) for (const ch of 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') if (ch !== c[i]) { n++; if (!parseLanCode(c.slice(0, i) + ch + c.slice(i + 1))) caught++; } expect(caught / n).toBeGreaterThan(0.9); });
  it('reads addresses in every form', () => { expect(parseLanTarget('192.168.1.5')).toEqual({ host: '192.168.1.5', port: 7777 }); expect(parseLanTarget('ws://10.0.0.2:7781/')).toEqual({ host: '10.0.0.2', port: 7781 }); expect(parseLanTarget('300.1.1.1')).toBeNull(); expect(parseLanTarget('hello')).toBeNull(); });
});
