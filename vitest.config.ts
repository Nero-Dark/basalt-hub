import { defineConfig } from 'vitest/config';

// Unit tests for the pure logic in electron/lib. Node environment only —
// no DOM, no real network/fs/engine (everything is mocked per test file).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
  },
});
