export * from './assets'
import { bookReaderExtension } from '@lifeboard/book-reader'
import { diceExtension } from '@lifeboard/dice'
import { feedsExtension } from '@lifeboard/feeds'
import {
	createNodeShapeUtil,
	getNodeDefinitions,
	habitShapeSequence,
	itemsToNotesMigrations,
	registerExtension,
	removeHabitNodesMigrations,
	removeHealthNodesMigrations,
	rollupsToTablesMigrations,
	tablesExtension,
	type Extension,
} from '@lifeboard/node-kit'
import { markdownNoteExtension } from '@lifeboard/note-markdown'
import { randomizerExtension } from '@lifeboard/randomizer'
import { rankingTiersExtension } from '@lifeboard/ranking-tiers'
import { backlogExtension } from '@lifeboard/backlog'
import { listsExtension } from '@lifeboard/lists'
import { skillTreeExtension } from '@lifeboard/skill-tree'
import { syllabusExtension } from '@lifeboard/syllabus'
import { zettelkastenExtension } from '@lifeboard/zettelkasten'
import {
	createTLSchemaFromUtils,
	defaultBindingUtils,
	defaultShapeUtils,
	DocumentRecordType,
	PageRecordType,
	TLDOCUMENT_ID,
	type IndexKey,
	type TLAnyShapeUtilConstructor,
	type TLRecord,
	type TLSchema,
} from '@lifeboard/canvas'
import { studyBoardsExtension } from '@lifeboard/study-boards'

/**
 * Every extension this build ships, in registration order (which is also toolbar order).
 *
 * The list lives here rather than in the app because the sync server has to build exactly the schema
 * the app does: a board written by a client with a node type the server doesn't know fails validation
 * on the server, and the client is disconnected.
 */
export const SHIPPED_EXTENSIONS: readonly Extension[] = [
	markdownNoteExtension,
	tablesExtension,
	bookReaderExtension,
	// No node types — only canvas chrome, commands and an operation. Listed all the same: this is the
	// list of what the build ships, not the list of what has shapes.
	diceExtension,
	skillTreeExtension,
	syllabusExtension,
	zettelkastenExtension,
	feedsExtension,
	randomizerExtension,
	rankingTiersExtension,
	backlogExtension,
	listsExtension,
	studyBoardsExtension,
]

/**
 * Migrations that rewrite records across types, rather than one shape's props. Each declares its own
 * `dependsOn`, so the order here is only for reading. Last, the empty sequences of retired shape types
 * (`retiredShapeSequence`), without which boards saved while those types existed don't open.
 */
export const STORE_MIGRATIONS = [
	itemsToNotesMigrations,
	rollupsToTablesMigrations,
	removeHealthNodesMigrations,
	removeHabitNodesMigrations,
	habitShapeSequence,
]

/** Idempotent, so the app's composition root and the server can both call it. */
export function registerShippedExtensions(): void {
	for (const ext of SHIPPED_EXTENSIONS) registerExtension(ext)
}

/** One util per registered node type, deprecated ones included: they are what keeps old boards valid. */
export function nodeShapeUtils(): TLAnyShapeUtilConstructor[] {
	return getNodeDefinitions().map(createNodeShapeUtil)
}

/**
 * The schema of a board, for the server. The app builds the same thing from its own shape utils, which
 * override some defaults (frame, sticky, text, geo, arrow) for drawing only; none of them change props
 * or migrations, and `schema.test.ts` in the app holds that true.
 */
export function createBoardSchema(): TLSchema {
	registerShippedExtensions()
	return createTLSchemaFromUtils({
		shapeUtils: [...defaultShapeUtils, ...nodeShapeUtils()],
		bindingUtils: defaultBindingUtils,
		migrations: STORE_MIGRATIONS,
	})
}

/**
 * A new board's first records: the document and one page, with the ids an empty editor would give
 * them. The server's, rather than the first client's, so two clients opening a new board at once don't
 * each make a page; and a board made offline starts from the same two.
 */
export const emptyBoardRecords = (): Record<string, TLRecord> => ({
	[TLDOCUMENT_ID]: DocumentRecordType.create({ id: TLDOCUMENT_ID }),
	'page:page': PageRecordType.create({ id: PageRecordType.createId('page'), name: 'Page 1', index: 'a1' as IndexKey }),
})
