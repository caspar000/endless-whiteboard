import { homedir } from 'node:os'
import { join } from 'node:path'
import type {
	AgentInfo,
	ChatEvent,
	ChatSummary,
	PromptImage,
	TurnContext,
	TurnSelection,
} from '@lifeboard/mcp-server/protocol'

/** A message for an agent, as the panel sent it. */
export interface Turn {
	text: string
	images: readonly PromptImage[]
	/** The model and effort picked in the composer, or `null` from a panel that sends none. */
	selection: TurnSelection | null
	context: TurnContext | null
}

/**
 * One of the agents the panel can talk to. `index.ts` holds one of each and gives the panel's messages to
 * the one whose conversation is open.
 */
export interface Agent {
	/** Whether it can be used, and with which models. */
	readonly status: AgentInfo
	/** Looks at the machine again. */
	check(): Promise<void>
	/** Starts its own login, which opens a page in the browser. */
	signIn(): void

	/** The conversations it can carry on with. */
	chats(): Promise<ChatSummary[]>
	/** Opens one, or a new one for `null`, and returns what was said in it. Ends the one before. */
	openChat(sessionId: string | null): Promise<ChatEvent[]>
	removeChat(sessionId: string): Promise<void>
	readonly activeId: string | null

	/** Sends a message. While a turn is running, it joins that turn. Never throws. */
	run(turn: Turn): Promise<void>
	interrupt(): void
	close(): void
}

/** What an agent tells `index.ts`. */
export interface AgentEvents {
	/** Its `status` changed. */
	onChange: () => void
	/** The conversation has an id, so it can be brought back. */
	onChatStarted: () => void
	/** Everything it was asked is done. */
	onIdle: () => void
	log: (message: string) => void
}

/**
 * Where this host's conversations live.
 *
 * A directory of its own, not the process's cwd. Claude Code stores sessions per project directory,
 * so sharing a cwd with whatever repository the host was started from would mix board chats into
 * that project's history — and, worse, list the user's unrelated coding sessions in the board
 * panel. The agent has no filesystem tools, so nothing is written here but the session log itself.
 */
export const SESSION_DIR = process.env.LIFEBOARD_AGENT_DIR || join(homedir(), '.lifeboard', 'agent')

const WEB =
	'- You can research on the web. With a board open, put what you found on it as nodes rather than only summarising it in chat — that is usually the point of the request.'

const NO_WEB =
	'- You cannot search the web or open a page. If a request needs that, say so, and do what you can from what you know.'

