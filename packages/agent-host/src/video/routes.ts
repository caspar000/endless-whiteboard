import type { Server, Vpn } from './mullvad.js'

/**
 * The way out to YouTube: this Mac's own connection, and the user's VPN while that one is limited, one
 * server after another. A way that was refused rests, longer each time.
 */
export interface Route {
	/** `direct`, or the server it leaves from. */
	name: string
	proxy: string | null
}

const DIRECT: Route = { name: 'direct', proxy: null }
const FIRST_WAIT = 15 * 60_000
const LONGEST_WAIT = 4 * 60 * 60_000
/** Servers refused one after another before the VPN rests too. */
const TRIES = 6

export interface RoutesOptions {
	vpn?: Vpn
	now?: () => number
	random?: () => number
}

export class Routes {
	private readonly vpn: Vpn | undefined
	private readonly now: () => number
	private readonly random: () => number
	/** When the way may be tried again, and how long it was given last time. */
	private direct = { until: 0, wait: 0 }
	private tunnel = { until: 0, wait: 0 }
	private refused = new Set<string>()
	private server: Server | null = null

	constructor(options: RoutesOptions = {}) {
		this.vpn = options.vpn
		this.now = options.now ?? Date.now
		this.random = options.random ?? Math.random
	}

	/** The way to go now, or when there will be one. */
	async pick(): Promise<Route | { until: number }> {
		if (this.now() >= this.direct.until) return DIRECT
		if (!this.vpnReady) return { until: this.direct.until }
		if (this.now() >= this.tunnel.until) {
			try {
				this.server ??= await this.another()
				return { name: this.server.name, proxy: await this.vpn!.open(this.server) }
			} catch {
				this.rest(this.tunnel)
			}
		}
		return { until: Math.min(this.direct.until, this.tunnel.until) }
	}

	private async another(): Promise<Server> {
		const left = (await this.vpn!.servers()).filter((s) => !this.refused.has(s.name))
		const server = left[Math.floor(this.random() * left.length)]
		if (!server) throw new Error('There is no server left.')
		return server
	}

	/** YouTube refused this one, or it leads nowhere. */
	limited(route: Route): void {
		if (!route.proxy) return this.rest(this.direct)
		this.refused.add(route.name)
		this.server = null
		if (this.refused.size < TRIES) return
		this.refused.clear()
		this.rest(this.tunnel)
	}

	/** It answered, so the next refusal starts from a short wait. */
	worked(route: Route): void {
		if (route.proxy) this.refused.clear()
		;(route.proxy ? this.tunnel : this.direct).wait = 0
	}

	private rest(way: { until: number; wait: number }): void {
		way.wait = Math.min(LONGEST_WAIT, way.wait ? way.wait * 2 : FIRST_WAIT)
		way.until = this.now() + way.wait
	}

	/** Whether the Mac's own address is resting. */
	get directLimited(): boolean {
		return this.direct.until > this.now()
	}

	get vpnReady(): boolean {
		return this.vpn?.ready() ?? false
	}

	get vpnTurnedOff(): boolean {
		return this.vpn?.turnedOff() ?? false
	}

	/** The VPN was set up again, so whatever it was resting for is over. */
	renew(): void {
		this.tunnel = { until: 0, wait: 0 }
	}

	close(): void {
		this.vpn?.close()
	}
}
