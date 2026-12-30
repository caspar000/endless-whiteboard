/**
 * The attributes and views the app comes with. What the user changes is saved over them (`store.ts`), so a
 * new measure here reaches everyone who hasn't chosen their own.
 */

export interface Part {
	id: string
	name: string
	measures: readonly string[]
}

export interface AttributeShape {
	name: string
	about: string
	/** The measures whose results count, in the order they are offered. */
	measures: readonly string[]
	/** What it is made of. Its score is their average, and `measures` is empty. */
	parts: readonly Part[]
}

const one = (id: string, name: string, about: string, measures: readonly string[] = [], parts: readonly Part[] = []) => [id, { name, about, measures, parts }] as const

export const ATTRIBUTES: ReadonlyMap<string, AttributeShape> = new Map([
	one('strength', 'Muscular strength', 'How much force your muscles can make once.', [], [
		{ id: 'chest', name: 'Chest', measures: ['bench-press', 'dip'] },
		{ id: 'back', name: 'Back', measures: ['barbell-row', 'pull-up'] },
		{ id: 'shoulders', name: 'Shoulders', measures: ['overhead-press'] },
		{ id: 'arms', name: 'Arms', measures: ['barbell-curl'] },
		{ id: 'core', name: 'Core', measures: [] },
		{ id: 'legs', name: 'Legs', measures: ['back-squat', 'deadlift'] },
	]),
	one('endurance', 'Muscular endurance', 'How long your muscles keep working.', ['push-up-reps', 'pull-up-reps', 'dip-reps', 'sit-up-reps']),
	one('cardio', 'Cardio', 'How long and how fast your heart and lungs keep you going.', ['run-5k', 'run-mile', 'run-10k', 'run-half', 'run-marathon', 'vo2max']),
	one('power', 'Power', 'Force made quickly: jumping, throwing, swinging.', ['vertical-jump']),
	one('speed', 'Speed', 'How fast you move at your fastest.', ['sprint-100m']),
	one('flexibility', 'Flexibility', 'How far your joints go, with control.'),
	one('agility', 'Agility', 'Changing direction quickly without losing your footing.'),
	one('balance', 'Balance', 'Staying steady, still or moving.'),
	one('coordination', 'Coordination', 'Making hands, feet and eyes work together.'),
	one('reaction', 'Reaction time', 'How soon you act on what you see or hear.', ['reaction-time', 'reaction-percentile']),
	one('body', 'Body composition', 'Your body fat, and your muscle for your height.', [], [
		{ id: 'fat', name: 'Body fat', measures: ['body-fat'] },
		{ id: 'muscle', name: 'Muscle for your height', measures: ['muscle-mass'] },
	]),
	one('focus', 'Focus', 'Keeping your attention where you put it.'),
	one('visualization', 'Visualization', 'Seeing things clearly in your mind and working with them there.'),
	one('knowledge', 'Knowledge', 'What you know and can explain.'),
	one('reasoning', 'Reasoning', 'Drawing sound conclusions, and noticing unsound ones.'),
	one('strategy', 'Strategy', 'Planning ahead against someone who does the same.', ['chess-fide', 'chess-online']),
	one('languages', 'Languages', 'The languages you use, and how well.', ['language']),
	one('creativity', 'Creativity', 'Making things that weren’t there before.'),
])

export interface Group {
	id: string
	name: string
	attributes: readonly string[]
}
export interface ViewShape {
	name: string
	groups: readonly Group[]
}

const PHYSICAL = ['strength', 'endurance', 'cardio', 'power', 'speed', 'flexibility', 'agility', 'balance', 'coordination', 'reaction', 'body']
const MENTAL = ['focus', 'visualization', 'knowledge', 'reasoning', 'strategy', 'languages', 'creativity']

export const MY_PILLARS = 'pillars'
export const VIEWS: ReadonlyMap<string, ViewShape> = new Map([
	[
		MY_PILLARS,
		{
			name: 'My pillars',
			groups: [
				{ id: 'physical', name: 'Physical', attributes: PHYSICAL },
				{ id: 'mental', name: 'Mental', attributes: MENTAL },
				// Empty on purpose: what goes in it is the user's to say.
				{ id: 'practical', name: 'Practical', attributes: [] },
			],
		},
	],
	[
		'dnd',
		{
			name: 'D&D',
			groups: [
				{ id: 'str', name: 'Strength', attributes: ['strength', 'power', 'body'] },
				{ id: 'dex', name: 'Dexterity', attributes: ['speed', 'flexibility', 'agility', 'balance', 'coordination', 'reaction'] },
				{ id: 'con', name: 'Constitution', attributes: ['endurance', 'cardio'] },
				{ id: 'int', name: 'Intelligence', attributes: ['knowledge', 'reasoning', 'strategy', 'languages'] },
				{ id: 'wis', name: 'Wisdom', attributes: ['focus', 'visualization'] },
				{ id: 'cha', name: 'Charisma', attributes: ['creativity'] },
			],
		},
	],
])
