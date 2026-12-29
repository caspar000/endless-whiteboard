import { expect, it } from 'vitest'
import { HostBridge } from './hostBridge.js'

it('answers its own tools itself and leaves the rest to the page', async () => {
	const entry = { id: 'video.read', title: 'Read', description: '', readOnly: true, inputSchema: { type: 'object' as const, properties: {}, required: [], additionalProperties: false as const } }
	const bridge = new HostBridge((page) => [{ entry, run: async (args) => (args.bad ? Promise.reject(new Error('No')) : page('board.list', {})) }], { port: 0, token: 't' })
	await bridge.ready()
	try {
		// Without a page there is nothing to offer, as before.
		expect(bridge.getManifest()).toBeNull()
		expect(await bridge.invoke('video.read', { bad: true })).toEqual({ ok: false, error: 'No' })
		const direct = await bridge.invoke('board.list', {})
		expect(direct.ok).toBe(false)
		expect(await bridge.invoke('video.read', {})).toEqual(direct)
	} finally {
		await bridge.close()
	}
})
