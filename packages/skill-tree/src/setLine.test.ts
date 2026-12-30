import { expect, it } from 'vitest'
import { parseSetLine, saySetLine } from './setLine'

it('reads a set as it is written, and writes it back', () => {
	expect(parseSetLine('10')).toEqual({ kind: 'normal', parts: [{ of: 10, values: {} }] })
	expect(parseSetLine('warm-up 8 weight=20')).toEqual({ kind: 'warmup', parts: [{ of: 8, values: { weight: 20 } }] })
	expect(parseSetLine('max weight=-12.5 + 30')).toEqual({ kind: 'max', parts: [{ of: 0, values: { weight: -12.5 } }, { of: 30, values: {} }] })
	expect(parseSetLine('')).toEqual({ kind: 'normal', parts: [{ of: 0, values: {} }] })
	expect(parseSetLine('ten')).toBeNull()
	expect(parseSetLine('5 60kg')).toBeNull()
	for (const line of ['10', 'warmup 8 weight=20', 'max weight=-12.5 + 30']) expect(saySetLine(parseSetLine(line)!)).toBe(line)
})
