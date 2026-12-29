import { getVisibleOperations, subscribeToOperations } from '@lifeboard/node-kit'
import { ArrowUp, ChevronDown } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { DEFAULT_EFFORT, findAgentModel, getAgentModels, resolveSelection } from '../../../agent/models'
import { ClaudeMark } from '../../AgentBrandIcons'
import { AgentContextMeter } from '../../AgentContextMeter'
import { Hint, Jump, Keys, Section, useDemo, type SectionProps } from '../kit'

/**
 * The agent panel, explained.
 *
 * The demo is built from the panel's own classes rather than `lb-demo__*` mock-ups, which is the one
 * place this page departs from the others and is worth the exception: the thing being described *is*
 * a piece of chrome, so showing it in its real styling is more honest than approximating it — and it
 * cannot drift, because it is the same CSS.
 *
 * The operation count is read from the live registry for the reason the skill gives: a number typed
 * out here would be wrong the first time anyone adds an operation or toggles an extension.
 */

const TURN_STEPS = [1400, 1200, 1400, 1400, 3200] as const

function TurnDemo() {
	const { step, ref } = useDemo(TURN_STEPS)

	return (
		<div
			className="lb-demo lb-demo--short"
			ref={ref}
			role="img"
			aria-label="The agent panel running a turn: a request, two tool calls, then a reply"
		>
			<div className="lb-help-agent">
				<div className="lb-agent-row lb-agent-row--user">Add a note for each city on our route</div>

				{step >= 1 && (
					<div className="lb-agent-row lb-agent-row--tool" data-state={step >= 2 ? 'ok' : 'running'}>
						<span className="lb-agent-row__tool-name">node.find</span>
						{step >= 2 && <span className="lb-agent-row__tool-summary">3 nodes</span>}
					</div>
				)}

				{step >= 2 && (
					<div className="lb-agent-row lb-agent-row--tool" data-state={step >= 3 ? 'ok' : 'running'}>
						<span className="lb-agent-row__tool-name">node.insert</span>
						{step >= 3 && <span className="lb-agent-row__tool-summary">shape:kQ2…</span>}
					</div>
				)}

				{step >= 4 && (
					<div className="lb-agent-row lb-agent-row--agent">
						Added four notes down the left, one per city.
					</div>
				)}
			</div>
		</div>
	)
}

/**
 * The cursor, shown with the cursor's own CSS.
 *
 * Same exception as the panel demo above, for the same reason: this is chrome, so drawing it with the
 * real `lb-agent-*` classes is both more honest and impossible to let drift. Only the board under it
 * is a mock-up.
 */
const CURSOR_STEPS = [1800, 2000, 2200] as const

const CURSOR_STAGES = [
	{ kind: 'read', verb: 'Looking at 2 shapes', op: 'node.find', x: 60, y: 44, ring: { x: 60, y: 44, w: 200, h: 62 } },
	{ kind: 'create', verb: 'Adding sticky note', op: 'node.insert', x: 320, y: 60, ring: { x: 320, y: 60, w: 150, h: 92 } },
	{ kind: 'update', verb: 'Setting Price', op: 'property.set', x: 60, y: 44, ring: { x: 60, y: 44, w: 200, h: 62 } },
] as const

function CursorDemo() {
	// The ref is what starts it: `useDemo` only advances while the demo is actually on screen.
	const { step, ref } = useDemo(CURSOR_STEPS)
	const stage = CURSOR_STAGES[step] ?? CURSOR_STAGES[0]

	return (
		<div
			className="lb-demo lb-demo--short"
			ref={ref}
			role="img"
			aria-label="An agent's cursor moving across a board, ringing the shape it is working on"
		>
			<div className="lb-demo__scene">
				<div className="lb-demo__note" style={{ left: 60, top: 44, width: 200 }}>
					Standing desk
				</div>
				<div className="lb-agent-presence" data-kind={stage.kind}>
					<div
						className="lb-agent-ring"
						key={`${step}:ring`}
						style={{
							transform: `translate(${stage.ring.x}px, ${stage.ring.y}px)`,
							width: stage.ring.w,
							height: stage.ring.h,
						}}
					/>
					<div className="lb-agent-cursor" style={{ transform: `translate(${stage.x}px, ${stage.y}px)` }}>
						<svg className="lb-agent-cursor__arrow" viewBox="0 0 20 22" aria-hidden="true">
							<path
								d="M2 1.6 L2 17.4 L6.2 13.6 L9 20 L12 18.7 L9.2 12.6 L15 12.4 Z"
								stroke="var(--lb-canvas)"
								strokeWidth="1.4"
								strokeLinejoin="round"
							/>
						</svg>
						<div className="lb-agent-cursor__label">
							<span className="lb-agent-cursor__verb">{stage.verb}</span>
							<span className="lb-agent-cursor__op">{stage.op}</span>
						</div>
					</div>
				</div>
			</div>
		</div>
	)
}

