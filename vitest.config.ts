import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
// `@yek/release-targets` is a folder of the release tools, not a package: TypeScript and esbuild find it through the
// `paths` of tsconfig.json, and it is named here for the tests as well.
export default defineConfig({
  resolve: { alias: { '@yek/release-targets': resolve(import.meta.dirname, 'scripts/release/targets.ts') } },
  test: { include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts', 'scripts/test/*.test.ts'], testTimeout: 60_000, hookTimeout: 90_000, pool: 'forks', maxWorkers: 1, fileParallelism: false },
});
