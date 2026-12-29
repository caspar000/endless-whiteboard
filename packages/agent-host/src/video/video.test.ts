import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { OperationResult } from '@lifeboard/mcp-server/protocol'
import { findCommand } from '../findCommand.js'
import { VideoFetcher, type FetcherOptions } from './fetcher.js'
import { Routes } from './routes.js'
import { command, FFMPEG, run } from './run.js'
import { labels, movingBox, sheet } from './stills.js'
import { about, seconds, transcript } from './transcript.js'
import { VideoStore } from './videoStore.js'
import { told, videoTools } from './videoTools.js'
import { Limited, Offline, pickCaptions, problem, readCaptions, Unavailable, urlOf, videoId, type Video } from './youtube.js'

const video = (id: string, extra: Partial<Video> = {}): Video => ({
	id,
	title: `Video ${id}`,
	channel: 'Someone',
	seconds: 60,
	description: '',
	chapters: [],
	captions: 'automatic',
	language: 'en',
	lines: [{ at: 0, text: 'hello' }],
	...extra,
})
const ID = (n: number): string => `video${String(n).padStart(6, '0')}`

describe('what YouTube gives', () => {
	it('finds the id in every kind of address', () => {
		for (const url of ['https://www.youtube.com/watch?v=rlMw2xrHSfw&t=4s', 'https://youtu.be/rlMw2xrHSfw?si=x', 'https://m.youtube.com/shorts/rlMw2xrHSfw', 'https://www.youtube.com/embed/rlMw2xrHSfw', 'rlMw2xrHSfw']) expect(videoId(url)).toBe('rlMw2xrHSfw')
		for (const url of ['https://vimeo.com/12345678901', 'https://youtube.com/playlist?list=PL1', '--exec=rm', '']) expect(videoId(url)).toBeNull()
	})

	it('tells a limit from a video that is gone and from no connection', () => {
		expect(problem('WARNING: x\nERROR: [youtube] rlMw2xrHSfw: Sign in to confirm you’re not a bot. Use --cookies')).toBeInstanceOf(Limited)
		expect(problem("ERROR: Unable to download video subtitles for 'en': HTTP Error 429: Too Many Requests")).toBeInstanceOf(Limited)
		expect(problem('ERROR: [youtube] rlMw2xrHSfw: Private video. Sign in')).toBeInstanceOf(Unavailable)
		expect(problem('ERROR: [youtube] x: Unable to download API page: [Errno 8] nodename nor servname provided, or not known')).toBeInstanceOf(Offline)
		expect(problem('ERROR: [youtube] rlMw2xrHSfw: Something new').message).toBe('Something new')
	})

	it('takes captions somebody wrote, else those in the language spoken', () => {
		expect(pickCaptions({ language: 'en', subtitles: { live_chat: [], ru: [], 'en-GB': [] }, automatic_captions: { en: [] } })).toEqual({ language: 'en-GB', by: 'written' })
		expect(pickCaptions({ language: 'ja', automatic_captions: { en: [], ja: [], 'ja-orig': [] } })).toEqual({ language: 'ja-orig', by: 'automatic' })
		// Dubbed by YouTube into other languages.
		expect(pickCaptions({ language: 'en-US', automatic_captions: { bn: [], 'bn-orig': [], en: [], 'en-orig': [] } })).toEqual({ language: 'en-orig', by: 'automatic' })
		expect(pickCaptions({})).toBeNull()
	})

	it('reads captions without the music', () => {
		const raw = { events: [{ tStartMs: 0 }, { tStartMs: 1200, segs: [{ utf8: '[Music]' }] }, { tStartMs: 2900, segs: [{ utf8: 'the ' }, { utf8: 'bite\nhandle' }] }] }
		expect(readCaptions(raw)).toEqual([{ at: 2, text: 'the bite handle' }])
	})
})

describe('a video as text', () => {
	const said = video('a', {
		chapters: [
			{ at: 0, title: 'Intro' },
			{ at: 20, title: 'The move' },
		],
		lines: [0, 5, 13, 19, 21, 30].map((at) => ({ at, text: `word${at}` })),
	})

	it('puts a time on every few seconds, under the chapters', () => {
		expect(transcript(said)).toEqual(['## Intro', '0:00 word0 word5', '0:13 word13 word19', '## The move', '0:21 word21 word30'])
		expect(transcript(said, 21)).toEqual(['## The move', '0:21 word21 word30'])
		expect(transcript({ ...said, lines: [] })).toEqual(['## Intro, from 0:00', '## The move, from 0:20'])
	})

	it('says where to go on when it is cut', () => {
		const whole = told(said, 0, 10_000)
		expect(whole.next).toBeUndefined()
		const cut = told(said, 0, JSON.stringify(whole.data).length - 30)
		expect(cut.next).toBe('0:21')
	})

	it('leaves the links and the chapters out of the description', () => {
		expect(about({ ...said, description: 'How to flip.\nhttps://shop.example\n0:20 The move\nCombos: 0:40\n#balisong #flip\nBite handle first.' })).toBe('How to flip.\nBite handle first.')
	})

	it('reads times', () => {
		expect(['43', '0:43.5', '1:02:03', 'soon', '', '-3'].map(seconds)).toEqual([43, 43.5, 3723, null, null, null])
	})
})