/** What a fresh install starts on, from the catalogue rather than retyped. */
function startingModel() {
	return findAgentModel(resolveSelection('claude', null, null).model) ?? getAgentModels()[0]
}

/** The composer's model and reasoning controls, in their real classes. */
function ComposerDemo() {
	const model = startingModel()
	const effort = model?.efforts.find((option) => option.value === DEFAULT_EFFORT)

	return (
		<div
			className="lb-demo lb-demo--short"
			role="img"
			aria-label="The agent composer, with a model picker and a reasoning picker beside the send button"
		>
			<div className="lb-help-agent">
				<div className="lb-agent-composer">
					<div className="lb-agent-panel__input" aria-hidden="true">
						Find every node with no Status and set it to Todo
					</div>
					<div className="lb-agent-panel__actions">
						<div className="lb-agent-controls">
							<span className="lb-agent-control">
								<span className="lb-agent-control__label">
									<ClaudeMark size={13} />
									{model?.name}
								</span>
								<ChevronDown size={13} strokeWidth={2.25} aria-hidden="true" className="lb-agent-control__chevron" />
							</span>
							<span className="lb-agent-control">
								<span className="lb-agent-control__label">{effort?.label}</span>
								<ChevronDown size={13} strokeWidth={2.25} aria-hidden="true" className="lb-agent-control__chevron" />
							</span>
						</div>
						<span className="lb-side-panel__spacer" />
						{/* The real meter, given a plausible figure — the component is the documentation. */}
						<AgentContextMeter usage={{ used: 42_000, max: 200_000 }} />
						<span className="lb-agent-panel__send">
							<ArrowUp size={15} strokeWidth={2.5} aria-hidden="true" />
						</span>
					</div>
				</div>
			</div>
		</div>
	)
}

