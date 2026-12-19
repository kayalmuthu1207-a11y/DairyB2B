import { defineConfig } from 'vitest/config';

export default defineConfig({
  envDir: './test-env-isolated',
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    exclude: ['src/**/*.integration.spec.ts'],
    clearMocks: true,
    restoreMocks: true,
  },
});
