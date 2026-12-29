import { extensionStore, type StoreRecord } from '@lifeboard/node-kit'
import { isMap, list, text } from '@lifeboard/skill-tree'
import { parse as parseYaml } from 'yaml'
import { seconds } from './teaching'

/**
 * What an agent learned from a video, skill by skill. A few hundred videos don't fit in one conversation and
 * their notes do, so skills can be compared across all of them, in a later chat too. They are the agent's
 * own working notes: no tree, list or drill reads them.
 */
export interface VideoNote extends StoreRecord {
	/** `videoKey` of its address. */
	id: string
	url: string
	title: string
	/** Each has a `name`. The rest is whatever tells skills of its field apart. */
	skills: Record<string, string>[]
	note: string
}

/** The same for every address of one YouTube video. */
export const videoKey = (url: string): string => /(?:[?&]v=|youtu\.be\/|\/(?:shorts|embed|live)\/)([\w-]{11})/.exec(url)?.[1] ?? url.trim()

const plain = (value: Record<string, unknown>): Record<string, string> =>
	Object.fromEntries(Object.entries(value).flatMap(([key, v]) => {
		const said = Array.isArray(v) ? list(v).join(', ') : typeof v === 'number' || typeof v === 'boolean' ? String(v) : text(v)
		return said ? [[key, said]] : []
	}))

export const videoNotes = extensionStore<VideoNote>('ext.syllabus.video-notes', (r) =>
	text(r.id) && text(r.url)
		? { id: text(r.id), url: text(r.url), title: text(r.title), skills: (Array.isArray(r.skills) ? r.skills : []).filter(isMap).map(plain).filter((s) => s.name), note: text(r.note) }
		: null
)

/** The notes in what an agent wrote, or what is wrong with it. */
export function parseNotes(source: string): VideoNote[] | { errors: string[] } {
	let raw: unknown
	try {
		raw = parseYaml(source)
	} catch (error) {
		return { errors: [`Not valid YAML: ${error instanceof Error ? error.message : String(error)}`] }
	}
	const errors: string[] = []
	const notes = (Array.isArray(raw) ? raw : [raw]).flatMap((value, i): VideoNote[] => {
		if (!isMap(value) || !text(value.video)) {
			errors.push(`Note ${i + 1}: needs video, the address of the video`)
			return []
		}
		const url = text(value.video)
		const skills = (Array.isArray(value.skills) ? value.skills : []).filter(isMap).map(plain)
		for (const [j, skill] of skills.entries()) {
			const at = `${text(value.title) || url}, skill ${j + 1}`
			if (!skill.name) errors.push(`${at}: needs a name`)
			for (const key of ['from', 'to']) if (skill[key] && seconds(skill[key]) === null) errors.push(`${at}: ${key} is a time such as 1:15`)
		}
		return [{ id: videoKey(url), url, title: text(value.title), skills, note: text(value.note) }]
	})
	return errors.length ? { errors } : notes
}

/** One skill of a note in a line: every skill of a few hundred videos has to fit beside the others. */
export function skillLine({ name, node, from, to, how, ...traits }: Record<string, string>): string {
	return [name, node && `node ${node}`, from && (to ? `${from}-${to}` : `from ${from}`), ...Object.entries(traits).map(([key, said]) => `${key}: ${said}`), how].filter(Boolean).join(' | ')
}
