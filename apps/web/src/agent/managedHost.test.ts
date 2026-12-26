import { afterEach, describe, expect, it, vi } from 'vitest'
import { discoverDevHost } from './managedHost'

const answer = (status: number, body: unknown) => ({ status, json: async () => body }) as Response
const starting = answer(503, { status: 'starting' })
const ready = { state: 'ready', port: 51234, token: 'secret' }

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('finding the dev server’s host', () => {
	it('returns the details the dev server reports', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(200, { port: 51234, token: 'secret' })))
		await expect(discoverDevHost()).resolves.toEqual(ready)
	})

	it('stops asking when there won’t be one, and passes on why', async () => {
		const fetch = vi.fn().mockResolvedValue(answer(410, { status: 'failed', reason: 'Not built.' }))
		vi.stubGlobal('fetch', fetch)
		await expect(discoverDevHost()).resolves.toEqual({ state: 'failed', reason: 'Not built.' })
		expect(fetch).toHaveBeenCalledTimes(1)
	})

	it('keeps asking while it is still starting', async () => {
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(starting)
			.mockResolvedValueOnce(starting)
			.mockResolvedValue(answer(200, { port: 51234, token: 'secret' }))
		vi.stubGlobal('fetch', fetch)
		await expect(discoverDevHost()).resolves.toEqual(ready)
		expect(fetch).toHaveBeenCalledTimes(3)
	})

	it('gives up rather than trusting a malformed reply', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(200, { port: 'nope' })))
		await expect(discoverDevHost()).resolves.toBeNull()
	})

	it('stops when the caller aborts, so a reload does not leave a poll running', async () => {
		const controller = new AbortController()
		controller.abort()
		const fetch = vi.fn()
		vi.stubGlobal('fetch', fetch)
		await expect(discoverDevHost(controller.signal)).resolves.toBeNull()
		expect(fetch).not.toHaveBeenCalled()
	})
})
