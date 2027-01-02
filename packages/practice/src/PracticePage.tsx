import { useValue } from '@lifeboard/canvas'
import { Select, openWindow, type BoardPanelProps, type ExtensionPageProps } from '@lifeboard/node-kit'
import { RANKS, treesOf, useOnBoard, type OnBoard } from '@lifeboard/skill-tree'
import { ChevronDown, ChevronUp, History, Pencil, Play, Plus, Timer } from 'lucide-react'
import { useMemo, useState } from 'react'
import { checkDue, longAway, toCheck } from './assess'
import { sayDone } from './counting'
import { dayOf, daysBetween, sayAgo, sayDay } from './days'
import { EntryForm } from './EntryForm'
import { exerciseFor, stepOf } from './exercises'
import { startFree } from './free'
import { FieldSelect, IconButton, RankCounts, Remove, SetBefore, SkillMark, SkillPicker, SkillRow } from './parts'
import { leftLongest } from './plan'
import { AREA_RANKS, GRADE_NAMES, GRADES, sayCount, sayQuiz, sayTries, sayXp, type LogEntry, type LogItem, type SkillState } from './rules'
import { endPause, pauseNow } from './pauses'
import { forBoard, getSession, openSkill, REVIEW_WINDOW, SESSION_WINDOW, startAssessment, startCheckUp } from './session'
import { SkillPanel } from './SkillPanel'
import { areaOf, awayFrom, fields, isOpen, momentumNow, nodeName, rankedIn, recordOf, skillInfo, skillLabel, skillsInView, skillState, standingOfSkills, stoodLabel, today, treesToPractise, xpOf } from './skills'
import { editSettings, moveInList, practiceFields, practiceLog, putInList, settings, skillsIn } from './store'
import './practice.css'

const TABS = [
	['', 'Today'],
	['skills', 'Skills'],
	['log', 'Log'],
] as const

/** Practice's page: what you are working on, every skill with where it stands, and the log. */
export default function PracticePage({ path, onNavigate }: ExtensionPageProps) {
	return <Practice path={path} onNavigate={onNavigate} />
}

/** The same beside a board, for the skills on it alone. */
export function PracticePanel({ board, path, onNavigate }: BoardPanelProps) {
	return <Practice path={path} onNavigate={onNavigate} board={useOnBoard(board)} />
}

function Practice({ path, onNavigate, board }: Pick<ExtensionPageProps, 'path' | 'onNavigate'> & { board?: OnBoard }) {
	const roots = board?.roots ?? ''
	const none = useValue('lifeboard:practice-none', () => (roots ? skillsInView(roots) : fields()).length === 0, [roots])
	const [first = '', ...rest] = path.split('/')
	const skill = first === 'skill' ? decodeURIComponent(rest.join('/')) : ''
	return (
		<div className="lb-prac lb-prac-page">
			<header className="lb-prac-page__head">
				{!board && <h1 className="lb-sr-only">Practice</h1>}
				<nav aria-label="Practice">
					{TABS.map(([id, name]) => (
						<button key={id} type="button" aria-current={id === first ? 'page' : undefined} onClick={() => onNavigate(id)}>
							{name}
						</button>
					))}
				</nav>
				<span className="lb-prac-grow" />
				{!none && !board && <FieldSelect />}
				{!none && (
					<>
						<button type="button" className="lb-btn lb-btn--icon" onClick={startFree}>
							<Timer size={15} aria-hidden="true" /> Free practice
						</button>
						<button type="button" className="lb-btn lb-btn--icon" onClick={() => openWindow(REVIEW_WINDOW, forBoard(board))}>
							<History size={15} aria-hidden="true" /> Review
						</button>
						<button type="button" className="lb-btn lb-btn--primary lb-btn--icon" onClick={() => openWindow(SESSION_WINDOW, forBoard(board))}>
							<Play size={15} aria-hidden="true" /> <SessionLabel />
						</button>
					</>
				)}
			</header>
			<div className="lb-prac-page__body">
				{first === 'log' ? <Log add={rest[0] === 'add'} roots={roots} /> : skill ? <SkillPanel key={skill} nodeId={skill} /> : none ? <ChooseTree roots={roots} /> : first === 'skills' ? <Skills roots={roots} setting={rest[0] === 'before'} onNavigate={onNavigate} /> : <Today roots={roots} onNavigate={onNavigate} />}
			</div>
		</div>
	)
}

