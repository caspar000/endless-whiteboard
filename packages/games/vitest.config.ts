import { defineConfig } from 'vitest/config'

// jsdom for the filter panel's tests.
export default defineConfig({ test: { environment: 'jsdom' } })
