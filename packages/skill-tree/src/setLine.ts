export const SET_KINDS = ['normal', 'warmup', 'max'] as const
export type SetKind = (typeof SET_KINDS)[number]

/** One set as a routine asks for it, with a part for each exercise done in turn. */
export interface SetLine {
	kind: SetKind
	/** `of` 0 is as many as the exercise says. */
	parts: { of: number; values: Record<string, number> }[]
}

/**
 * Reads a set as a syllabus or the agent writes it: `10`, `warmup 10`, `max`, `5 weight=60`, and with an
 * exercise in turn `5 weight=60 + 12`. Null for anything else.
 */
export function parseSetLine(line: string): SetLine | null {
	const [, word = '', rest = ''] = /^\s*(warm-?up|max)?\s*(.*)$/i.exec(line) ?? []
	const kind: SetKind = !word ? 'normal' : word.toLowerCase() === 'max' ? 'max' : 'warmup'
	const parts: SetLine['parts'] = []
	for (const part of rest.split('+')) {
		const values: Record<string, number> = {}
		let of = 0
		for (const [i, token] of part.trim().split(/\s+/).filter(Boolean).entries()) {
			const value = /^([\p{L}_-]+)=(-?\d+(?:\.\d+)?)$/u.exec(token)
			if (value) values[value[1]!] = Number(value[2])
			else if (i === 0 && /^\d+(\.\d+)?$/.test(token)) of = Number(token)
			else return null
		}
		parts.push({ of, values })
	}
	return { kind, parts }
}

export const saySetLine = ({ kind, parts }: SetLine): string =>
	[kind === 'normal' ? '' : kind, parts.map(({ of, values }) => [of || '', ...Object.entries(values).map(([name, value]) => `${name}=${value}`)].filter(Boolean).join(' ')).join(' + ')].filter(Boolean).join(' ')
