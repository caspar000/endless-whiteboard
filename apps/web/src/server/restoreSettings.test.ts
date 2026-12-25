import { describe, expect, it } from 'vitest'
import { missingFrom } from './restoreSettings'

describe('restoring from a backup', () => {
	it('puts back only what is missing, and replaces nothing', () => {
		const backup = {
			skillTrees: { a: { treeId: 'a', name: 'Old name' }, b: { treeId: 'b' } },
			'ext.practice.log': { x: { id: 'x' } },
			dailySetup: { areas: ['old'], layouts: [] },
			savedQueries: [{ name: 'spend' }],
			journalLayouts: null,
		}
		const vault = { skillTrees: { a: { treeId: 'a', name: 'New name' } }, dailySetup: { areas: [] }, savedQueries: [] }
		expect(missingFrom(backup, vault)).toEqual({
			whole: { 'ext.practice.log': { x: { id: 'x' } } },
			records: { skillTrees: { b: { treeId: 'b' } } },
		})
	})
})
