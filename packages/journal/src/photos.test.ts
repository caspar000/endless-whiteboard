import { setAssetBridge } from '@lifeboard/node-kit'
import { describe, expect, it } from 'vitest'
import { isPhotoType, storePhoto } from './photos'

const stored: Blob[] = []
setAssetBridge({
	store: async () => '',
	storePhoto: async (blob) => {
		stored.push(blob)
		return `asset:${'a'.repeat(64)}`
	},
	resolveUrl: async () => null,
	getBlob: async () => null,
})

describe('what the journal keeps', () => {
	it('takes photos and refuses an SVG, which can run script', async () => {
		expect(isPhotoType('image/jpeg')).toBe(true)
		expect(isPhotoType('image/HEIC')).toBe(true)
		expect(isPhotoType('image/svg+xml')).toBe(false)
		expect(isPhotoType('text/html')).toBe(false)
		expect(isPhotoType('')).toBe(false)
		const hostile = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(document.cookie)"><script>fetch("/api/me")</script></svg>'], { type: 'image/svg+xml' })
		expect(await storePhoto(hostile)).toBeNull()
		expect(stored).toHaveLength(0)
		expect(await storePhoto(new Blob(['jpeg'], { type: 'image/jpeg' }))).toBe('a'.repeat(64))
	})
})