const SessionLabel = () => <>{useValue('lifeboard:practice-has-session', () => !!getSession(), []) ? 'Back to the session' : 'Practise'}</>

/** Before anything is practised: which tree. At a board, one of its own. */
export function ChooseTree({ roots = '' }: { roots?: string }) {
	const trees = useValue('lifeboard:practice-trees', () => treesToPractise().filter((t) => !roots || treesOf(roots).includes(t.id)), [roots])
	return (
		<section className="lb-prac-choose">
			<h2>{roots && trees.length === 1 ? 'Practise This Tree' : 'Choose a Tree to Practise'}</h2>
			<p>Practice keeps a log for a skill tree and works out from it which skills are yours and which are fading. Your tree stays as it is.</p>
			{trees.map((tree) => (
				<button key={tree.id} type="button" className="lb-prac-choose__tree" onClick={() => practiceFields.put({ id: tree.id, at: Date.now() })}>
					<b>{tree.name}</b>
					<span>
						{tree.skills} {tree.skills === 1 ? 'skill' : 'skills'}
					</span>
				</button>
			))}
			{!trees.length && (
				<p className="lb-prac-empty">
					No tree has skills to practise yet. Practice uses the nodes that ask for something done by hand (<code>- manual:</code>). Make a tree in <a href="#/settings/extensions/lifeboard.skill-tree">Settings › Skill trees</a>, or import a syllabus that has one.
				</p>
			)}
		</section>
	)
}

/* --------------------------------------------------------------------------------------------- today */

function Today({ roots, onNavigate }: { roots: string; onNavigate: (path: string) => void }) {
	const { working, queue, recent } = useValue(
		'lifeboard:practice-today',
		() => {
			const here = new Set(skillsInView(roots).map((s) => s.nodeId))
			const mine = (id: string) => here.has(id)
			return { working: skillsIn('working').filter(mine), queue: skillsIn('queue').filter(mine), recent: newestFirst(practiceLog.all().filter((e) => !roots || aboutSome(e, here))).slice(0, 5) }
		},
		[roots]
	)
	const pause = useValue('lifeboard:practice-pause', pauseNow, [])
	return (
		<div className="lb-prac-today">
			<div>
				{pause && (
					<p className="lb-prac-paused">
						On holiday since {sayDay(pause.from, today()).replace(/^(Today|Yesterday)$/, (d) => d.toLowerCase())}. Nothing fades.{' '}
						<button type="button" className="lb-prac-link" onClick={endPause}>
							I’m back
						</button>
					</p>
				)}
				<Offer roots={roots} />
				<ListPart roots={roots} which="working" ids={working} title="Working On" empty="Add the two or three skills you are learning now. They make a routine of their own." />
				<ListPart roots={roots} which="queue" ids={queue} title="Queue" empty="What you want to learn after those." />
				<Momentum />
			</div>
			<section>
				<div className="lb-prac-title">
					<h2>Lately</h2>
					<button type="button" className="lb-prac-link" onClick={() => onNavigate('log')}>
						Open the log
					</button>
				</div>
				{recent.length ? <Entries entries={recent} /> : <p className="lb-prac-empty">Nothing logged yet.</p>}
			</section>
		</div>
	)
}

