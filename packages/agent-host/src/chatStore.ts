import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ChatEvent, ChatSummary } from '@lifeboard/mcp-server/protocol'
import { isRecord, SESSION_DIR } from './agent.js'

/** A conversation this host keeps, because the agent it is with doesn't. */
export interface KeptChat {
	id: string
	title: string
	updatedAt: number
	/** What was said and done, without the previews (`delta`) and progress lines. */
	events: ChatEvent[]
	/** The agent's own id for it, where it has one to be resumed by. */
	native?: string
}

/** One agent's conversations, a file each. */
export class ChatStore {
	private readonly folder: string
	private readonly agent: string
	/** What `list` last read from each file, so that only a changed one is read again. */
	private readonly seen = new Map<string, { changed: number; summary: ChatSummary }>()

	constructor(agent: string, folder = join(SESSION_DIR, 'chats', agent)) {
		this.agent = agent
		this.folder = folder
		mkdirSync(folder, { recursive: true })
	}

	private file(id: string): string | null {
		// The id comes from the panel, and becomes a path here.
		return /^[\w-]+$/.test(id) ? join(this.folder, `${id}.json`) : null
	}

	list(): ChatSummary[] {
		return readdirSync(this.folder).flatMap((name) => {
			if (!name.endsWith('.json')) return []
			const id = name.slice(0, -'.json'.length)
			try {
				const changed = statSync(join(this.folder, name)).mtimeMs
				const seen = this.seen.get(id)
				if (seen?.changed === changed) return [seen.summary]
				const chat = this.read(id)
				if (!chat) return []
				const summary = { sessionId: id, agent: this.agent, title: chat.title, updatedAt: chat.updatedAt }
				this.seen.set(id, { changed, summary })
				return [summary]
			} catch {
				// Deleted between the two.
				return []
			}
		})
	}

	read(id: string): KeptChat | null {
		const file = this.file(id)
		if (!file) return null
		try {
			const chat: unknown = JSON.parse(readFileSync(file, 'utf8'))
			if (!isRecord(chat) || typeof chat.title !== 'string' || !Array.isArray(chat.events)) return null
			return {
				id,
				title: chat.title,
				updatedAt: Number(chat.updatedAt) || 0,
				events: chat.events as ChatEvent[],
				...(typeof chat.native === 'string' ? { native: chat.native } : {}),
			}
		} catch {
			return null
		}
	}

	write(chat: KeptChat): void {
		const file = this.file(chat.id)
		if (!file) return
		// Written beside it and moved over, so that being killed halfway leaves the one before.
		writeFileSync(`${file}.new`, JSON.stringify(chat), { mode: 0o600 })
		renameSync(`${file}.new`, file)
	}

	remove(id: string): void {
		const file = this.file(id)
		if (file) rmSync(file, { force: true })
	}
}
