/**
 * The ranks a practised skill climbs, lowest first. The number a skill's rank is kept as is its place here.
 * Practice works out the rank (`NodeStanding.rank`) and trees draw it, so both use one set of colours.
 */
export const RANKS = ['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'] as const
export const RANK_COLOURS = ['#8a8f99', '#c27f4a', '#a9b6c4', '#dba526', '#45b8a8', '#6c8cff'] as const

/** The hexagon a rank's badge is, in a 32 by 32 box. */
export const GEM = 'M16 1.5l12.6 7.25v14.5L16 30.5 3.4 23.25V8.75z'
/** The mark cut into it: one bar, one and two chevrons, a star, a cut stone and a brilliant. */
export const GEM_MARKS = [
	'M9 16h14',
	'M9 19l7-6 7 6',
	'M9 16l7-6 7 6M9 23l7-6 7 6',
	'M16 8l2.4 5 5.4.7-4 3.8 1 5.5-4.8-2.7-4.8 2.7 1-5.5-4-3.8 5.4-.7z',
	'M16 7l7 9-7 9-7-9zM16 7v18',
	'M10 10h12l4 5-10 11L6 15zM6 15h20M13 10l-1 5 4 11 4-11-1-5',
] as const
