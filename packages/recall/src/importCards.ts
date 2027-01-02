import { atom } from '@lifeboard/canvas'
import { closeWindow, openWindow } from '@lifeboard/node-kit'
import { nodeName, skillInfo } from '@lifeboard/practice'
import { getTreeDef, getTreeDefs, qualify, treeGraph } from '@lifeboard/skill-tree'
import { showCards } from './open'
import { readCard } from './operations'
import { newCard, recallCards, type Card } from './store'

/**
 * Cards from a file, for a tree whose cards were written outside the app:
 * `{ "tree": "art-tree", "by": "claude", "cards": [{ "skill": "ellipses", "q": "…?", "ideas": ["…"], "from": "…, p. 14" }] }`,
 * or the list alone. A skill is named as the tree's own file names it, or in full (`art-tree/ellipses`).
 * The file is read, shown as a count, and kept once you say so.
 */
export const IMPORT_WINDOW = 'recall.import'

export interface CardFile {
	name: string
	/** What keeping it writes: the new cards, and those the vault has under the same question with something changed. */
	cards: Card[]
	changed: number
	/** Cards the vault already has as the file has them. */
	same: number
	skills: number
	/** Cards left out, each with why. */
	problems: string[]
}

type Raw = Record<string, unknown>
const isMap = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const keyOf = (nodeId: string, q: string): string => `${nodeId}\n${q}`

/** A file's cards against the vault's trees and cards, or why none of it can be read. */
export function readCardFile(name: string, json: string, at = Date.now()): CardFile | string {
	let raw: unknown
	try {
		raw = JSON.parse(json)
	} catch (error) {
		return `${name} isn’t JSON: ${error instanceof Error ? error.message : String(error)}`
	}
	const listed = Array.isArray(raw) ? raw : isMap(raw) && Array.isArray(raw.cards) ? raw.cards : null
	if (!listed?.length) return `${name} has no cards. It is a list of cards, or { "tree": …, "cards": [ … ] }.`
	const tree = isMap(raw) ? text(raw.tree) : ''
	const by = isMap(raw) && raw.by === 'claude' ? 'claude' : 'you'
	const def = tree ? getTreeDef(tree) : undefined
	if (tree && (!def || def.deleted)) return `Your vault has no skill tree “${tree}”. Import its syllabus and make the tree, then import the cards.`

	const nodes = treeGraph(getTreeDefs()).nodes
	const short = new Map<string, string[]>()
	for (const id of nodes.keys()) {
		const end = id.slice(id.indexOf('/') + 1)
		short.set(end, [...(short.get(end) ?? []), id])
	}
	const had = new Map(recallCards.all().map((c) => [keyOf(c.nodeId, c.q), c]))
	const seen = new Set<string>()
	const out: CardFile = { name, cards: [], changed: 0, same: 0, skills: 0, problems: [] }
	for (const [i, item] of listed.entries()) {
		const where = `Card ${i + 1}`
		const asked = isMap(item) ? text(item.skill) : ''
		const found = tree || asked.includes('/') ? [qualify(tree, asked)].filter((id) => nodes.has(id)) : (short.get(asked) ?? [])
		const nodeId = found.length === 1 ? found[0]! : ''
		const key = keyOf(nodeId, isMap(item) ? text(item.q) : '')
		const over = had.get(key)
		const card = readCard(isMap(item) ? item : undefined, over)
		let problem = ''
		if (!asked) problem = ' names no skill.'
		else if (found.length > 1) problem = `: more than one tree has a skill “${asked}”. Name the tree in the file.`
		else if (!nodeId) problem = `: there is no skill “${asked}”.`
		else if (skillInfo(nodeId)?.type === 'branch') problem = `: ${nodeName(nodeId)} is a branch, with nothing of its own to practise.`
		else if (typeof card === 'string') problem = card
		else if (seen.has(key)) problem = ` asks what an earlier card of ${nodeName(nodeId)} asks.`
		if (problem || typeof card === 'string') {
			out.problems.push(where + problem)
			continue
		}
		seen.add(key)
		if (over && over.from === card.from && over.link === card.link && JSON.stringify(over.ideas) === JSON.stringify(card.ideas)) out.same++
		else {
			out.cards.push({ ...(over ?? newCard({ nodeId, ...card, at: at + i })), ...card, by })
			if (over) out.changed++
		}
	}
	out.skills = new Set(out.cards.map((c) => c.nodeId)).size
	return out
}

const waiting = atom<CardFile | string | null>('lifeboard:recall-import', null)
export const getCardFile = (): CardFile | string | null => waiting.get()

/** A `.json` file of the person's choosing, or none. The input is never in the document (see `pickBooks`). */
const pickFile = (): Promise<File | undefined> =>
	new Promise((resolve) => {
		const input = document.createElement('input')
		input.type = 'file'
		input.accept = '.json,application/json'
		input.addEventListener('change', () => resolve(input.files?.[0]))
		input.addEventListener('cancel', () => resolve(undefined))
		input.click()
	})

/** Asks for a file and shows what is in it. Nothing is kept yet. */
export async function chooseCardFile(): Promise<void> {
	const file = await pickFile()
	if (!file) return
	waiting.set(readCardFile(file.name, await file.text()))
	openWindow(IMPORT_WINDOW)
}

export function dropCardFile(): void {
	waiting.set(null)
	closeWindow(IMPORT_WINDOW)
}

/** Keeps the file's cards, and shows the list they are now in. */
export function keepCardFile(): void {
	const file = waiting.get()
	if (file && typeof file !== 'string') recallCards.put(...file.cards)
	dropCardFile()
	showCards('all')
}
