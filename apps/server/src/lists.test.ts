import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import type { ListRow, ListState } from '@lifeboard/backlog/list-format'
import Fastify from 'fastify'
import { describe, expect, it } from 'vitest'
import { KeptList, bestQuarter, registerLists, type ListMaker } from './lists.ts'

/** A list of films, to show that nothing here is about games. */
const row = (id: number, title: string, country: number, genres: number[] = []): ListRow => [id, title, 'Someone', 1960, 80, 9, [`${id}.jpg`], [country, genres]]
const made = () => ({
	fields: [
		{ id: 'country', label: 'Country', noun: 'countries', options: [{ name: 'Georgia', group: 'Europe' }, { name: 'Japan', group: 'Asia' }] },
		{ id: 'genre', label: 'Genre', noun: 'genres', options: [{ name: 'Drama' }, { name: 'Comedy' }] },
	],
	pictures: { base: 'https://posters.example/', kinds: [{ id: 'poster', label: 'Poster' }] },
	page: 'https://films.example/{id}',
	start: { only: {}, without: {} },
	rows: [row(1, 'Ugetsu', 1, [0]), row(2, 'The Eccentrics', 0, [0, 1]), row(3, 'Late Spring', 1)],
})
const films = (make: ListMaker['make']): ListMaker => ({ info: { id: 'films', name: 'Films', about: 'Every film', kind: { noun: 'films', one: 'film', creator: 'Director', shape: 'poster' } }, make })
const log = { info: () => {}, warn: () => {} } as never
const folder = () => mkdtempSync(join(tmpdir(), 'lb-lists-'))
const DAY = 24 * 60 * 60 * 1000

describe('the lists a server keeps', () => {
	it('fetches one on the first request for it, then serves it whole and in parts', async () => {
		const dir = folder()
		let fetched = 0
		const app = Fastify()
		registerLists(app, dir, [
			films(async (downloads) => {
				fetched++
				writeFileSync(join(downloads, 'big.zip'), 'x')
				return made()
			}),
		])
		expect((await app.inject('/api/lists')).json()).toMatchObject([{ id: 'films', name: 'Films' }])
		expect(fetched).toBe(0)
		expect((await app.inject('/api/lists/films')).json()).toEqual({ state: 'preparing' })
		await expect.poll(async () => (await app.inject('/api/lists/films')).json<ListState>().state).toBe('ready')
		const state = (await app.inject('/api/lists/films')).json<Extract<ListState, { state: 'ready' }>>()
		expect(state).not.toHaveProperty('importedAt')
		expect(state.count).toBe(3)
		expect(state.fields[0]!.options).toEqual([
			{ name: 'Georgia', group: 'Europe', count: 1, best: 0 },
			{ name: 'Japan', group: 'Asia', count: 2, best: 0 },
		])
		expect(state.fields[1]!.options.map((o) => o.count)).toEqual([2, 1])

		const titles = async (part: string) => {
			const answer = await app.inject(`/api/lists/films/${state.version}/${part}`)
			expect(answer.headers['content-encoding']).toBe('gzip')
			expect(answer.headers['cache-control']).toContain('immutable')
			return (JSON.parse(gunzipSync(answer.rawPayload).toString()) as ListRow[]).map((r) => r[1])
		}
		expect(await titles('all')).toEqual(['Late Spring', 'The Eccentrics', 'Ugetsu'])
		expect(await titles('1')).toEqual(['Late Spring', 'Ugetsu'])
		for (const path of ['films/nope/all', `films/${state.version}/9`, `films/${state.version}/..%2f..%2fcurrent`, 'books', 'books/v1/all']) {
			expect((await app.inject(`/api/lists/${path}`)).statusCode).toBe(404)
		}
		// The download goes once the list is served, and a restarted server has the list without fetching it again.
		await expect.poll(() => readdirSync(join(dir, 'films')).sort()).toEqual(['current.json', state.version])
		expect(new KeptList(join(dir, 'films'), films(async () => made()), log).state()).toEqual(state)
		expect(fetched).toBe(1)
	})

	it('renews a list a month old, serving the old one meanwhile', async () => {
		let fetched = 0
		const list = new KeptList(folder(), films(async () => (fetched++, made())), log)
		await list.refresh()
		const first = list.state()
		expect(fetched).toBe(1)
		expect(list.state(Date.now() + 31 * DAY)).toEqual(first)
		await list.refresh()
		expect(fetched).toBe(2)
	})

	it('says when it failed, and waits before trying again', async () => {
		let tries = 0
		const list = new KeptList(
			folder(),
			films(async () => {
				tries++
				throw new Error('offline')
			}),
			log
		)
		await list.refresh()
		expect(list.state()).toEqual({ state: 'failed', message: 'Films could not be fetched.' })
		expect(tries).toBe(1)
		expect(list.state(Date.now() + 11 * 60 * 1000)).toEqual({ state: 'preparing' })
		await list.refresh()
		expect(tries).toBe(2)
	})

	it('knows the score a best quarter reaches', () => {
		const scored = (score: number, votes = 9): ListRow => [1, '', '', 0, score, votes, [], []]
		expect(bestQuarter([20, 40, 60, 80, 100, 20, 40, 60, 80].map((s) => scored(s)))).toBe(80)
		expect(bestQuarter([100, 100, 100].map((s) => scored(s)))).toBe(0)
		expect(bestQuarter(Array.from({ length: 20 }, () => scored(100, 2)))).toBe(0)
	})
})
