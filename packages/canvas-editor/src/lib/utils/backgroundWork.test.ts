import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backgroundPace, msSinceInput, whenQuiet } from './backgroundWork'

// Work behind the user (docs/performance-plan.md, phase 7): it waits while they are doing something.

const input = () => window.dispatchEvent(new Event('pointermove'))
const settled = async (promise: Promise<unknown>) => {
	let done = false
	void promise.then(
		() => (done = true),
		() => (done = true)
	)
	await vi.advanceTimersByTimeAsync(0)
	return done
}

beforeEach(() => {
	vi.useFakeTimers()
	// Listening from here on.
	msSinceInput()
})
afterEach(() => vi.useRealTimers())

describe('whenQuiet', () => {
	it('waits for that long with no input, starting again at each one', async () => {
		input()
		const quiet = whenQuiet(1000)
		expect(await settled(quiet)).toBe(false)
		await vi.advanceTimersByTimeAsync(900)
		input()
		await vi.advanceTimersByTimeAsync(900)
		expect(await settled(quiet)).toBe(false)
		await vi.advanceTimersByTimeAsync(200)
		expect(await settled(quiet)).toBe(true)
	})

	it('resolves at once when the user has been still that long already', async () => {
		input()
		await vi.advanceTimersByTimeAsync(1500)
		expect(await settled(whenQuiet(1000))).toBe(true)
	})

	it('rejects when given up', async () => {
		input()
		const giveUp = new AbortController()
		const quiet = whenQuiet(1000, giveUp.signal)
		const failed = vi.fn()
		quiet.catch(failed)
		giveUp.abort()
		await vi.advanceTimersByTimeAsync(0)
		expect(failed).toHaveBeenCalled()
	})
})

describe('backgroundPace', () => {
	it('returns at once within a slice, and waits for quiet after input', async () => {
		input()
		await vi.advanceTimersByTimeAsync(5000)
		const pace = backgroundPace()
		// A fresh slice, the user still: nothing to wait for.
		expect(await settled(pace())).toBe(true)
		input()
		const waiting = pace()
		expect(await settled(waiting)).toBe(false)
		await vi.advanceTimersByTimeAsync(700)
		expect(await settled(waiting)).toBe(true)
	})

	it('rejects once given up', async () => {
		const giveUp = new AbortController()
		const pace = backgroundPace(giveUp.signal)
		giveUp.abort()
		await expect(pace()).rejects.toBeDefined()
	})
})
