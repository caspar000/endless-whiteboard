import { describe, expect, it } from 'vitest'
import { titleCase } from './titleCase'

describe('titleCase', () => {
	it.each([
		['Lifts and turnovers', 'Lifts and Turnovers'],
		['One-handed cuts', 'One-Handed Cuts'],
		["Magician's flourishes", "Magician's Flourishes"],
		['The ten-to-twenty force', 'The Ten-to-Twenty Force'],
		['Controlling the top stock with a riffle shuffle', 'Controlling the Top Stock with a Riffle Shuffle'],
		['Volkov: the head', 'Volkov: The Head'],
		['Figure Phase IV (painting)', 'Figure Phase IV (Painting)'],
		['Ahead of the 8 ball', 'Ahead of the 8 Ball'],
		['The top palm (Card College 1, ch. 12, p. 183)', 'The Top Palm (Card College 1, ch. 12, p. 183)'],
		['Eleven-foot shot (p. 58)', 'Eleven-Foot Shot (p. 58)'],
		['cutlerylover: basic fanning', 'cutlerylover: Basic Fanning'],
		['Warming up', 'Warming Up'],
		['5 km run', '5 km Run'],
		['The in-jog and the step', 'The In-Jog and the Step'],
	])('%s', (name, titled) => expect(titleCase(name)).toBe(titled))

	it.each(['WERM', 'L-X Interpolation', '0G Ladder', 'iPad', 'Cards as Weapons, p. 46', '', 'Arms/Legs'])('leaves %s', (name) => expect(titleCase(name)).toBe(name))

	it('raises only the first word where there is no title case', () => {
		expect(titleCase('основни движения')).toBe('Основни движения')
	})
})
