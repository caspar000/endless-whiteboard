import { expect, it } from 'vitest'
import { isOlder } from './desktop'

it('compares versions number by number', () => {
	expect(isOlder('0.9.0', '0.10.0')).toBe(true)
	expect(isOlder('0.10.0', '0.9.0')).toBe(false)
	expect(isOlder('0.2.0', '0.2.0')).toBe(false)
	expect(isOlder('1.0.0', '0.2.0')).toBe(false)
})
