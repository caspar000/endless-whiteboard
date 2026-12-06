import { expect, it, vi } from 'vitest'

const probe = vi.hoisted(() => ({
	maxWidth: vi.fn(async () => ({ width: 16384, height: 1 })),
	maxHeight: vi.fn(async () => ({ width: 1, height: 16384 })),
	maxArea: vi.fn(async () => ({ width: 16384, height: 16384 })),
}))
vi.mock('canvas-size', () => ({ default: probe }))

import { getCanvasMaxSizeFor } from './getBrowserCanvasMaxSize'

// Finding the browser's own limits fills canvases of up to 16,384 px a side: half a second of a busy
// page, which the first preview drawn in a session (600 px wide) used to pay.

it('holds a canvas every browser makes to those limits, without asking the browser', async () => {
	const limits = await getCanvasMaxSizeFor(1200, 800)
	expect(limits.maxWidth).toBeGreaterThanOrEqual(1200)
	expect(limits.maxArea).toBeGreaterThanOrEqual(1200 * 800)
	expect(probe.maxWidth).not.toHaveBeenCalled()
	expect(probe.maxArea).not.toHaveBeenCalled()
})

it('asks the browser for a bigger one', async () => {
	const limits = await getCanvasMaxSizeFor(9000, 6000)
	expect(probe.maxArea).toHaveBeenCalledTimes(1)
	expect(limits.maxWidth).toBe(16384)
})
