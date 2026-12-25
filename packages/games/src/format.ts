/**
 * The game lists as the server writes them (`apps/server/src/games.ts`) and the app reads them. Kept
 * apart from the rest of the package, with no imports, so the server can use it without the interface.
 *
 * LaunchBox publishes its whole games database as one 112 MB zip. The server reads that once a month
 * and keeps one small file per platform, so a card downloads only the platforms it draws from.
 */

export const GAMES_API = '/api/games'
/** The file holding every platform at once, beside the per-platform ones. */
export const ALL_PLATFORMS = 'all'

export interface GamePlatform {
	/** Its file's name, and how a filter stores it: `sony-playstation`. */
	slug: string
	name: string
	/** LaunchBox's own: "Consoles", "Computers", "Handhelds", "Arcade". */
	category: string
	count: number
	/** The rating a game needs to be in its platform's best quarter, 0 to 5, or 0 when too few are rated. */
	best: number
}

/** What `GET /api/games` answers. */
export type GamesIndex =
	| { state: 'ready'; version: string; platforms: GamePlatform[]; genres: string[] }
	/** The first import is running. */
	| { state: 'preparing' }
	| { state: 'failed'; message: string }

/**
 * One game, as a row rather than an object: a file holds up to 130,000 of them.
 * Genres are indexes into the index's `genres`. Pictures are file names on LaunchBox's image host, or ''.
 */
export type GameRow = [
	id: number,
	title: string,
	/** 0 when unknown. */
	year: number,
	developer: string,
	genres: number[],
	/** 0 to 5. */
	rating: number,
	votes: number,
	screenshot: string,
	box: string,
	homebrew: 0 | 1,
]

/** One file: each platform it holds, by slug. A platform's own file holds one, `all` holds every one. */
export type GamesFile = Record<string, GameRow[]>

/** Fewer votes than this say little about a game, so its rating isn't used. */
export const MIN_VOTES = 5