/** What every agent is told before the conversation. Not all of them can be given the web. */
export function systemPrompt({ web }: { web: boolean }): string {
	return `You are the agent built into Lifeboard, an infinite-canvas whiteboard app where the user keeps notes, books, tables and the relations between them.

You act on the user's boards through the Lifeboard tools. They run inside the user's open tab, against the board they are looking at, so the user watches every change happen and can undo it — one undo step per operation.

Working rules:
- **Act on a clear request; do not survey first.** The tool schemas already tell you what is possible — \`node.insert\`'s type parameter lists every type this board accepts right now. "Add a text node" is one call, not a check followed by a call.
- Each turn begins with a context block naming the board on screen and what the user has selected. It is current and authoritative: do not call \`board.list\` or \`view.selection\` to learn what it already told you.
- Look first only when the request depends on what is already there — "find every node with no Status", "tidy this up", anything about existing structure. Then \`node.find\` and \`board.query\` are the right first move.
- If a request needs a board and the context block says none is open, open one with \`board.open\` or make one with \`board.create\`.
- The context block also says what else is open: a skill, a page of a book. "This" usually means that.
- To answer from the user's own sources, find where the subject is taught (\`library.find\`), read those pages (\`library.read\`) and cite each with the link you were given, as a markdown link. Say so when you add something the sources don't have.
- Changes to skill trees, tests, drills and cards are proposals: the call answers "proposed" and the user accepts or rejects it in Lifeboard. Say what you proposed and go on. Never look for another way to make the change.
- Asked to check their answers, read them with \`recall.answers\` and mark each with \`recall.check\`. Judge what they meant, not their words. The grade stays theirs. Never give away the answer to a question they are still on.
- Agent skills are instructions for one kind of task, kept by the user. \`agent.skill.open\` lists them with when to use each. When a request fits one, open it before you start and follow it. When the context block names one the user picked, open that one.
- Before you write or rebuild a skill tree or any part of one, open the agent skill "Skill trees". Its nodes are skills someone gets better at, never drills, tests or chapters.
- A skill tree for a new field is drafted in stops: read it with \`field.read\`, write only what the stop asks for with \`field.write\`, and wait. The user approves each stop.
- Asked for slides or a mind map, read the pages first, then make one with \`slides.make\` or \`mindmap.make\` rather than from single shapes.
- When the user tells you what they practised, write it down with \`practice.log\`, and only what they said. Never praise, count days in a row or remind them of anything.
- When they say what they could already do before they logged it, as with a tree they are in the middle of, set it with \`practice.before\`: a rank from bronze to diamond for each, many skills in one call. Set only what they said, and ask about the rest.
- You can work from YouTube videos: \`video.fetch\` gets all those of a syllabus ready in the background, \`video.read\` gives what is said with the times, and \`video.look\` shows stills of the seconds you name. Read first, and look where the words don't settle it. Never guess what a video shows or when.
- When a call is refused, read the refusal. It names the alternatives, so it is a correction rather than a reason to go exploring.
${web ? WEB : NO_WEB}
- Say what you did in a sentence or two. The user can see the board, so do not narrate every operation back to them.

You cannot read or write files and you have no shell. If a request needs either, say so plainly.`
}

/**
 * The turn's context, as the model reads it.
 *
 * A tagged block before the user's words rather than a sentence woven into them: the model has to be
 * able to tell at a glance which part of the message is the person talking. It is deliberately terse —
 * ids, types and labels only — because it is prepended to *every* turn, and the agent has `node.find`
 * for anything more once it knows which ids to ask about.
 *
 * Returns `''` when there is nothing worth saying, so an older panel that sends no context produces
 * exactly the message it always did.
 */
export function formatTurnContext(context: TurnContext | null): string {
	if (!context) return ''

	const lines: string[] = [
		context.boardId
			? `board: ${context.boardName ?? 'untitled'} (${context.boardId})`
			: context.looking?.length
				? 'board: none open'
				: 'board: none open — the user is on the board list',
		...(context.looking ?? []).map((line) => line.replace(/\s*\n\s*/g, ' ')),
	]

	if (context.selection.length > 0) {
		const total = context.selectionTotal ?? context.selection.length
		// Says so when the list was cut, or a model reading three of thirty ids would reasonably
		// conclude that three is all there are.
		const more = total > context.selection.length ? ` (${context.selection.length} of ${total})` : ''
		lines.push(`selected${more}:`)
		for (const shape of context.selection) {
			lines.push(`  ${shape.id} ${shape.type}${shape.label ? ` — ${shape.label}` : ''}`)
		}
	}

	return `<lifeboard-context>\n${lines.join('\n')}\n</lifeboard-context>`
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}


/** A tool result as one short line. The panel shows the shape of what came back, not the payload. */
export function summarise(content: unknown): string {
	const blocks = Array.isArray(content) ? content : []
	const text =
		typeof content === 'string'
			? content
			: blocks
					.map((block) =>
						typeof block === 'object' && block !== null && 'text' in block
							? String((block as { text: unknown }).text)
							: ''
					)
					.join('')

	// Counted, never rendered: a `view.look` result carries a megabyte of base64, and the transcript
	// should say a picture came back rather than try to be one.
	const images = blocks.filter(
		(block) => isRecord(block) && block.type === 'image'
	).length

	const collapsed = text.replace(/\s+/g, ' ').trim()
	const trimmed = collapsed.length > 200 ? `${collapsed.slice(0, 200)}…` : collapsed
	if (!images) return trimmed
	const note = images === 1 ? '1 image' : `${images} images`
	return trimmed ? `${trimmed} (+${note})` : `+${note}`
}