/** Something to find out after a while away: what is left of a whole area, or the monthly check-up. Put off, neither asks again for a month. */
function Offer({ roots }: { roots: string }) {
	const { areas, check } = useValue(
		'lifeboard:practice-offer',
		() => {
			if (!checkDue()) return { areas: [], check: [] }
			const skills = skillsInView(roots)
			const areas = [...new Set(skills.map((s) => areaOf(s.nodeId)))].flatMap((area) => {
				const away = longAway(area)
				return away ? [{ area, away }] : []
			})
			return { areas, check: areas.length ? [] : toCheck(leftLongest(skills)) }
		},
		[roots]
	)
	if (!areas.length && !check.length) return null
	return (
		<section className="lb-prac-offer">
			<h2>{areas.length ? 'Find Out What Is Left' : 'Monthly Check-Up'}</h2>
			<p>
				{areas.length
					? 'An assessment tests your highest skills in an area and suggests which ones to move down. You decide.'
					: `One set each of ${check.length === 1 ? 'the skill' : `the ${check.length} skills`} you left longest. The ones that still hold fade slower from now on.`}
			</p>
			{areas.slice(0, 4).map(({ area, away }) => (
				<div key={area} className="lb-prac-offer__row">
					<b>{nodeName(area)}</b>
					<span className="lb-prac-dim">{sayAgo(away)}</span>
					<button type="button" className="lb-btn" onClick={() => startAssessment(area)}>
						Assess
					</button>
				</div>
			))}
			<div className="lb-prac-actions">
				{check.length > 0 && (
					<button type="button" className="lb-btn lb-btn--primary" onClick={() => startCheckUp(check)}>
						Start the check-up
					</button>
				)}
				<button type="button" className="lb-btn lb-btn--ghost" onClick={() => editSettings({ checked: dayOf() })}>
					Not now
				</button>
			</div>
		</section>
	)
}

/** What practising day after day has built up. */
function Momentum() {
	const { steps, rules } = useValue('lifeboard:practice-momentum-line', () => ({ steps: momentumNow(), rules: settings().rules }), [])
	if (!steps) return null
	return (
		<section>
			<h2>Momentum</h2>
			<p className="lb-prac-dim">
				+{Math.round(steps * rules.step * 100)}% XP on every set{steps < rules.steps ? '. Each day you practise adds a step' : ', the most it can be'}. A day off changes nothing, and each day after that takes a step off.
			</p>
		</section>
	)
}

function ListPart({ roots, which, ids, title, empty }: { roots: string; which: 'working' | 'queue'; ids: readonly string[]; title: string; empty: string }) {
	return (
		<section>
			<h2>{title}</h2>
			{!ids.length && <p className="lb-prac-empty">{empty}</p>}
			{ids.map((id, at) => (
				<ListRow key={id} nodeId={id} first={at === 0} last={at === ids.length - 1} />
			))}
			<SkillPicker label={which === 'working' ? 'Add a skill to work on' : 'Add a skill to the queue'} roots={roots} skip={ids} onPick={(id) => putInList(id, which)} />
		</section>
	)
}

function ListRow({ nodeId, first, last }: { nodeId: string; first: boolean; last: boolean }) {
	return (
		<SkillRow nodeId={nodeId}>
			<IconButton label="Move up" disabled={first} onClick={() => moveInList(nodeId, -1)}>
				<ChevronUp size={15} aria-hidden="true" />
			</IconButton>
			<IconButton label="Move down" disabled={last} onClick={() => moveInList(nodeId, 1)}>
				<ChevronDown size={15} aria-hidden="true" />
			</IconButton>
			<Remove label="Take off this list" onClick={() => putInList(nodeId, '')} />
		</SkillRow>
	)
}

/* -------------------------------------------------------------------------------------------- skills */

const FILTERS: readonly (readonly [string, string, readonly SkillState[]])[] = [
	['all', 'Everything', []],
	['reach', 'In reach', ['available']],
	['learning', 'Begun', ['learning']],
	['open', 'Bronze and above', ['unlocked']],
	['locked', 'Locked', ['locked']],
]

const ORDERS = { tree: 'In tree order', high: 'Highest first', low: 'Lowest first', long: 'Left longest' } as const

function inOrder(ids: readonly string[], order: keyof typeof ORDERS): readonly string[] {
	if (order === 'tree') return ids
	const by = order === 'long' ? (id: string) => -(awayFrom(id) ?? -1) : order === 'high' ? (id: string) => -xpOf(id) : xpOf
	return ids.map((id) => ({ id, at: by(id) })).sort((a, b) => a.at - b.at).map(({ id }) => id)
}

