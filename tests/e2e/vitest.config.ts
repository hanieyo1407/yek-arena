import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { root: import.meta.dirname, include: ['*.test.ts'], testTimeout: 180_000, hookTimeout: 180_000, pool: 'forks', maxWorkers: 1, fileParallelism: false, sequence: { concurrent: false } } });
