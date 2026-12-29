import { useValue } from '@lifeboard/canvas'
import type { ExtensionWindowProps } from '@lifeboard/node-kit'
import { clock } from './days'
import { Routines } from './Routines'
import { Runner, useSeconds } from './Runner'
import { boardOf, getSession, type Session } from './session'
import { Summary } from './Summary'
import './practice.css'

/** The practice window: which routine, the session, and what came of it. */
export default function SessionWindow({ params }: ExtensionWindowProps) {
	const session = useValue('lifeboard:practice-running', getSession, [])
	const board = boardOf(params)
	if (!session) return <Routines key={`${board?.roots ?? ''} ${params.routine ?? ''}`} chosen={params.routine} {...(board ? { board } : {})} />
	return session.over ? <Summary session={session} /> : <Runner session={session} />
}

/** On the bar while the window is minimised: the step's time. */
export function SessionBar() {
	const session = useValue('lifeboard:practice-running', getSession, [])
	return session && !session.over ? <BarClock session={session} /> : null
}

const BarClock = ({ session }: { session: Session }) => <time className="lb-prac-dim">{clock(useSeconds(session))}</time>
