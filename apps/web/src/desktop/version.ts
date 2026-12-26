/** Whether `version` comes before `minimum`, number by number: 0.9.0 is before 0.10.0. The desktop app uses it too. */
export function isOlder(version: string, minimum: string): boolean {
	return version.localeCompare(minimum, 'en', { numeric: true }) < 0
}
