import { spawn, type ChildProcess } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect, createServer, type AddressInfo } from 'node:net'
import { dirname, join } from 'node:path'
import { isRecord, SESSION_DIR } from '../agent.js'
import { environmentFor, findCommand } from '../findCommand.js'
import { run } from './run.js'

/**
 * The user's Mullvad VPN for the fetcher alone. A small WireGuard client (sing-box) runs beside the host and
 * offers a proxy on this Mac. It needs no administrator and changes nothing for the rest of the Mac, so other
 * programs, the Mullvad app and Tailscale go on as they were.
 *
 * It is a device of its own on the user's account, made once when they agree. Its key stays in a file only
 * they can read.
 */
export interface Server {
	name: string
	address: string
	key: string
}

export interface Vpn {
	/** Whether the user agreed to it and hasn't turned it off. */
	ready(): boolean
	/** They turned it off, so they shouldn't be asked about it again. */
	turnedOff(): boolean
	servers(): Promise<Server[]>
	/** A proxy that leaves from this server. */
	open(server: Server): Promise<string>
	close(): void
}

interface Device {
	id: string
	name: string
	address: string
	privateKey: string
	off?: boolean
}

const API = 'https://api.mullvad.net'
const CLIENT = 'sing-box'
/** The tunnel closes when nothing went through it for this long. */
const IDLE = 5 * 60_000

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** What the client is told. Only the fetcher's proxy leads into it, and names are looked up at the far end. */
export function configOf(device: Pick<Device, 'address' | 'privateKey'>, server: Server, port: number, serverPort = 51820): object {
	return {
		log: { level: 'error' },
		dns: { servers: [{ type: 'udp', tag: 'mullvad', server: '10.64.0.1', detour: 'tunnel' }], strategy: 'ipv4_only' },
		endpoints: [
			{
				type: 'wireguard',
				tag: 'tunnel',
				system: false,
				mtu: 1280,
				address: [device.address],
				private_key: device.privateKey,
				peers: [{ address: server.address, port: serverPort, public_key: server.key, allowed_ips: ['0.0.0.0/0'] }],
			},
		],
		inbounds: [{ type: 'mixed', listen: '127.0.0.1', listen_port: port }],
		route: { final: 'tunnel', default_domain_resolver: 'mullvad' },
	}
}

export function newKey(): { privateKey: string; publicKey: string } {
	const { d, x } = generateKeyPairSync('x25519').privateKey.export({ format: 'jwk' })
	const plain = (part: string | undefined) => Buffer.from(part ?? '', 'base64url').toString('base64')
	return { privateKey: plain(d), publicKey: plain(x) }
}

/** The account number in what `mullvad account get` prints. */
export const accountIn = (said: string): string | null => /account:\s*(\d[\d ]{14,}\d)/i.exec(said)?.[1]?.replace(/ /g, '') ?? null

async function api(path: string, init: RequestInit, token?: string): Promise<unknown> {
	const response = await fetch(`${API}${path}`, {
		...init,
		headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
		signal: AbortSignal.timeout(15_000),
	})
	const said: unknown = await response.json().catch(() => null)
	if (response.ok) return said
	const code = isRecord(said) ? text(said.code) : ''
	if (code === 'MAX_DEVICES_REACHED') throw new Error('The Mullvad account already has five devices. The user has to remove one first, on mullvad.net or in the Mullvad app.')
	throw new Error(`Mullvad refused: ${code || response.status}`)
}

const freePort = (): Promise<number> =>
	new Promise((resolve, reject) => {
		const server = createServer()
		server.once('error', reject)
		server.listen(0, '127.0.0.1', () => {
			const { port } = server.address() as AddressInfo
			server.close(() => resolve(port))
		})
	})

const answers = (port: number): Promise<boolean> =>
	new Promise((resolve) => {
		const socket = connect({ host: '127.0.0.1', port })
		socket.once('connect', () => (socket.destroy(), resolve(true)))
		socket.once('error', () => resolve(false))
	})

export class Mullvad implements Vpn {
	private device: Device | null
	private open_: { server: string; proxy: string; child: ChildProcess } | null = null
	private idle: ReturnType<typeof setTimeout> | undefined
	private known: Server[] = []
	/** Told which server is in use, and null when none is. */
	onChange: (server: string | null) => void = () => {}

	constructor(private readonly file = join(SESSION_DIR, 'mullvad.json')) {
		this.device = this.read()
		process.once('exit', () => this.close())
	}

	private read(): Device | null {
		try {
			const kept: unknown = JSON.parse(readFileSync(this.file, 'utf8'))
			return isRecord(kept) && text(kept.privateKey) && text(kept.address) ? { id: text(kept.id), name: text(kept.name), address: text(kept.address), privateKey: text(kept.privateKey), ...(kept.off === true ? { off: true } : {}) } : null
		} catch {
			return null
		}
	}

