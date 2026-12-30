import type { Socket } from '@yek/net';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Session } from '../src/game/session.ts';
import { toast } from '../src/lib/toast.ts';

vi.mock('../src/game/profile.ts', () => ({}));
vi.mock('../src/lib/toast.ts', () => ({ toast: vi.fn() }));

// Keep the real GameClient request IDs, timeout and disconnect handling.
const session = new Session('online');
const sent: { t: string; i: string; move?: { t: string } }[] = [];
const push = (message: object) => socket.onmessage?.(JSON.stringify(message));
const snapshot = (v: number) => push({ t: 'game', ev: [], view: { matchId: 'm', roundNo: 1, v, hand: [{ id: 8 }] } });
const socket: Socket = {
  onclose: null, onmessage: null, close() {},
  send(text) {
    const msg = JSON.parse(text);
    if (msg.t === 'hello') push({ t: 'ok', i: msg.i });
    else sent.push(msg);
  },
};

beforeEach(async () => {
  vi.useFakeTimers();
  await session.connect({ dial: async () => socket, hello: () => ({ token: 'test' }), heartbeatMs: 60_000 });
  snapshot(3);
});
afterEach(() => {
  session.close();
  sent.length = 0;
  vi.clearAllMocks();
  vi.useRealTimers();
});

it('guards confirmed plays synchronously but lets YEK! and catch race independently', async () => {
  const view = session.store.get().game!;
  const play = { t: 'play', card: 8, color: 'red' } as const;
  const first = session.move(play, view);
  expect(session.store.get().pendingMove).toEqual(play);
  expect(session.store.get().game).toBe(view);
  expect(await session.move({ ...play }, view)).toBe(false);
  const uno = session.move({ t: 'uno' }, view), caught = session.move({ t: 'catch', target: 'other' }, view);
  expect(sent.map((m) => m.move?.t)).toEqual(['play', 'uno', 'catch']);
  push({ t: 'ok', i: sent[1]!.i });
  push({ t: 'err', i: sent[2]!.i, code: 'TOO_LATE', msg: 'Too late' });
  expect(await Promise.all([uno, caught])).toEqual([true, false]);
  snapshot(3);
  expect(session.store.get().pendingMove).toEqual(play);
  snapshot(4);
  expect(session.store.get().pendingMove).toBeNull();
  const next = session.move({ t: 'pass' }, session.store.get().game!);
  push({ t: 'ok', i: sent[0]!.i });
  await first;
  expect(session.store.get().pendingMove?.t).toBe('pass');
  push({ t: 'err', i: sent[3]!.i, code: 'NOT_YOUR_TURN', msg: 'Wait your turn' });
  expect(await next).toBe(false);
  expect(session.store.get().pendingMove).toBeNull();
  expect(session.store.get().game?.v).toBe(4);
  expect(toast).toHaveBeenCalledWith('Wait your turn', 'bad');
});

it.each(['timeout', 'disconnect'])('rolls back on %s without replaying the move', async (failure) => {
  const view = session.store.get().game!;
  const result = session.move({ t: 'draw' }, view);
  if (failure === 'timeout') await vi.advanceTimersByTimeAsync(15_000);
  else socket.onclose?.();
  expect(await result).toBe(false);
  expect(session.store.get().pendingMove).toBeNull();
  expect(session.store.get().game).toBe(view);
  expect(toast).toHaveBeenCalledWith(expect.any(String), 'bad');
  await vi.advanceTimersByTimeAsync(1000);
  expect(session.client?.state).toBe('online');
  expect(sent.filter((m) => m.t === 'move')).toHaveLength(1);
});
