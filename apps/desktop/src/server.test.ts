import { describe, expect, it } from 'vitest'
import { isExternalLink, isFrom, parseServer } from './server.ts'

describe('parseServer', () => {
	it('takes an address with or without https, and keeps only its origin', () => {
		expect(parseServer(' lifeboard.example.net ')).toBe('https://lifeboard.example.net')
		expect(parseServer('https://lifeboard.example.net/#/board/1')).toBe('https://lifeboard.example.net')
	})
	it('takes plain http only for this machine', () => {
		expect(parseServer('http://127.0.0.1:8790')).toBe('http://127.0.0.1:8790')
		expect(parseServer('http://lifeboard.example.net')).toBeNull()
		expect(parseServer('http://localhost.example.net')).toBeNull()
	})
	it('refuses what isn’t a server', () => {
		for (const bad of ['', 'file:///etc/passwd', 'javascript://x', 'https://']) expect(parseServer(bad)).toBeNull()
	})
})

describe('links', () => {
	it('compares whole origins, not beginnings', () => {
		expect(isFrom('https://a.net', 'https://a.net/x')).toBe(true)
		expect(isFrom('https://a.net', 'https://a.net.evil.com/')).toBe(false)
		expect(isFrom('https://a.net', 'https://a.net@evil.com/')).toBe(false)
		expect(isFrom('https://a.net', 'nonsense')).toBe(false)
	})
	it('opens web and mail links only', () => {
		expect(isExternalLink('https://example.com')).toBe(true)
		expect(isExternalLink('mailto:a@example.com')).toBe(true)
		expect(isExternalLink('file:///Applications')).toBe(false)
		expect(isExternalLink('ssh://host')).toBe(false)
	})
})
