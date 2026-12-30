import {
	Bot,
	BookOpen,
	Compass,
	Dices,
	GraduationCap,
	Keyboard,
	Network,
	NotepadText,
	Sigma,
	Spline,
	Table,
	Tags,
	Server,
	Smartphone,
	Monitor,
	Archive,
	Rss,
	Shuffle,
	ListOrdered,
	Inbox,
	ListFilter,
	CalendarDays,
	LayoutDashboard,
	Dumbbell,
	Library as LibraryIcon,
	GalleryHorizontalEnd,
	Hexagon,
	Presentation,
	UserRound,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { SectionProps } from './kit'
import { Agent } from './sections/Agent'
import { Asking } from './sections/Asking'
import { Books } from './sections/Books'
import { Daily } from './sections/Daily'
import { Desktop } from './sections/Desktop'
import { Dice } from './sections/Dice'
import { Embeds } from './sections/Embeds'
import { Feeds } from './sections/Feeds'
import { Flashcards } from './sections/Flashcards'
import { NewField } from './sections/NewField'
import { Notes } from './sections/Notes'
import { Learning } from './sections/Learning'
import { Library } from './sections/Library'
import { Overview } from './sections/Overview'
import { Phone } from './sections/Phone'
import { Character } from './sections/Character'
import { Practice } from './sections/Practice'
import { Properties } from './sections/Properties'
import { Randomizer } from './sections/Randomizer'
import { RankingTiers } from './sections/RankingTiers'
import { Backlog } from './sections/Backlog'
import { Lists } from './sections/Lists'
import { Relations } from './sections/Relations'
import { Server as ServerSection } from './sections/Server'
import { Shortcuts } from './sections/Shortcuts'
import { SkillTrees } from './sections/SkillTrees'
import { StudyBoards } from './sections/StudyBoards'
import { Syllabus } from './sections/Syllabus'
import { Views } from './sections/Views'
import { Zettelkasten } from './sections/Zettelkasten'

/**
 * The help page's contents, and the only place that decides what the inner sidebar says.
 *
 * Grouped rather than flat because the groups carry information a flat list can't: **Core ideas** are
 * the app itself and are true of every board, while an **Extension** is one node type you may never
 * place. Someone who has not understood properties cannot get anything out of the Tables page, and the
 * order says so.
 *
 * `id` is also the URL (`#/help/properties`), so it is part of the app's surface: rename one and old
 * links land on the overview rather than on nothing.
 */
export interface HelpSection {
	id: string
	/** The sidebar entry. */
	label: string
	/** The page heading — longer than the label, which has a rail's width to live in. */
	title: string
	/** The paragraph under the heading: what this page is for, before any detail. */
	lede: string
	group: (typeof HELP_GROUPS)[number]
	icon: ReactNode
	Component: (props: SectionProps) => ReactNode
}

export const HELP_GROUPS = ['Start here', 'Core ideas', 'Extensions', 'Reference'] as const

export const HELP_SECTIONS: HelpSection[] = [
	{
		id: 'overview',
		label: 'Overview',
		title: 'What this is',
		lede: 'An endless canvas where the shapes carry data. Notes, stickies, photos and drawings share one sheet of paper — and any of them can hold a price, a date or a rating, be joined to another by an arrow, and be counted without being copied anywhere.',
		group: 'Start here',
		icon: <Compass size={15} />,
		Component: Overview,
	},
	{
		id: 'desktop',
		label: 'On a Mac',
		title: 'The Mac app',
		lede: 'Lifeboard in a window of its own, with your own Claude Code, Codex or OpenCode in the agent panel.',
		group: 'Start here',
		icon: <Monitor size={15} />,
		Component: Desktop,
	},
	{
		id: 'phone',
		label: 'On a phone',
		title: 'On a phone',
		lede: 'A small screen and a thumb: boards open in Hand, so reading one never changes it, and the dock and the menus are laid out to be reached with one hand.',
		group: 'Start here',
		icon: <Smartphone size={15} />,
		Component: Phone,
	},
	{
		id: 'properties',
		label: 'Properties',
		title: 'Properties',
		lede: 'The one idea everything else is built on: a property is defined once for the board, and then any shape at all can carry a value for it. This is the long page — the rest are shorter.',
		group: 'Core ideas',
		icon: <Tags size={15} />,
		Component: Properties,
	},
	{
		id: 'relations',
		label: 'Arrows & relations',
		title: 'Arrows are relations',
		lede: 'An arrow with both ends snapped to a shape stops being a drawing and becomes something the board can follow, count and read data off.',
		group: 'Core ideas',
		icon: <Spline size={15} />,
		Component: Relations,
	},
	{
		id: 'embeds',
		label: 'Boards in boards',
		title: 'Boards inside boards',
		lede: 'Put one board inside another as a box you can resize, drawn live, and work on it in place without leaving the board you are on. One board per activity, and one board that shows them all.',
		group: 'Core ideas',
		icon: <LayoutDashboard size={15} />,
		Component: Embeds,
	},
	{
		id: 'asking',
		label: 'Asking the board',
		title: 'Asking the board',
		lede: 'Two ways to get a live number back without leaving the canvas: inside a sentence, and hung on any shape you like. Both are the same engine.',
		group: 'Core ideas',
		icon: <Sigma size={15} />,
		Component: Asking,
	},
	{
		id: 'agent',
		label: 'The agent panel',
		title: 'Asking an agent',
		lede: 'A panel down the right-hand side with an agent that works on the board you are looking at. It can research something and put what it finds on the canvas — and everything it does is a normal undo step.',
		group: 'Core ideas',
		icon: <Bot size={15} />,
		Component: Agent,
	},
	{
		id: 'server',
		label: 'Your server',
		title: 'Boards on your server',
		lede: 'Run Lifeboard on your own server and your boards open from any browser, kept in step live. Without one, everything stays in this browser, as before.',
		group: 'Core ideas',
		icon: <Server size={15} />,
		Component: ServerSection,
	},
	{
		id: 'daily',
		label: 'The journal',
		title: 'A notebook for your quests, your days and your reviews',
		lede: 'An open notebook with bookmarks. Quests keeps track of things that don’t fit a syllabus or a skill tree. Each day has two pages built from widgets, each week and month has a review written from them, and any empty paper can be written on, drawn on or have a picture taped to it.',
		group: 'Core ideas',
		icon: <CalendarDays size={15} />,
		Component: Daily,
	},
	{
		id: 'notes',
		label: 'Notes (Markdown)',
		title: 'Notes are markdown',
		lede: 'The note is one of the node types the canvas has been extended with. Its content is a markdown string — that is the whole design, and everything below follows from it.',
		group: 'Extensions',
		icon: <NotepadText size={15} />,
		Component: Notes,
	},
	{
		// The id is the URL (`#/help/tables`), so it stays what it has always been even though the thing
		// it names has grown past tables — a link someone bookmarked is not ours to break.
		id: 'tables',
		label: 'Tables & views',
		title: 'Views of the board',
		lede: 'One card, four ways to answer the same question: a table, one big number, a kanban or a calendar. The last two arrange the real cards on your board rather than describing them.',
		group: 'Extensions',
		icon: <Table size={15} />,
		Component: Views,
	},
	{
		id: 'books',
		label: 'Books',
		title: 'Books on the board',
		lede: 'Drop a PDF or an EPUB and it becomes a card you can read full-screen — and every passage you take out of it lands beside it as a quote, still pointing at the page it came from.',
		group: 'Extensions',
		icon: <BookOpen size={15} />,
		Component: Books,
	},
	{
		id: 'dice',
		label: 'Dice',
		title: 'Dice on the board',
		lede: 'A tray of dice down the edge of the canvas. Click to pick some up — the cursor shows what you are holding — then click the board to throw them where you dropped them. Nothing is written down; a roll is a moment.',
		group: 'Extensions',
		icon: <Dices size={15} />,
		Component: Dice,
	},
	{
		id: 'syllabus',
		label: 'Syllabus',
		title: 'Syllabus items and tracks',
		lede: 'Ordered lists of things to read, watch and make, ticked off one at a time. Every tick files a note beside the item, and with skill trees on, what you write up lights the tree.',
		group: 'Extensions',
		icon: <GraduationCap size={15} />,
		Component: Syllabus,
	},
	{
		id: 'skill-trees',
		label: 'Skill trees',
		title: 'Skill trees',
		lede: 'Constellations of skill nodes that light up as you meet what each one asks for. A tree lives in your vault, and any board shows a view of it.',
		group: 'Extensions',
		icon: <Network size={15} />,
		Component: SkillTrees,
	},
	{
		id: 'learning',
		label: 'Learning',
		title: 'Learning, beside a board',
		lede: 'Practice, sources and flashcards for the skill trees on one board, in a panel at its side, and all of them together on their own pages.',
		group: 'Extensions',
		icon: <GraduationCap size={15} />,
		Component: Learning,
	},
	{
		id: 'practice',
		label: 'Practice',
		title: 'Practise the skills on your trees',
		lede: 'Graded and counted sets, timed sessions and one log for the skills on a skill tree, with your notes and recordings beside each one.',
		group: 'Extensions',
		icon: <Dumbbell size={15} />,
		Component: Practice,
	},
	{
		id: 'character',
		label: 'Character',
		title: 'Where you stand, as a character sheet',
		lede: 'Each area of your life as a letter from E to SSS, worked out from your results and your skill trees.',
		group: 'Extensions',
		icon: <UserRound size={15} />,
		Component: Character,
	},
	{
		id: 'library',
		label: 'Library',
		title: 'Books, videos and articles, open where a skill is taught',
		lede: 'Keep what you learn from in one place, and open each source at the pages or seconds that teach a skill.',
		group: 'Extensions',
		icon: <LibraryIcon size={15} />,
		Component: Library,
	},
	{
		id: 'flashcards',
		label: 'Flashcards',
		title: 'Flashcards and quizzes',
		lede: 'Questions about the skills you practise. You write the answer, and it is checked against the source idea by idea.',
		group: 'Extensions',
		icon: <GalleryHorizontalEnd size={15} />,
		Component: Flashcards,
	},
	{
		id: 'new-field',
		label: 'New Field',
		title: 'A skill tree for a new field',
		lede: 'Choose the books, videos and articles you will learn from. The agent drafts a tree from them, and you approve it an area at a time.',
		group: 'Extensions',
		icon: <Hexagon size={15} />,
		Component: NewField,
	},
	{
		id: 'study-boards',
		label: 'Slides and Mind Maps',
		title: 'Slides and mind maps',
		lede: 'Boards that show what your sources say: frames you can present as slides, and topics that branch from the middle and fold.',
		group: 'Extensions',
		icon: <Presentation size={15} />,
		Component: StudyBoards,
	},
	{
		id: 'zettelkasten',
		label: 'Zettelkasten',
		title: 'A Zettelkasten box',
		lede: 'Notes on index cards, in the order you put them. Each note takes its number from where it goes, 25a behind 25, and you read the box by flipping through it.',
		group: 'Extensions',
		icon: <Archive size={15} />,
		Component: Zettelkasten,
	},
	{
		id: 'feeds',
		label: 'Feeds',
		title: 'Feeds',
		lede: 'YouTube channels and RSS feeds in one newest-first card, filed under categories you make, so you can see everything or only one topic.',
		group: 'Extensions',
		icon: <Rss size={15} />,
		Component: Feeds,
	},
	{
		id: 'randomizer',
		label: 'Randomizer',
		title: 'A randomizer',
		lede: 'A card that picks something at random from whatever you give it: a list you type, or the videos in one of your feeds. Press Shuffle and the cover flips like a departure board until it lands on one; stamp what you have heard, seen or read, and it leaves the shuffle.',
		group: 'Extensions',
		icon: <Shuffle size={15} />,
		Component: Randomizer,
	},
	{
		id: 'ranking-tiers',
		label: 'Ranking Tiers',
		title: 'Ranking tiers',
		lede: 'Sort anything into tiers you name: the albums you liked into how often to hear them, books from S to F. Turn on weighted shuffle and a randomizer draws from it by the tiers’ weights.',
		group: 'Extensions',
		icon: <ListOrdered size={15} />,
		Component: RankingTiers,
	},
	{
		id: 'backlog',
		label: 'Backlog',
		title: 'A backlog',
		lede: 'One card for everything you mean to get to: typed in, dragged from other cards, or a whole syllabus track dropped on it. A randomizer can pick from it.',
		group: 'Extensions',
		icon: <Inbox size={15} />,
		Component: Backlog,
	},
	{
		id: 'lists',
		label: 'Lists',
		title: 'Lists',
		lede: 'What there is to choose from: every console, computer and arcade game, or a list of your own. Filter it, then send it to a backlog or a randomizer.',
		group: 'Extensions',
		icon: <ListFilter size={15} />,
		Component: Lists,
	},
	{
		id: 'shortcuts',
		label: 'Keyboard shortcuts',
		title: 'Keyboard shortcuts',
		lede: 'Every key the app binds, in one place.',
		group: 'Reference',
		icon: <Keyboard size={15} />,
		Component: Shortcuts,
	},
]

/** The section a route names, falling back to the overview for an unknown or missing id. */
export function sectionFor(id: string | undefined): HelpSection {
	return HELP_SECTIONS.find((s) => s.id === id) ?? HELP_SECTIONS[0]!
}
