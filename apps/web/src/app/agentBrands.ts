import type { ComponentType } from 'react'
import { ClaudeMark, OpenAiMark, OpenCodeMark } from './AgentBrandIcons'

/** What the panel shows of an agent that the host doesn't send. */
export interface AgentBrand {
	Mark: ComponentType<{ size?: number; className?: string }>
	/** Whose models these are, in a word. */
	model: string
	/** The command that installs it, and the page about it. */
	install: string
	docs: string
	/** What signing in is, or `null` for one that is only signed in from the Terminal. */
	signIn: string | null
	/** Something to know before picking one of its models. */
	note?: string
}

const BRANDS: Record<string, AgentBrand> = {
	claude: {
		Mark: ClaudeMark,
		model: 'Claude',
		install: 'curl -fsSL https://claude.ai/install.sh | bash',
		docs: 'https://code.claude.com/docs/en/setup',
		signIn: 'It uses your own Claude subscription. Signing in opens Claude’s page in your browser.',
	},
	codex: {
		Mark: OpenAiMark,
		model: 'Codex',
		install: 'curl -fsSL https://chatgpt.com/codex/install.sh | sh',
		docs: 'https://developers.openai.com/codex/cli',
		signIn: 'It uses your own ChatGPT subscription. Signing in opens OpenAI’s page in your browser.',
	},
	opencode: {
		Mark: OpenCodeMark,
		model: 'OpenCode',
		install: 'curl -fsSL https://opencode.ai/install | bash',
		docs: 'https://opencode.ai/docs',
		signIn: null,
		note: 'The makers of its free models may keep what the agent reads from your board, and learn from it.',
	},
}

export function brandOf(agent: string): AgentBrand {
	return BRANDS[agent] ?? BRANDS.claude!
}
