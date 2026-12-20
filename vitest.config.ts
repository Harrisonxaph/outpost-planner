import { defineConfig } from 'vitest/config';
// Solving takes seconds, so tests get a generous time limit.
export default defineConfig({ test: { testTimeout: 120_000, hookTimeout: 120_000, include: ['test/**/*.test.ts'] } });
