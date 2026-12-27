import { getIconBridge } from '@lifeboard/node-kit'
import { BookOpen, Check, Circle, Flag, Lock, Star, type LucideIcon } from 'lucide-react'
import type { SkillShape } from '../board'
import type { SkillLook } from '../skill/look'

/** What a skill node says on its hexagon, which the ground draws (paint.ts): a sign, its name and how it stands. */
export function HexSkill({ shape, look, picture }: { shape: SkillShape; look: SkillLook; picture: string | null }) {
	const { kind, name, icon } = shape.props
	const { Icon } = getIconBridge()
	const Sign = signOf(kind, look)
	const dark = kind === 'pillar' || kind === 'mastery' || kind === 'root'
	return (
		<div className={`lb-hexnode lb-hexnode--${look.state}${dark ? ' lb-hexnode--dark' : ''}${kind === 'mastery' || kind === 'root' ? ' lb-hexnode--middle' : ''}${look.aside ? ' lb-hexnode--aside' : ''}`}>
			{picture && <img className="lb-hexnode__picture" src={picture} alt="" draggable={false} />}
			{!picture && <span className="lb-hexnode__sign">{icon ? <Icon name={icon} size={dark ? 30 : 20} /> : <Sign size={17} strokeWidth={2.4} aria-hidden />}</span>}
			<span className="lb-hexnode__name">{name || 'Unnamed Skill'}</span>
			<span className="lb-hexnode__caption">{look.caption}</span>
		</div>
	)
}

function signOf(kind: string, look: SkillLook): LucideIcon {
	if (kind === 'keystone') return Flag
	if (kind === 'theory') return BookOpen
	if (look.level === 2) return Star
	return look.state === 'unlocked' ? Check : look.state === 'available' ? Circle : Lock
}