export function Agent({ go }: SectionProps) {
	// Live, and it moves: switching an extension off withdraws its operations from the agent too.
	const operations = useSyncExternalStore(subscribeToOperations, getVisibleOperations)

	return (
		<>
			<Section title="Where it is">
				<p>
					The panel opens from the round button in the top right corner, or with{' '}
					<Keys keys={['⌘⇧A']} />, and its own × or the same keys close it again. On a wide window it
					moves the dock and the dice aside rather than covering them, so you can keep working while it
					does, and you watch every change land on the canvas as it happens. Drag its inner edge to give
					it more room; double-click that edge to put the width back.
				</p>
				<TurnDemo />
				<p>
					The agent is Claude Code, Codex or OpenCode, whichever you have installed on your Mac. Lifeboard’s
					desktop app starts it for you, and it uses the subscription you are signed in to there. If the one
					you picked is missing or signed out, the panel says so and shows what to do. A page in a browser
					can’t start a program on your Mac, so the panel answers only in the desktop app.
				</p>
			</Section>

			<Section title="What it can do">
				<p>
					It drives the board through the same {operations.length} operations an external agent gets
					over MCP — creating boards, adding and editing nodes, setting properties, drawing
					relations, configuring a table's source and columns, and querying what is already there.
					Ask for an outcome rather than a sequence:
					“work out which of these is cheapest per night and mark it” is a better request than a list
					of steps.
				</p>
				<p>
					It makes the board's plain shapes too, not only typed nodes: a text caption, a sticky, a
					rectangle, a frame around a group. “Give that cluster a title” gets a piece of text, which
					is what you would have drawn.
				</p>
				<p>
					<strong>It already knows what you are looking at.</strong> Every message carries the board
					on screen and whatever you have selected, so “name these” or “tidy this up” works with no
					explaining and no delay — the agent does not have to go and ask which shapes you meant.
					When something is selected, a chip above the box says what is going with your message;
					the <strong>×</strong> on it drops the selection from that one turn.
				</p>
				<p>
					<strong>It can see the board.</strong> Beyond reading positions and property values, it can
					render what is on screen — or the shapes you point it at — and look at the picture. That is
					how it answers questions about images you have put on a board, about a sketch, or about
					whether a layout lines up. It also reads your <em>selection</em>, so “name these” means the
					ones you have selected, with no need to describe them.
				</p>
				<p>
					It can also use the web, which is what makes research requests work end to end: it will
					look something up, then put what it found on the board as notes and pictures rather than
					only describing it back to you. Codex is the exception. Keeping it away from your files takes its
					web search away too, so pick another agent for research.
				</p>
				<Hint>
					Everything it does is an ordinary undo step, one per operation. If a turn goes somewhere
					you did not want, <Keys keys={['⌘Z']} /> walks back through it exactly as if you had
					done the work by hand.
				</Hint>
			</Section>

			<Section title="Choosing what it costs">
				<p>
					The composer carries two pickers: <strong>which model answers</strong>, and{' '}
					<strong>how hard it thinks</strong>. They matter more here than in a coding tool, because
					most requests to a board are a handful of tool calls rather than a problem — and a coding
					agent's own reasoning level is set for writing code, so left alone it will spend
					longer thinking about “add a note per city” than doing it.
				</p>
				<ComposerDemo />
				<p>
					The panel therefore starts on{' '}
					<strong>{startingModel()?.name}</strong> at{' '}
					<strong>{startingModel()?.efforts.find((effort) => effort.value === DEFAULT_EFFORT)?.label}</strong>
					, which is enough to build and edit a board. Move up when a turn keeps going wrong; move
					down to <em>Low</em> for bulk edits you have already described exactly. Each menu row says
					what picking it means, and your choice sticks between sessions.
				</p>
				<Hint>
					Changing either mid-conversation does <em>not</em> start over. The turn you are in the
					middle of keeps its context, and the next message runs on the new setting — so reaching
					for a stronger model after a turn goes wrong does not also throw away everything you had
					just explained.
				</Hint>
				<p>
					The icons down the side of the menu are the agents. Each list is what that agent offers on your
					Mac, so a new model appears once the agent has it. A model with no reasoning control hides the
					second picker. Type to filter, or press <Keys keys={['⌘1']} /> to <Keys keys={['⌘9']} /> to pick a
					row.
				</p>
				<p>
					One agent can’t carry on another’s chat, so picking a model of a different agent starts a new
					one. The old chat stays in the list, with its agent’s icon beside it.
				</p>
				<Hint>
					OpenCode offers some free models without an account. Several of their makers keep what they are sent
					and use it to improve the model, and that includes whatever the agent reads from your board.
				</Hint>
			</Section>

			<Section title="How full the context is">
				<p>
					The ring beside the send button is the conversation's context window. It appears after the
					first turn and updates with every one after it, because that is the only moment the true
					figure is known — hover it for the token count.
				</p>
				<p>
					It matters because a full window has no error message. The model starts forgetting the
					beginning of the conversation, and answers quietly get worse. Past 90% the ring turns red;
					that is the point to start a new chat rather than the point to wonder what went wrong.
				</p>
			</Section>

			<Section title="Following a turn">
				<p>
					While the agent is working there is one line at the foot of the transcript rather than a
					running commentary: three stuttering dots, how long it has been going —{' '}
					<em>Working for 1m 4s</em> — and what it last said it was doing. Runs of tool calls
					collapse into a single <em>4 tool calls</em> row you can open.
				</p>
				<p>
					When the turn finishes, its work folds away behind <em>Worked for 1m 12s</em> and the
					reply stays where it is. That is the rule: a fold hides <em>how</em> something was done,
					never what was said. If you stopped the turn yourself it says so — <em>You stopped
					after 8s</em> — because "worked for 8s" would read as the agent having given up.
				</p>
				<Hint>
					Your own long requests collapse too, behind <strong>Show full message</strong>. A pasted
					brief is the one thing in a transcript you already know the contents of, and left whole it
					pushes the answer off the panel.
				</Hint>
			</Section>

			<Section title="Reading what it says">
				<p>
					Replies are rendered markdown — headings, lists, tables, and code blocks with a copy
					button — so a structured answer reads as one. Hovering a reply offers to copy the whole
					thing, or to keep it as a note on a skill.
				</p>
				<p>
					The box you type in grows as you write, up to about a dozen lines, then scrolls — so a
					long request is visible while you compose it without the transcript disappearing behind
					it. <Keys keys={['⇧↵']} /> makes a new line; <Keys keys={['↵']} /> sends.
				</p>
				<p>
					Down the right-hand edge is a tick per question you have asked. Hover one to see the
					question, click it to jump back to that point in the conversation.
				</p>
				<p>
					Tool calls stay collapsed to a name and a result, because the board is the real output:
					you can see what happened rather than read about it. Open one when a turn goes somewhere
					you did not follow, and it shows exactly what the operation was given.
				</p>
			</Section>

			<Section title="Watching it work">
				<p>
					While a turn is running, the agent has a cursor on the board. It moves to whatever it is
					touching and says what it is doing there, and the shapes involved are ringed: green while
					it makes something, red before it removes one, violet while it reads.
				</p>
				<CursorDemo />
				<p>
					This is the difference between “shapes changed by themselves” and watching someone work —
					and it is how you catch a turn heading somewhere you did not intend, early enough to stop
					it. Turn it off in <strong>Settings → Agents</strong> if you are recording the screen.
				</p>
			</Section>

			<Section title="Asking about a page or a skill">
				<p>
					The panel opens beside the pages in the sidebar too, such as{' '}
					<Jump to="practice" go={go}>
						Practice
					</Jump>{' '}
					and the{' '}
					<Jump to="library" go={go}>
						Library
					</Jump>
					. The agent is told which page, skill or book you have open, and the line above the box shows what it
					is told. A skill or a book open in a window has a ✦ button that opens the panel beside it.
				</p>
				<p>
					When the agent answers from your own books it links the page. The link opens that page over whatever
					you are looking at. The buttons beside <em>Copy reply</em> keep the answer as a note on a skill, or start a{' '}
					<Jump to="flashcards" go={go}>
						flashcard
					</Jump>{' '}
					from it.
				</p>
			</Section>

			<Section title="Changes that wait for you">
				<p>
					The agent cannot change a skill tree that is already there, or a skill’s test or drill, write
					flashcards, or say which page teaches a skill. It can propose it. <strong>The agent proposes 2 changes</strong> then appears in
					the panel, or over the board when the panel is closed. Press it to read each change in words, and
					accept or reject it. Until then nothing has changed. You can also open the list with ⌘K →{' '}
					<em>Changes from the agent</em>.
				</p>
				<p>
					Importing a changed syllabus is one proposal, however many trees it touches. A test or drill that
					the agent wrote without a source says <em>Not from a source</em>.
				</p>
				<p>
					When a tree has been rebuilt, ask the agent to clear up. It finds the entries, exercises and modules the old
					tree left behind and proposes which to delete, with how many of them you had ticked. It can also move your
					practice to a skill that came back under another name, so its XP isn’t lost.
				</p>
			</Section>

			<Section title="Agent skills">
				<p>
					An agent skill is a set of instructions for one kind of task: how you want your week summed up, how your
					flashcards should be worded. The agent sees the name of each one and when to use it, and opens the whole
					text when your request fits. The chat then says <em>Using</em> and the skill’s name.
				</p>
				<p>
					They are in <strong>Settings → Agents</strong>. Press <strong>New skill</strong> to write one, or open one
					to change it. You can also ask the agent to write it for you; what it writes waits for you to accept it.
					To choose one yourself, type <Keys keys={['/']} /> at the start of a message.
				</p>
				<p>
					Under <strong>Last used</strong> is each time an agent opened one, with the message it was for and, on the Mac
					you had it on, a way back to that chat. It means the agent read the skill, not that it did everything the
					skill says.
				</p>
				<p>
					<em>Skill trees</em> comes with Lifeboard and tells the agent how a skill tree is made. You can change that
					one too. Your version stays when Lifeboard brings a newer one, and the skill’s page says so, so you can read
					the new one and choose. <strong>Restore the original</strong> puts it back.
				</p>
				<Hint>A skill can’t give the agent anything it doesn’t have. It still can’t reach your files, and changes that wait for you still wait.</Hint>
			</Section>

			<Section title="YouTube videos">
				<p>
					The agent can work from YouTube videos in the Mac app. It reads what is said, with the times, and looks at
					stills of the seconds that matter. Ask it to fetch the videos of a syllabus and it gets them ready in the
					background, about four a minute. Each is kept on your Mac, so YouTube is asked for it once.
				</p>
				<p>
					It needs two free programs. Install them once, in Terminal, with <code>brew install yt-dlp ffmpeg</code>.
					If videos stop working one day, <code>brew upgrade yt-dlp</code> usually fixes it, because YouTube changes often.
				</p>
				<p>
					For a job with many videos the agent takes notes on each one and keeps them in your vault, so it can compare
					them all later and go on in a new chat. The picture of a video is downloaded only when the agent looks at
					it, and deleted twenty minutes after the last look.
				</p>
				<p>
					YouTube limits an address that asks for a lot. The agent then waits and goes on by itself. If you have
					Mullvad, it can go on through that instead, while everything else on your Mac keeps its own connection:
				</p>
				<ol>
					<li>
						On mullvad.net, log in, open <strong>WireGuard configuration</strong> and download a file for any server.
						It counts as one of your five devices, and it holds a private key, so don’t share it.
					</li>
					<li>
						Open the file in a text editor. Delete the line that starts with <code>DNS</code>, and change the
						AllowedIPs line to <code>AllowedIPs = 10.64.0.1/32, 10.124.0.0/16</code>. Only Mullvad’s own proxies then go
						through it.
					</li>
					<li>Import the file in the WireGuard app and press Activate.</li>
				</ol>
				<p>
					There is nothing to set in Lifeboard. It uses the tunnel only while your own address is limited, and changes
					to another Mullvad server when one is limited too. The Mullvad app works as well while it is connected, but it
					takes all of your Mac’s traffic.
				</p>
				<Hint>YouTube is stricter with VPN addresses, so sometimes it still has to wait.</Hint>
			</Section>

			<Section title="What it cannot do">
				<p>
					It has no shell and no access to your files. The only tools it is given are the board
					operations, the web and YouTube videos — everything else is refused, so leaving the panel open is not
					the same as leaving a terminal open. The same goes for all three agents, and Lifeboard won’t
					run a version of one that it can’t limit like this.
				</p>
				<p>
					You can narrow it further in <strong>Settings → Agents</strong>. Read-only withholds every
					operation that would change a board, which is the setting to use when you want it to
					answer questions about a board rather than edit one. It holds for an agent of your own as
					well.
				</p>
			</Section>

			<Section title="An agent of your own">
				<p>
					A coding agent you already use, such as Claude Code in a terminal, can work on your boards too. It
					connects through Lifeboard's MCP server. Start the server, then paste the token it prints into{' '}
					<strong>Settings → Agents</strong>. It gets the same operations as the panel's agent, and both can
					be connected at once.
				</p>
			</Section>

			<Section title="When it goes wrong">
				<p>
					A turn that names a node type the board does not have, or asks for an operation an
					extension provides while that extension is switched off, comes back as a refusal the agent
					can read and work around — it is told what is available rather than left guessing.
				</p>
				<p>
					If the agent stops halfway, the panel says so and starts it again within a second or two. The
					conversation is still there, so send another message to carry on. If it keeps stopping, the panel
					says why and has a button to try again.
				</p>
				<p>
					It should not spend turns working out what it can do. “Add a text node” is one action, not
					a look followed by an action: the types a board accepts are part of the tool description
					the agent is handed, so there is nothing to check first. If you see it surveying before a
					simple request, that is a gap in the tool descriptions rather than the model being careful.
				</p>
				<p>
					Images are fetched by the browser, so a host that does not allow that will fail. Direct
					file links from Wikimedia and most CDNs work; a link to the page an image sits on does
					not.
				</p>
				<p>
					What the agent can reach is exactly what the board offers, so{' '}
					<Jump to="properties" go={go}>properties</Jump> and{' '}
					<Jump to="relations" go={go}>relations</Jump> are worth reading first — they are the
					vocabulary it works in.
				</p>
			</Section>
		</>
	)
}
