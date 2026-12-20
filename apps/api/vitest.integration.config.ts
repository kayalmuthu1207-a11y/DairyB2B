import { defineConfig } from 'vitest/config';

export default defineConfig({
  envDir: './test-env-isolated',
  test: {
    environment: 'node',
    include: ['src/**/*.integration.spec.ts'],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
    clearMocks: true,
    restoreMocks: true,
  },
});
