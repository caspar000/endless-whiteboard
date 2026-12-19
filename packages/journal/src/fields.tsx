/** The Inspector's and the Library's shared helper for lists that are reordered. */
export function move<T>(items: readonly T[], from: number, to: number): T[] {
	const out = [...items]
	const [item] = out.splice(from, 1)
	out.splice(to, 0, item!)
	return out
}
