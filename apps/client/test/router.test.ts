import { afterAll, expect, it, vi } from 'vitest';

afterAll(() => vi.unstubAllGlobals());
it('an answer that comes late does not pull the person back from where they went meanwhile', async () => {
  // As in a browser: the address changes at once, the event that tells about it comes later.
  const heard: (() => void)[] = [], place = { hash: '#/table' }; vi.stubGlobal('location', place); vi.stubGlobal('addEventListener', (_: string, fn: () => void) => heard.push(fn));
  const { go, goFrom, route } = await import('../src/lib/router.ts');
  go('ranks'); expect(route.get().path).toBe('table'); goFrom('table', 'online'); expect(place.hash).toBe('#/ranks'); heard.forEach((f) => f()); expect(route.get().path).toBe('ranks');
  go('table'); goFrom('table', 'online'); expect(place.hash).toBe('#/online');
});
