import { agentSkillProblem, agentSkills, agentSkillWords, findAgentSkill, MAX_AGENT_SKILL_WHEN, openAgentSkill, saveAgentSkill, type AgentSkill, type AgentSkillWords } from '../agentSkills'
import { defineOperation, fail, ok, type RegisteredOperation } from '../operations'

const on = () => agentSkills().filter((s) => s.on)
const listed = (skills: readonly AgentSkill[]) => skills.map((s) => `- ${s.name}: ${s.when}`).join('\n')

const OFF = (name: string) => `The user has switched the agent skill "${name}" off. Go on without it.`

interface Asked {
	skill?: string
	name?: string
	when?: string
	text?: string
	old?: string
	new?: string
}

/** The skill as it would be, or why it can't be. */
async function written(args: Asked): Promise<{ words: AgentSkillWords; before: AgentSkillWords | null; id?: string } | { error: string }> {
	const skill = args.skill === undefined ? undefined : findAgentSkill(args.skill)
	if (args.skill !== undefined && !skill) return { error: `There is no agent skill "${args.skill}". There are: ${agentSkills().map((s) => s.name).join(', ') || 'none'}.` }
	if (skill?.builtIn && args.name !== undefined && args.name !== skill.name) return { error: `${skill.name} came with Lifeboard and keeps its name.` }
	const before = skill ? await agentSkillWords(skill) : null
	const words = { name: args.name ?? before?.name ?? '', when: args.when ?? before?.when ?? '', text: args.text ?? before?.text ?? '' }
	if ((args.old === undefined) !== (args.new === undefined)) return { error: 'Give old and new together.' }
	if (args.old !== undefined && args.new !== undefined) {
		if (args.text !== undefined) return { error: 'Give either text or old and new, not both.' }
		const parts = words.text.split(args.old)
		if (!args.old || parts.length !== 2) return { error: parts.length > 2 ? 'old is in the instructions more than once. Give more of the text around it.' : 'old is not in the instructions, word for word. Open the skill and copy it.' }
		words.text = parts.join(args.new)
	}
	const problem = agentSkillProblem(words, skill?.id)
	if (problem) return { error: problem }
	if (before && before.name === words.name && before.when === words.when && before.text === words.text) return { error: 'That changes nothing.' }
	return { words, before, ...(skill ? { id: skill.id } : {}) }
}

/** The lines one has and the other hasn't. */
const linesOnlyIn = (a: string, b: string) => {
	const those = new Set(b.split('\n').map((line) => line.trim()))
	return a
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line && !those.has(line))
}

function changesOf(before: AgentSkillWords | null, words: AgentSkillWords): string[] {
	if (!before) return [`When to use it: ${words.when}`, ...linesOnlyIn(words.text, '')]
	const lines = [...linesOnlyIn(before.text, words.text).map((l) => `Takes out: ${l}`), ...linesOnlyIn(words.text, before.text).map((l) => `Adds: ${l}`)]
	return [
		...(before.name === words.name ? [] : [`Name: ${words.name}`]),
		...(before.when === words.when ? [] : [`When to use it: ${words.when}`]),
		...(lines.length || before.text === words.text ? lines : ['Puts the lines in another order']),
	]
}

/** Agent skills (`agentSkills.ts`) for the agent: opening one, and proposing a new or changed one. */
export const agentSkillOperations: readonly RegisteredOperation[] = [
	defineOperation({
		id: 'agent.skill.open',
		title: 'Open an agent skill',
		description:
			'Returns the instructions of an agent skill, which the user keeps for one kind of task. When a request fits one of these, open it before you start and follow it. Once in a conversation is enough. Without skill it lists them.',
		liveDescription: () => (on().length ? `The agent skills:\n${listed(on())}` : 'There are none now.'),
		params: {
			skill: { type: 'string', description: 'The agent skill, by name.', liveChoices: () => on().map((s) => s.name) },
		},
		readOnly: true,
		run: async (ctx, args) => {
			if (args.skill === undefined) return ok({ skills: on().map(({ name, when }) => ({ name, when })) })
			const skill = findAgentSkill(args.skill)
			if (!skill) return fail(`There is no agent skill "${args.skill}". There are: ${on().map((s) => s.name).join(', ') || 'none'}.`)
			if (!skill.on) return fail(OFF(skill.name))
			const words = await openAgentSkill(skill, ctx)
			return ok({ skill: words.name, instructions: words.text })
		},
	}),
	defineOperation({
		id: 'agent.skill.write',
		title: 'Write an agent skill',
		description:
			'Proposes a new agent skill or a change to one, for the user to accept. Only when they ask for it. Agent skills are instructions to you for one kind of task, and have nothing to do with the skills on a skill tree. Open one before you change it. For a small change give old and new instead of the whole text.',
		params: {
			skill: { type: 'string', description: 'The one to change, by name. Leave it out for a new one.' },
			name: { type: 'string', description: 'Its name, in a few words: "Weekly review". Required for a new one.' },
			when: { type: 'string', description: `When to use it, in one line of at most ${MAX_AGENT_SKILL_WHEN} characters: "Sum up the week from the journal and the practice log." You decide by this line. Required for a new one.` },
			text: { type: 'string', description: 'All of its instructions, in markdown. Required for a new one.' },
			old: { type: 'string', description: 'A part of the instructions to replace, word for word. It must be there once.' },
			new: { type: 'string', description: 'What goes in place of old.' },
		},
		propose: async (_ctx, args) => {
			const made = await written(args)
			if ('error' in made) return { refuse: made.error }
			return { title: `${made.before ? 'Change' : 'Add'} the agent skill ${made.before?.name ?? made.words.name}`, changes: changesOf(made.before, made.words) }
		},
		run: async (_ctx, args) => {
			const made = await written(args)
			if ('error' in made) return fail(made.error)
			await saveAgentSkill(made.words, made.id)
			return ok({ skill: made.words.name })
		},
	}),
]
