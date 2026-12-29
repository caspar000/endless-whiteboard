import { getIconBridge, titleCase } from '@lifeboard/node-kit'
import { BookOpen, Check, Circle, Flag, Lock, type LucideIcon } from 'lucide-react'
import type { SkillShape } from '../board'
import { GEM_MARKS } from '../ranks'
import type { SkillLook } from '../skill/look'

/** What a skill node says on its hexagon, which the ground draws (paint.ts): a sign, its name and how it stands. */
export function HexSkill({ shape, look, picture }: { shape: SkillShape; look: SkillLook; picture: string | null }) {
	const { kind, name, icon } = shape.props
	const { Icon } = getIconBridge()
	const Sign = signOf(kind, look)
	const large = kind === 'pillar' || kind === 'mastery' || kind === 'root'
	return (
		<div className={`lb-hexnode lb-hexnode--${look.state}${kind === 'mastery' || kind === 'root' ? ' lb-hexnode--middle' : ''}${look.rank === null ? '' : ' lb-hexnode--ranked'}${look.aside ? ' lb-hexnode--aside' : ''}`}>
			{picture && <img className="lb-hexnode__picture" src={picture} alt="" draggable={false} />}
			{!picture && <span className="lb-hexnode__sign">{icon ? <Icon name={icon} size={large ? 30 : 20} /> : look.rank !== null ? <RankMark rank={look.rank} /> : <Sign size={17} strokeWidth={2.4} aria-hidden />}</span>}
			<span className="lb-hexnode__name">{titleCase(name) || 'Unnamed Skill'}</span>
			<span className="lb-hexnode__caption">{look.caption}</span>
		</div>
	)
}

/** The mark of its rank, on a hexagon in that rank's colour. */
const RankMark = ({ rank }: { rank: number }) => (
	<svg width={24} height={24} viewBox="0 0 32 32" fill="none" stroke="currentcolor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
		<path d={GEM_MARKS[rank]} />
	</svg>
)

function signOf(kind: string, look: SkillLook): LucideIcon {
	if (kind === 'keystone') return Flag
	if (kind === 'theory') return BookOpen
	return look.state === 'unlocked' ? Check : look.state === 'available' ? Circle : Lock
}