describe('the way out', () => {
	it('goes direct, then through one Mullvad server after another, then waits longer each time', async () => {
		let now = 1_000
		let up = false
		const names = Array.from({ length: 10 }, (_, i) => `se-got-wg-socks5-00${i}.relays.mullvad.net`)
		const routes = new Routes({ now: () => now, tunnelUp: async () => up, servers: async () => names, random: () => 0 })
		const direct = await routes.pick()
		expect(direct).toEqual({ name: 'direct', proxy: null })
		if ('until' in direct) throw new Error()
		routes.limited(direct)
		expect(await routes.pick()).toEqual({ until: 1_000 + 15 * 60_000 })
		up = true
		const used = new Set<string | null>()
		for (;;) {
			const route = await routes.pick()
			if ('until' in route) break
			used.add(route.proxy)
			routes.limited(route)
		}
		expect(used.size).toBe(6)
		expect([...used][0]).toBe(`socks5h://${names[0]}:1080`)
		now += 15 * 60_000
		expect(await routes.pick()).toEqual(direct)
		routes.limited(direct)
		expect(routes.directUntil).toBe(now + 30 * 60_000)
	})
})

describe('fetching', () => {
	let folder: string
	let open: VideoFetcher[] = []
	beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'videos-'))))
	afterEach(() => {
		for (const fetcher of open) fetcher.close()
		open = []
		rmSync(folder, { recursive: true, force: true })
	})
	const fetcherWith = (options: FetcherOptions): VideoFetcher => {
		const fetcher = new VideoFetcher({ store: new VideoStore(folder), routes: new Routes({ tunnelUp: async () => false }), apart: 0, ...options })
		open.push(fetcher)
		return fetcher
	}

	it('fetches each once, keeps it, and goes on after a restart', async () => {
		const asked: string[] = []
		const fetch = async (id: string) => (asked.push(id), video(id))
		const fetcher = fetcherWith({ fetch })
		expect((await fetcher.have([ID(1), ID(2)], 2_000)).map((v) => v.id)).toEqual([ID(1), ID(2)])
		await fetcher.have([ID(1)], 2_000)
		expect(asked).toEqual([ID(1), ID(2)])
		fetcher.store.writeQueue({ waiting: [ID(3)], failed: {} })
		const again = fetcherWith({ fetch })
		await expect.poll(() => again.status([ID(1), ID(3)])).toMatchObject({ ready: 2, waiting: 0 })
		expect(asked).toEqual([ID(1), ID(2), ID(3)])
	})

	it('remembers a video that is gone, and tries it again only when asked for it', async () => {
		let gone = true
		const fetcher = fetcherWith({
			fetch: async (id) => {
				if (gone) throw new Unavailable('Private video')
				return video(id)
			},
		})
		expect(await fetcher.have([ID(1)], 2_000)).toEqual([])
		expect(fetcher.status().failed).toEqual({ [ID(1)]: 'Private video' })
		gone = false
		fetcher.want([ID(1)])
		expect(fetcher.status().waiting).toBe(0)
		expect(await fetcher.have([ID(1)], 2_000)).toHaveLength(1)
		expect(fetcher.status().failed).toEqual({})
	})

	it('rests when it is limited, keeps what is waiting, and takes the VPN when it is there', async () => {
		let up = false
		const through: (string | null)[] = []
		const fetcher = fetcherWith({
			routes: new Routes({ tunnelUp: async () => up, servers: async () => [] }),
			fetch: async (id, proxy) => {
				through.push(proxy)
				if (!proxy) throw new Limited('429')
				return video(id)
			},
		})
		expect(await fetcher.have([ID(1)], 2_000)).toEqual([])
		expect(fetcher.restingUntil).toBeGreaterThan(Date.now())
		expect(fetcher.status().waiting).toBe(1)
		up = true
		expect(await fetcher.have([ID(1)], 2_000)).toHaveLength(1)
		expect(through).toEqual([null, 'socks5h://10.64.0.1:1080'])
	})

	const tools = (fetcher: VideoFetcher, page: (id: string, args: Record<string, unknown>) => Promise<OperationResult> = async () => ({ ok: false, error: 'no page' })) => {
		const all = videoTools(fetcher, page)
		return (id: string, args: Record<string, unknown> = {}) => all.find((t) => t.entry.id === id)!.run(args)
	}

	it('gets every video of a syllabus, over all its pages', async () => {
		const pages: unknown[] = []
		const use = tools(fetcherWith({ fetch: async (id) => video(id) }), async (_id, args) => {
			pages.push(args)
			return { ok: true, data: args.from ? { videos: [{ url: urlOf(ID(2)) }, { url: 'https://vimeo.com/1' }] } : { videos: [{ url: urlOf(ID(1)) }], next: 1 } }
		})
		expect(await use('video.fetch', { syllabus: 'balisong' })).toMatchObject({ ok: true, data: { videos: 2, fetching: 2, notYouTube: ['https://vimeo.com/1'] } })
		expect(pages).toEqual([
			{ syllabus: 'balisong', videos: true },
			{ syllabus: 'balisong', videos: true, from: 1 },
		])
		await expect.poll(() => use('video.fetch')).toEqual({ ok: true, data: { fetching: 0 } })
	})

	it('gives long videos in parts', async () => {
		const lines = Array.from({ length: 400 }, (_, i) => ({ at: i * 12, text: 'x'.repeat(150) }))
		const use = tools(fetcherWith({ fetch: async (id) => video(id, id === ID(1) ? {} : { lines }) }))
		const first = await use('video.read', { videos: [ID(1), ID(2)] })
		if (!first.ok) throw new Error(first.error)
		expect(first.data).toMatchObject({ videos: [{ title: `Video ${ID(1)}` }], next: { videos: [urlOf(ID(2))] } })
		let at: Record<string, unknown> | undefined = { videos: [ID(2)] }
		let text = ''
		while (at) {
			const part = await use('video.read', at)
			if (!part.ok) throw new Error(part.error)
			const data = part.data as { videos: { text: string }[]; next?: Record<string, unknown> }
			expect(JSON.stringify(data).length).toBeLessThan(42_000)
			text += `${data.videos[0]!.text}\n`
			at = data.next
		}
		expect(text.trim().split('\n')).toHaveLength(400)
	})

	it('says what is wrong with a clip', async () => {
		const use = tools(fetcherWith({}))
		expect(await use('video.look', { video: ID(1), clips: ['0:50-0:40'] })).toMatchObject({ ok: false })
		expect(await use('video.look', { video: 'x' })).toMatchObject({ ok: false })
	})
})

