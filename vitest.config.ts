import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    // Only this app's tests; .claude/skills holds node:test suites that vitest cannot run.
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