function Skills({ roots, setting, onNavigate }: { roots: string; setting: boolean; onNavigate: (path: string) => void }) {
	const [query, setQuery] = useState('')
	const [filter, setFilter] = useState('all')
	const [order, setOrder] = useState<keyof typeof ORDERS>('tree')
	const groups = useValue(
		'lifeboard:practice-skills',
		() => {
			const states = FILTERS.find(([id]) => id === filter)![2]
			const want = query.trim().toLowerCase()
			const out = new Map<string, string[]>()
			for (const skill of skillsInView(roots)) {
				if (want && !skill.name.toLowerCase().includes(want)) continue
				const state = skillState(skill.nodeId)
				if (states.length && !states.includes(state)) continue
				const area = areaOf(skill.nodeId)
				out.set(area, [...(out.get(area) ?? []), skill.nodeId])
			}
			return [...out].map(([area, ids]) => ({ area, ids: inOrder(ids, order) }))
		},
		[query, filter, order, roots]
	)
	const narrowed = !!query.trim() || filter !== 'all'
	return (
		<div className="lb-prac-skills">
			<div className="lb-prac-actions">
				<input type="search" aria-label="Find a skill" placeholder="Find a skill" value={query} onChange={(e) => setQuery(e.target.value)} />
				<Select className="lb-prac-field" aria-label="Which skills" value={filter} onChange={(value) => setFilter(value)}>
					{FILTERS.map(([id, name]) => (
						<option key={id} value={id}>
							{name}
						</option>
					))}
				</Select>
				<Select className="lb-prac-field" aria-label="Sort by" value={order} onChange={(value) => value in ORDERS && setOrder(value as keyof typeof ORDERS)}>
					{Object.entries(ORDERS).map(([id, name]) => (
						<option key={id} value={id}>
							{name}
						</option>
					))}
				</Select>
				<span className="lb-prac-grow" />
				<button type="button" className={`lb-btn${setting ? ' lb-btn--primary' : ''}`} onClick={() => onNavigate(setting ? 'skills' : 'skills/before')}>
					{setting ? 'Done' : 'Set what you know'}
				</button>
			</div>
			{setting && <p className="lb-prac-dim">Set how far each skill already is. The log keeps it as learnt before today. Change the day there if you learnt them a while ago, and they fade from then.</p>}
			{groups.map(({ area, ids }) => (
				// Drawn once it is opened: a tree can hold a thousand skills.
				<Area key={`${area}-${narrowed}`} area={area} open={narrowed || groups.length === 1} ids={ids} setting={setting} />
			))}
			{!groups.length && <p className="lb-prac-empty">No skill fits that.</p>}
		</div>
	)
}

function Area({ area, open: start, ids, setting }: { area: string; open: boolean; ids: readonly string[]; setting: boolean }) {
	const [open, setOpen] = useState(start)
	const { name, standing, count } = useValue('lifeboard:practice-area', () => ({ name: nodeName(area), standing: rankedIn(area).length ? standingOfSkills(rankedIn(area)) : null, count: `${ids.filter(isOpen).length} of ${ids.length}` }), [area, ids])
	return (
		<section className="lb-prac-area">
			<button type="button" className="lb-prac-area__head" aria-expanded={open} onClick={() => setOpen(!open)}>
				<ChevronDown size={16} aria-hidden="true" />
				<h2>{name}</h2>
				{standing && (
					<span className="lb-prac-area__rank">
						{AREA_RANKS[standing.rank]}, {Math.round(standing.score)} of 100
					</span>
				)}
				<span className="lb-prac-dim">{count} unlocked</span>
			</button>
			{open && (
				<div className="lb-prac-area__skills">
					{standing && <RankCounts counts={standing.counts} />}
					{ids.map((id) => (
						<SkillRow key={id} nodeId={id} note={<RankAndXp nodeId={id} />}>
							{setting && <SetBefore nodeId={id} />}
						</SkillRow>
					))}
				</div>
			)}
		</section>
	)
}

const RankAndXp = ({ nodeId }: { nodeId: string }) => (
	<>{useValue('lifeboard:practice-rank-xp', () => (skillInfo(nodeId)?.type === 'physical' && recordOf(nodeId)?.xp ? `${skillLabel(nodeId)}, ${sayXp(xpOf(nodeId))}` : skillLabel(nodeId)), [nodeId])}</>
)

/* ----------------------------------------------------------------------------------------------- log */

