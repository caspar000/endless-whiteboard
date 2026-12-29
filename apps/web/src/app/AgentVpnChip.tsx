import { useValue } from '@lifeboard/canvas'
import { ShieldCheck, X } from 'lucide-react'
import { stopVpn } from '../agent/bridge'
import { agentVpn } from '../agent/vpn'

/** Shown while videos are fetched through the VPN, with a way to stop it. */
export function AgentVpnChip() {
	const server = useValue(agentVpn)
	if (!server) return null
	return (
		<div className="lb-agent-context" role="status">
			<ShieldCheck size={12} aria-hidden="true" />
			<span
				className="lb-agent-context__label"
				title={`YouTube is limiting this Mac, so videos are fetched through Mullvad: ${server}. Everything else keeps its own connection.`}
			>
				VPN for videos: {server.split(', ').pop()}
			</span>
			<button
				type="button"
				className="lb-agent-context__remove"
				onClick={stopVpn}
				title="Stop using the VPN. It stays off until you ask the agent for it."
				aria-label="Stop using the VPN"
			>
				<X size={11} aria-hidden="true" />
			</button>
		</div>
	)
}
