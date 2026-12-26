import { defineConfig } from '@playwright/test'

/**
 * The desktop app against a real server (apps/web/e2e-server/start-server.sh). Only on a Mac, with the
 * Electron binary there (`pnpm --filter @lifeboard/desktop electron:download`), so CI leaves it out.
 */
const PORT = Number(process.env.LB_E2E_SERVER_PORT ?? 4394)

export default defineConfig({
	testDir: './e2e',
	workers: 1,
	reporter: 'list',
	timeout: 90_000,
	expect: { timeout: 20_000 },
	webServer: {
		command: 'bash ../web/e2e-server/start-server.sh',
		env: { LB_E2E_SERVER_PORT: String(PORT) },
		url: `http://127.0.0.1:${PORT}/api/status`,
		// A server started by hand saves its two builds on every run.
		reuseExistingServer: true,
		timeout: 240_000,
	},
})