/** Practice of any of these skills, or a note that names none, which is anyone's. */
const aboutSome = ({ items }: LogEntry, skills: ReadonlySet<string>): boolean => !items.length || items.some((i) => skills.has(i.nodeId))

const newestFirst = (entries: readonly LogEntry[]) => [...entries].sort((a, b) => (a.day === b.day ? b.at - a.at : a.day < b.day ? 1 : -1))

const WEEKS = 6

function Log({ add, roots }: { add: boolean; roots: string }) {
	const [skill, setSkill] = useState('')
	const [adding, setAdding] = useState(add)
	const [gone, setGone] = useState<LogEntry | null>(null)
	const [shown, setShown] = useState(100)
	const entries = useValue(
		'lifeboard:practice-log',
		() => {
			const here = roots && !skill ? new Set(skillsInView(roots).map((s) => s.nodeId)) : null
			return newestFirst(practiceLog.all().filter((e) => (skill ? e.items.some((i) => i.nodeId === skill) : !here || aboutSome(e, here))))
		},
		[skill, roots]
	)
	return (
		<div className="lb-prac-log">
			<div className="lb-prac-actions">
				{skill ? (
					<span className="lb-prac-chosen">
						<SkillMark nodeId={skill} size={20} /> {nodeName(skill)} <Remove label="Show every skill" onClick={() => setSkill('')} />
					</span>
				) : (
					<SkillPicker label="Filter by skill" roots={roots} onPick={setSkill} />
				)}
				<span className="lb-prac-grow" />
				<button type="button" className="lb-btn lb-btn--icon" onClick={() => setAdding(true)}>
					<Plus size={15} aria-hidden="true" /> Add practice
				</button>
			</div>
			<Strip entries={entries} />
			{adding && <EntryForm onDone={() => setAdding(false)} />}
			{gone && (
				<p className="lb-prac-undo" role="status">
					Entry deleted.{' '}
					<button
						type="button"
						className="lb-prac-link"
						onClick={() => {
							practiceLog.put(gone)
							setGone(null)
						}}
					>
						Put it back
					</button>
				</p>
			)}
			<Entries entries={entries.slice(0, shown)} onDelete={setGone} />
			{entries.length > shown && (
				<button type="button" className="lb-btn" onClick={() => setShown(shown + 100)}>
					Show older
				</button>
			)}
			{!entries.length && !adding && <p className="lb-prac-empty">{skill ? `No practice logged for ${nodeName(skill)}.` : 'No practice logged yet.'}</p>}
		</div>
	)
}

