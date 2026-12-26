import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		globals: true,
		include: ['src/**/*.test.ts'],
		environment: 'node',
		// Not the user's own conversations.
		env: { LIFEBOARD_AGENT_DIR: mkdtempSync(join(tmpdir(), 'lifeboard-agent-')) },
	},
})
