import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isRecord } from '../agent.js'
import { command, run, YT_DLP, type Ran } from './run.js'

/** What a YouTube video says and how it is divided, as `VideoStore` keeps it. */
export interface Video {
	id: string
	title: string
	channel: string
	/** How long it is, in seconds. */
	seconds: number
	description: string
	chapters: { at: number; title: string }[]
	/** Who wrote its captions: a person, YouTube, or there are none. */
	captions: 'written' | 'automatic' | 'none'
	language: string
	lines: { at: number; text: string }[]
}

/** YouTube has had enough of this address for now. */
export class Limited extends Error {}
/** The video can't be had, now or later. */
export class Unavailable extends Error {}
/** Nothing was reached at all: the Mac is offline, or the tunnel has closed. */
export class Offline extends Error {}

const ID = /^[A-Za-z0-9_-]{11}$/

/** The id in a YouTube address, or an id by itself. */
export function videoId(asked: string): string | null {
	const said = asked.trim()
	if (ID.test(said)) return said
	try {
		const url = new URL(said)
		const host = url.hostname.replace(/^(www|m|music)\./, '')
		const path = url.pathname.split('/').filter(Boolean)
		const id =
			host === 'youtu.be'
				? path[0]
				: host === 'youtube.com' || host === 'youtube-nocookie.com'
					? (url.searchParams.get('v') ?? (['shorts', 'embed', 'live', 'v'].includes(path[0] ?? '') ? path[1] : undefined))
					: undefined
		return id && ID.test(id) ? id : null
	} catch {
		return null
	}
}

export const urlOf = (id: string, at = 0): string => `https://www.youtube.com/watch?v=${id}${at > 0 ? `&t=${Math.floor(at)}s` : ''}`

const LIMIT = /HTTP Error 429|Too Many Requests|not a bot|rate-limited|try again later/i
const OFFLINE = /getaddrinfo|nodename nor servname|Name or service not known|Network is (unreachable|down)|No route to host|Connection refused|timed out|ProxyError|SOCKS/i
const GONE = /Private video|Video unavailable|has been removed|no longer available|account .*terminated|members-only|not available in your country|confirm your age|age-restricted|Premieres in|live event will begin/i

/** What went wrong, told apart: wait, give up on it, or something else. */
export function problem(said: string): Error {
	const line = said.split('\n').filter((l) => l.startsWith('ERROR:')).pop()?.slice(7).trim() ?? said.trim().split('\n').pop() ?? ''
	const short = line.replace(/^\[\w+\] [\w-]+: /, '').slice(0, 300)
	// "Not a bot" and "unavailable, try again later" can come in one line. Waiting is the safer reading.
	if (LIMIT.test(line)) return new Limited(short)
	if (GONE.test(line)) return new Unavailable(short)
	if (OFFLINE.test(line)) return new Offline(short)
	return new Error(short || 'yt-dlp stopped without saying why.')
}

async function ytDlp(args: readonly string[], proxy: string | null): Promise<Ran> {
	const ran = await run(command(YT_DLP), ['--ignore-config', '--no-playlist', '--no-progress', '--socket-timeout', '20', '--retries', '2', ...(proxy ? ['--proxy', proxy] : []), ...args])
	if (ran.code !== 0) throw problem(ran.said)
	return ran
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const number = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/** Which captions to take: a person's before YouTube's own, in the language spoken, never a translation unless that is all there is. */
export function pickCaptions(info: Record<string, unknown>): { language: string; by: 'written' | 'automatic' } | null {
	const spoken = text(info.language).split('-')[0] ?? ''
	const written = Object.keys(isRecord(info.subtitles) ? info.subtitles : {}).filter((l) => l !== 'live_chat')
	const own = written.find((l) => spoken && l.split('-')[0] === spoken) ?? written.find((l) => l.split('-')[0] === 'en') ?? written[0]
	if (own) return { language: own, by: 'written' }
	const automatic = Object.keys(isRecord(info.automatic_captions) ? info.automatic_captions : {})
	// A video YouTube dubbed has an "-orig" for every language it speaks now, so the one it was made in goes first.
	const heard = automatic.find((l) => l.endsWith('-orig') && spoken && l.split('-')[0] === spoken) ?? automatic.find((l) => l === spoken) ?? automatic.find((l) => l.endsWith('-orig')) ?? automatic.find((l) => l === 'en')
	return heard ? { language: heard, by: 'automatic' } : null
}

/** The words of YouTube's own caption format, without the notes about music. */
export function readCaptions(raw: unknown): Video['lines'] {
	const events = isRecord(raw) && Array.isArray(raw.events) ? raw.events : []
	return events.filter(isRecord).flatMap((event) => {
		const said = (Array.isArray(event.segs) ? event.segs : [])
			.map((s) => (isRecord(s) ? text(s.utf8) : ''))
			.join('')
			.replace(/\[[^\]]*\]/g, ' ')
			.replace(/\s+/g, ' ')
			.trim()
		return said ? [{ at: Math.floor(number(event.tStartMs) / 1000), text: said }] : []
	})
}

/** A folder for one job, gone when it is over. */
export async function inFolder<T>(work: (folder: string) => Promise<T>): Promise<T> {
	const folder = mkdtempSync(join(tmpdir(), 'lifeboard-video-'))
	try {
		return await work(folder)
	} finally {
		rmSync(folder, { recursive: true, force: true })
	}
}

/** Everything about a video but its picture. Asks YouTube for the page once and one file of captions. */
export async function fetchVideo(id: string, proxy: string | null): Promise<Video> {
	const { out } = await ytDlp(['--skip-download', '--dump-single-json', '--', urlOf(id)], proxy)
	const info: unknown = JSON.parse(out.toString('utf8'))
	if (!isRecord(info)) throw new Error('yt-dlp answered with something else than a video.')
	const picked = pickCaptions(info)
	const lines = picked
		? await inFolder(async (folder) => {
				// From what it has just been told, so the page isn't asked for again.
				const known = join(folder, 'info.json')
				writeFileSync(known, out)
				await ytDlp(['--load-info-json', known, '--skip-download', picked.by === 'written' ? '--write-subs' : '--write-auto-subs', '--sub-langs', picked.language, '--sub-format', 'json3', '-o', join(folder, 'video')], proxy)
				const file = readdirSync(folder).find((name) => name.endsWith('.json3'))
				return file ? readCaptions(JSON.parse(readFileSync(join(folder, file), 'utf8'))) : []
			})
		: []
	return {
		id,
		title: text(info.title),
		channel: text(info.channel) || text(info.uploader),
		seconds: Math.round(number(info.duration)),
		description: text(info.description),
		chapters: (Array.isArray(info.chapters) ? info.chapters : []).filter(isRecord).map((c) => ({ at: Math.floor(number(c.start_time)), title: text(c.title) })),
		captions: picked && lines.length ? picked.by : 'none',
		language: picked?.language.replace(/-orig$/, '') ?? text(info.language),
		lines,
	}
}

/** Its picture, without sound and no larger than a sheet of stills can show. */
export async function downloadPicture(id: string, file: string, proxy: string | null): Promise<void> {
	await ytDlp(['-f', 'bv*[height<=480][vcodec^=avc1]/bv*[height<=480]/b[height<=480]/wv*', '--max-filesize', '600M', '--force-overwrites', '--no-part', '-o', file, '--', urlOf(id)], proxy)
}