/** Minutes on each day of the last six weeks. */
function Strip({ entries }: { entries: readonly LogEntry[] }) {
	const now = useValue('lifeboard:practice-now', today, [])
	const minutes = useMemo(() => {
		const out = Array<number>(WEEKS * 7).fill(0)
		for (const e of entries) {
			const ago = daysBetween(e.day, now)
			if (ago >= 0 && ago < out.length) out[ago]! += e.minutes
		}
		return out.reverse()
	}, [entries, now])
	const top = Math.max(60, ...minutes)
	return (
		<div className="lb-prac-strip" role="img" aria-label={`Minutes practised on each day of the last ${WEEKS} weeks: ${minutes.reduce((a, b) => a + b, 0)} in all`}>
			{minutes.map((m, i) => {
				const date = new Date(Date.parse(`${now}T12:00`) - (minutes.length - 1 - i) * 864e5)
				return (
					<span key={i} title={`${sayDay(dayOf(date), now)}${m ? `, ${m} min` : ''}`}>
						<i style={{ height: m ? `${Math.max(8, (m / top) * 100)}%` : 0 }} />
						{date.getDay() === 1 && <em>{date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</em>}
					</span>
				)
			})}
		</div>
	)
}

function Entries({ entries, onDelete }: { entries: readonly LogEntry[]; onDelete?: (entry: LogEntry) => void }) {
	const now = useValue('lifeboard:practice-now', today, [])
	const [editing, setEditing] = useState('')
	return (
		<ol className="lb-prac-entries">
			{entries.map((entry, i) => (
				<li key={entry.id}>
					{entries[i - 1]?.day !== entry.day && <h3>{sayDay(entry.day, now)}</h3>}
					{editing === entry.id ? (
						<EntryForm
							over={entry}
							onDone={() => setEditing('')}
							onDelete={() => {
								practiceLog.remove(entry.id)
								setEditing('')
								onDelete?.(entry)
							}}
						/>
					) : (
						<div className="lb-prac-entry">
							<span className="lb-prac-entry__min">
								{entry.minutes > 0 && (
									<>
										<b>{entry.minutes}</b> min
									</>
								)}
							</span>
							<div>
								<small className="lb-prac-dim">
									{entry.kind === 'session' ? 'Session' : entryName(entry)}
									{entry.by === 'claude' ? ', written down by the agent' : ''}
								</small>
								{entry.items.map((item, n) =>
									// A skill's sets are one line.
									item.kind === 'set' && entry.items.findIndex((i) => i.kind === 'set' && i.nodeId === item.nodeId) < n ? null : <EntryItem key={n} item={item} entry={entry} />
								)}
								{entry.note && <p>{entry.note}</p>}
							</div>
							{onDelete && (
								<IconButton label="Edit this entry" onClick={() => setEditing(entry.id)}>
									<Pencil size={14} aria-hidden="true" />
								</IconButton>
							)}
						</div>
					)}
				</li>
			))}
		</ol>
	)
}

/** What an entry was, by what is in it. */
function entryName({ items }: LogEntry): string {
	const only = (...kinds: LogItem['kind'][]) => items.length > 0 && items.every((i) => kinds.includes(i.kind))
	return only('read') ? 'Reading' : only('quiz') ? 'Quiz' : only('cards', 'recall') ? 'Flashcards' : only('before') ? 'Learnt before' : 'Free practice'
}

/** A skill's sets in an entry: how many of each answer, and what they came to. */
function saySets(entry: LogEntry, nodeId: string): string {
	const sets = entry.items.filter((i) => i.kind === 'set' && i.nodeId === nodeId)
	const counted = sets.filter((i) => i.count)
	const said = [
		...counted.map((i) => [sayDone(i, exerciseFor({ ...stepOf(nodeId), exercise: i.exercise ?? '' }), sayCount), ...(i.warmup ? ['warm-up'] : i.grade === 'effortless' ? ['effortless'] : [])].join(' ')),
		...[...GRADES].reverse().flatMap((grade) => {
			const n = sets.filter((i) => i.grade === grade && !i.count).length
			return n ? [n > 1 ? `${GRADE_NAMES[grade]} × ${n}` : GRADE_NAMES[grade]] : []
		}),
	]
	const earned = (recordOf(nodeId)?.sets ?? []).filter((r) => r.entryId === entry.id).reduce((sum, r) => sum + r.to - r.from, 0)
	return `${said.join(', ')}, +${sayXp(earned)}`
}

function EntryItem({ item, entry }: { item: LogItem; entry: LogEntry }) {
	const said = useValue(
		'lifeboard:practice-entry-item',
		() => {
			switch (item.kind) {
				case 'set':
					return saySets(entry, item.nodeId)
				case 'moved':
					return `moved to ${RANKS[item.to ?? 1]}`
				case 'work':
					return 'drill'
				case 'recall':
					return item.how === 'shaky' ? 'from memory, not quite' : 'from memory'
				case 'tier':
					return 'tier test'
				case 'read':
					return 'read'
				case 'before':
					return stoodLabel(item.nodeId, item.stood ?? 'unlocked').toLowerCase()
				case 'cards':
					return item.how === 'shaky' ? 'cards, not all of them' : 'cards'
				case 'quiz': {
					const quiz = recordOf(item.nodeId)?.quizzes.find((q) => q.entryId === entry.id)
					return quiz ? `quiz, ${sayQuiz(quiz)}` : 'quiz'
				}
				case 'free':
					return item.how === 'shaky' ? 'used it, shaky' : 'used it'
				default:
					return sayTries(item.tries)
			}
		},
		[item, entry]
	)
	const name = nodeName(item.nodeId)
	return (
		<button type="button" className="lb-prac-entry__skill" onClick={() => openSkill(item.nodeId)}>
			{name === item.nodeId ? item.name || name : name} <small>{said}</small>
		</button>
	)
}