	ready(): boolean {
		return this.device !== null && !this.device.off
	}

	turnedOff(): boolean {
		return this.device?.off === true
	}

	/** The server in use now. */
	get server(): string | null {
		return this.open_?.server ?? null
	}

	private keep(device: Device): void {
		mkdirSync(dirname(this.file), { recursive: true })
		writeFileSync(this.file, JSON.stringify(device), { mode: 0o600 })
		this.device = device
	}

	/** Stops using it at once. The device stays on the account, so turning it on again takes no time. */
	turnOff(): void {
		if (this.device) this.keep({ ...this.device, off: true })
		this.close()
	}

	/** Makes a device for it on the account the Mullvad app is logged in to. Answers with the device's name. */
	async setUp(): Promise<string> {
		if (!findCommand(CLIENT)) {
			const brew = findCommand('brew')
			if (!brew) throw new Error('It needs sing-box, and Homebrew is not on this Mac to install it with.')
			const installed = await run(brew, ['install', CLIENT], { timeout: 10 * 60_000 })
			if (installed.code !== 0) throw new Error(`sing-box could not be installed: ${installed.said.trim().split('\n').pop() ?? ''}`)
		}
		if (this.device) {
			const { off, ...device } = this.device
			if (off) this.keep(device)
			return device.name
		}
		const token = await this.logIn()
		const { privateKey, publicKey } = newKey()
		const made = await api('/accounts/v1/devices', { method: 'POST', body: JSON.stringify({ pubkey: publicKey, hijack_dns: false }) }, token)
		if (!isRecord(made) || !text(made.ipv4_address)) throw new Error('Mullvad answered with something else than a device.')
		const device = { id: text(made.id), name: text(made.name), address: text(made.ipv4_address), privateKey }
		this.keep(device)
		return device.name
	}

	/** Takes its device off the account again. */
	async forget(): Promise<void> {
		this.close()
		if (!this.device) return
		await api(`/accounts/v1/devices/${this.device.id}`, { method: 'DELETE' }, await this.logIn()).catch((error: Error) => {
			// Already taken off in the Mullvad app.
			if (!/NOT_FOUND|404/.test(error.message)) throw error
		})
		rmSync(this.file, { force: true })
		this.device = null
	}

	private async logIn(): Promise<string> {
		const app = findCommand('mullvad')
		const account = app ? accountIn((await run(app, ['account', 'get'], { timeout: 15_000 })).out.toString('utf8')) : null
		if (!account) throw new Error('The Mullvad app has to be on this Mac and logged in. It does not have to be connected.')
		const answer = await api('/auth/v1/token', { method: 'POST', body: JSON.stringify({ account_number: account }) })
		if (!isRecord(answer) || !text(answer.access_token)) throw new Error('Mullvad did not let it log in.')
		return text(answer.access_token)
	}

	async servers(): Promise<Server[]> {
		if (this.known.length) return this.known
		const listed = await api('/www/relays/wireguard/', {})
		this.known = (Array.isArray(listed) ? listed : [])
			.filter(isRecord)
			.flatMap((s) => (s.active === true && text(s.ipv4_addr_in) && text(s.pubkey) ? [{ name: `${text(s.hostname)}, ${text(s.city_name)}`, address: text(s.ipv4_addr_in), key: text(s.pubkey) }] : []))
		return this.known
	}

	async open(server: Server): Promise<string> {
		clearTimeout(this.idle)
		this.idle = setTimeout(() => this.close(), IDLE)
		this.idle.unref()
		if (this.open_?.server === server.name && this.open_.child.exitCode === null) return this.open_.proxy
		this.stop()
		const client = findCommand(CLIENT)
		if (!client || !this.device || this.device.off) throw new Error('The VPN is not set up.')
		const port = await freePort()
		const child = spawn(client, ['run', '-c', 'stdin'], { env: environmentFor(client), stdio: ['pipe', 'ignore', 'ignore'] })
		child.on('error', () => {})
		// It can stop by itself too.
		child.on('exit', () => {
			if (this.open_?.child === child) this.stop()
		})
		child.stdin.on('error', () => {})
		child.stdin.end(JSON.stringify(configOf(this.device, server, port)))
		this.open_ = { server: server.name, proxy: `socks5h://127.0.0.1:${port}`, child }
		for (let tries = 0; tries < 50 && child.exitCode === null; tries++) {
			if (await answers(port)) {
				// Turned off while it was starting.
				if (this.open_?.child !== child) break
				this.onChange(server.name)
				return this.open_.proxy
			}
			await new Promise((resolve) => setTimeout(resolve, 100))
		}
		if (this.open_?.child === child) this.stop()
		throw new Error('sing-box did not start.')
	}

	private stop(): void {
		if (!this.open_) return
		const { child } = this.open_
		this.open_ = null
		child.kill()
		this.onChange(null)
	}

	close(): void {
		clearTimeout(this.idle)
		this.stop()
	}
}
