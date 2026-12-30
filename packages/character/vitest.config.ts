import { defineConfig } from 'vitest/config'

// jsdom for the rendered page tests.
export default defineConfig({ test: { environment: 'jsdom' } })
