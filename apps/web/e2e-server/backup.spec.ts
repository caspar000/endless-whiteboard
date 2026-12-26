import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { unzipSync, zipSync } from 'fflate'

/** Settings → Storage → Download server backup is the browser's own download, and a whole backup. */
test('the server backup downloads as a file the browser saves', async ({ page }) => {
	await page.goto('/login')
	await page.locator('input[name="username"]').fill('owner')
	await page.locator('input[name="password"]').fill('lifeboard-e2e-password')
	await page.locator('input[name="password"]').press('Enter')
	await page.waitForURL((url) => !url.pathname.startsWith('/login'))
	// A first visit opens the demo board, which is on the server: something to back up.
	await expect(page.locator('.tl-canvas:visible')).toBeVisible()

	await page.goto('/#/settings/storage')
	const download = page.waitForEvent('download')
	await page.getByRole('button', { name: 'Download server backup (.zip)' }).click()
	const file = await download
	expect(file.suggestedFilename()).toMatch(/^lifeboard-server-\d{4}-\d{2}-\d{2}\.zip$/)
	await expect(page.getByText('The backup is downloading')).toBeVisible()
	// The button is free again at once: the browser has the download, not the page.
	await expect(page.getByRole('button', { name: 'Download server backup (.zip)' })).toBeEnabled()

	const zip = unzipSync(new Uint8Array(readFileSync((await file.path())!)))
	const manifest = JSON.parse(new TextDecoder().decode(zip['manifest.json'])) as { boards: Array<{ id: string; name: string }> }
	expect(manifest.boards.map((board) => board.name)).toContain('Home office shopping')
	expect(Object.keys(zip).some((name) => name.startsWith('boards/'))).toBe(true)

	// It holds what lives outside boards too, and Restore puts back what has gone missing.
	const settings = JSON.parse(new TextDecoder().decode(zip['settings.json'])) as Record<string, unknown>
	settings.skillTrees = { ...(settings.skillTrees as object | undefined), 'e2e-tree': { treeId: 'e2e-tree', name: 'Restored Tree', goal: '', sectors: '', rings: '', mounts: [], nodes: [], removed: [], draft: '', ticked: {}, madeFrom: [], deleted: false } }
	const older = Buffer.from(zipSync({ ...zip, 'settings.json': new TextEncoder().encode(JSON.stringify(settings)) }))
	for (const answer of ['Put back 1 missing record.', 'Nothing was missing']) {
		const chooser = page.waitForEvent('filechooser')
		await page.getByRole('button', { name: 'Restore trees, lists and practice' }).click()
		await (await chooser).setFiles({ name: 'older.zip', mimeType: 'application/zip', buffer: older })
		await expect(page.getByText(answer)).toBeVisible()
	}
})
