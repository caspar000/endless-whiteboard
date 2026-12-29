import { atom } from '@lifeboard/canvas'

/** The VPN server the host is fetching videos through, or null while it uses none. */
export const agentVpn = atom<string | null>('lifeboard:agent-vpn', null)
