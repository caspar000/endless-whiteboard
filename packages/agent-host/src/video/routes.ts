import { connect } from 'node:net'
import { isRecord } from '../agent.js'

/**
 * The way out to YouTube: this Mac's own connection, and the user's Mullvad VPN when that one is limited.
 *
 * Mullvad runs a proxy inside its network, and one at each of its servers that can be reached from any
 * other. Only the fetcher uses them, so the rest of the Mac keeps the connection it has. They answer
 * while the Mac has a tunnel to Mullvad: a WireGuard one that carries nothing but these addresses, or the
 * Mullvad app's own.
 */
export interface Route {
	/** `direct`, or the server it leaves from. */
	name: string
	proxy: string | null
}

const DIRECT: Route = { name: 'direct', proxy: null }
const MULLVAD = { host: '10.64.0.1', port: 1080 }
const SERVERS = 'https://api.mullvad.net/www/relays/wireguard/'

const FIRST_WAIT = 15 * 60_000
const LONGEST_WAIT = 4 * 60 * 60_000
/** Servers refused one after another before the VPN counts as limited too. */
const TRIES = 6

export interface RoutesOptions {
	now?: () => number
	/** Whether Mullvad's proxy answers. */
	tunnelUp?: () => Promise<boolean>
	/** The proxies of its servers. */
	servers?: () => Promise<string[]>
	random?: () => number
}

const answers = (host: string, port: number): Promise<boolean> =>
	new Promise((resolve) => {
		const socket = connect({ host, port, timeout: 1_500 })
		const over = (up: boolean) => {
			socket.destroy()
			resolve(up)
		}
		socket.once('connect', () => over(true))
		socket.once('error', () => over(false))
		socket.once('timeout', () => over(false))
	})

async function mullvadServers(): Promise<string[]> {
	const response = await fetch(SERVERS, { signal: AbortSignal.timeout(10_000) })
	const listed: unknown = await response.json()
	return (Array.isArray(listed) ? listed : []).filter(isRecord).flatMap((s) => (s.active === true && typeof s.socks_name === 'string' && s.socks_name.endsWith('.relays.mullvad.net') ? [s.socks_name] : []))
}

export class Routes {
	private readonly now: () => number
	private readonly tunnelUp: () => Promise<boolean>
	private readonly servers: () => Promise<string[]>
	private readonly random: () => number
	/** When the way may be tried again, and how long it was given last time. */
	private direct = { until: 0, wait: 0 }
	private vpn = { until: 0, wait: 0 }
	private refused = new Set<string>()
	private server: Route | null = null
	private known: string[] = []
	/** The last one used. */
	current: Route = DIRECT

	constructor(options: RoutesOptions = {}) {
		this.now = options.now ?? Date.now
		this.tunnelUp = options.tunnelUp ?? (() => answers(MULLVAD.host, MULLVAD.port))
		this.servers = options.servers ?? mullvadServers
		this.random = options.random ?? Math.random
	}

	/** The way to go now, or when there will be one. */
	async pick(): Promise<Route | { until: number }> {
		if (this.now() >= this.direct.until) return (this.current = DIRECT)
		if (this.now() >= this.vpn.until && (await this.tunnelUp())) return (this.current = await this.exit())
		return { until: this.vpn.until > this.now() ? Math.min(this.direct.until, this.vpn.until) : this.direct.until }
	}

	private async exit(): Promise<Route> {
		if (this.server) return this.server
		if (!this.known.length) this.known = await this.servers().catch(() => [])
		const left = this.known.filter((name) => !this.refused.has(name))
		const name = left[Math.floor(this.random() * left.length)]
		// Without the list, the server the tunnel itself goes to.
		this.server = name ? { name: `Mullvad (${name.split('-').slice(0, 2).join('-')})`, proxy: `socks5h://${name}:${MULLVAD.port}` } : { name: 'Mullvad', proxy: `socks5h://${MULLVAD.host}:${MULLVAD.port}` }
		return this.server
	}

	/** YouTube refused this one. */
	limited(route: Route): void {
		if (!route.proxy) return this.rest(this.direct)
		this.refused.add(new URL(route.proxy).hostname)
		this.server = null
		if (this.refused.size < TRIES && this.known.length > this.refused.size) return
		this.refused.clear()
		this.rest(this.vpn)
	}

	/** It answered, so the next refusal starts from a short wait. */
	worked(route: Route): void {
		if (route.proxy) this.refused.clear()
		;(route.proxy ? this.vpn : this.direct).wait = 0
	}

	private rest(way: { until: number; wait: number }): void {
		way.wait = Math.min(LONGEST_WAIT, way.wait ? way.wait * 2 : FIRST_WAIT)
		way.until = this.now() + way.wait
	}

	/** For the user: whether their own address is resting, and until when. */
	get directUntil(): number {
		return this.direct.until > this.now() ? this.direct.until : 0
	}

	vpnReady(): Promise<boolean> {
		return this.tunnelUp()
	}
}