describe('stills', () => {
	it('finds where it moves', () => {
		const [w, h] = [64, 36]
		const frames = new Uint8Array(w * h * 6)
		for (let f = 0; f < 6; f++) for (let y = 10; y < 16; y++) for (let x = 8; x < 14; x++) frames[f * w * h + y * w + x] = f % 2 ? 200 : 0
		const box = movingBox(frames, w, h)!
		expect(box.x).toBeLessThan(8 / w)
		expect(box.x + box.w).toBeGreaterThan(14 / w)
		expect(box.w * box.h).toBeLessThan(0.3)
		expect(movingBox(new Uint8Array(w * h * 6), w, h)).toBeNull()
	})

	it('writes the times', () => {
		const rgba = labels([65.25], 392, 100, 100)
		expect(rgba.length).toBe(392 * 100 * 4)
		expect(rgba.some((v, i) => i % 4 === 0 && v === 255)).toBe(true)
	})

	it.runIf(findCommand(FFMPEG))('makes a sheet', async () => {
		const folder = mkdtempSync(join(tmpdir(), 'stills-'))
		try {
			const file = join(folder, 'v.mp4')
			await run(command(FFMPEG), ['-v', 'error', '-f', 'lavfi', '-i', "color=black:duration=4:size=640x360:rate=30,format=gray,geq=lum='T*50'", '-pix_fmt', 'yuv420p', '-color_range', 'pc', file])
			const made = await sheet(file, 1, 3, 20, true)
			expect(made.times).toHaveLength(20)
			expect(made.times[1]).toBeCloseTo(1.1)
			// The picture gets lighter by 50 a second, so its grey tells which moment a still is from.
			const { out } = await run(command(FFMPEG), ['-v', 'error', '-i', 'pipe:0', '-vf', 'scale=4:5:flags=neighbor,format=gray', '-f', 'rawvideo', 'pipe:1'], { input: made.jpeg })
			const grey = [...out]
			expect(grey).toHaveLength(20)
			for (const [i, time] of made.times.entries()) expect(Math.abs(grey[i]! - time * 50)).toBeLessThan(3)
			await expect(sheet(file, 60, 62, 20, true)).rejects.toThrow('nothing at that time')
		} finally {
			rmSync(folder, { recursive: true, force: true })
		}
	})
})
