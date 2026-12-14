import type { RecordsDiff, TLRecord, TLStore } from '@lifeboard/canvas'

/**
 * Keeps `target`'s document (pages, shapes, bindings, assets) the same as `source`'s, both ways, and
 * leaves each its own camera, selection and instance. A live embed's editor runs on such a copy of
 * its board: sharing the board's store would share its camera too, and an embed must never move the
 * board's own view.
 *
 * The copy is filled at once, so an editor built on it finds the board's pages rather than making a
 * page of its own. Changes from the source arrive as remote ones; only the target's own go back. An
 * echo stops by itself: a record put where an equal one is already kept changes nothing.
 */
export function fillFromSource(source: TLStore, target: TLStore): void {
	const records = source.allRecords().filter((r) => source.scopedTypes.document.has(r.typeName))
	target.mergeRemoteChanges(() => target.put(records))
}

/**
 * `writeBack` off keeps the target's own changes to itself: until an embed can be entered, the only
 * ones are an editor's own repairs, such as the page it makes on an empty board, which mustn't be
 * written into the board.
 */
export function mirrorDocument(source: TLStore, target: TLStore, { writeBack }: { writeBack: boolean }): () => void {
	const fromSource = source.listen(({ changes }) => target.mergeRemoteChanges(() => apply(target, changes)), {
		scope: 'document',
	})
	const toSource = writeBack
		? target.listen(({ changes }) => apply(source, changes), { scope: 'document', source: 'user' })
		: () => {}
	return () => {
		fromSource()
		toSource()
	}
}

function apply(store: TLStore, { added, updated, removed }: RecordsDiff<TLRecord>): void {
	const put = [...Object.values(added), ...Object.values(updated).map(([, to]) => to)]
	if (put.length) store.put(put)
	const gone = Object.values(removed)
		.map((r) => r.id)
		.filter((id) => store.has(id))
	if (gone.length) store.remove(gone)
}
