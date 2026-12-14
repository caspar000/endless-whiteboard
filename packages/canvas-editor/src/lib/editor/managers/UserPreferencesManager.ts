import { atom, computed } from '@tldraw/state'
import { warnDeprecatedGetter } from '@tldraw/utils'
import {
	TLUserPreferences,
	defaultUserPreferences,
	userPrefersDarkUI,
} from '../../config/TLUserPreferences'
import { TLUser } from '../../config/createTLUser'

export class UserPreferencesManager {
	constructor(private readonly user: TLUser, private readonly inferDarkMode: boolean) {}

	updateUserPreferences = (userPreferences: Partial<TLUserPreferences>) => {
		this.user.setUserPreferences({
			...this.user.userPreferences.get(),
			// The 2023 dark-mode toggle sets `isDarkMode`; it should win over an earlier colour scheme.
			...('isDarkMode' in userPreferences && !('colorScheme' in userPreferences)
				? { colorScheme: null }
				: {}),
			...userPreferences,
		})
	}
	@computed getUserPreferences() {
		return {
			id: this.getId(),
			name: this.getName(),
			locale: this.getLocale(),
			color: this.getColor(),
			isDarkMode: this.getIsDarkMode(),
			animationSpeed: this.getAnimationSpeed(),
			isSnapMode: this.getIsSnapMode(),
		}
	}
	/**
	 * @deprecated use `getUserPreferences` instead
	 */
	// eslint-disable-next-line no-restricted-syntax
	get userPreferences() {
		warnDeprecatedGetter('userPreferences')
		return this.getUserPreferences()
	}

	/** Set while this editor alone is drawn in a theme other than the person's (`setDarkModeOverride`). */
	private readonly darkModeOverride = atom<boolean | null>('darkModeOverride', null)

	/**
	 * Draws this editor, and no other, dark or light whatever the preference says, until set back to
	 * `null`. Not saved. For drawing a hidden board in the other theme, which the preference, shared by
	 * every editor, can't do without changing the board on screen too. @public
	 */
	setDarkModeOverride(isDarkMode: boolean | null) {
		this.darkModeOverride.set(isDarkMode)
	}

	/** Whether this editor is being drawn in a theme of its own (`setDarkModeOverride`). @public */
	getIsDarkModeOverridden(): boolean {
		return this.darkModeOverride.get() !== null
	}

	@computed getIsDarkMode() {
		const override = this.darkModeOverride.get()
		if (override !== null) return override
		const { colorScheme, isDarkMode } = this.user.userPreferences.get()
		if (colorScheme === 'dark') return true
		if (colorScheme === 'light') return false
		if (colorScheme === 'system') return userPrefersDarkUI()
		return isDarkMode ?? (this.inferDarkMode ? userPrefersDarkUI() : false)
	}

	/** The colour scheme chosen: light, dark or the system's. @public */
	@computed getColorScheme(): 'light' | 'dark' | 'system' {
		const { colorScheme, isDarkMode } = this.user.userPreferences.get()
		return colorScheme ?? (isDarkMode === true ? 'dark' : isDarkMode === false ? 'light' : 'system')
	}

	/** Whether the canvas's keyboard shortcuts work. @public */
	@computed getAreKeyboardShortcutsEnabled() {
		return this.user.userPreferences.get().areKeyboardShortcutsEnabled ?? true
	}

	/** What the mouse wheel does, if the person has chosen. @public */
	@computed getWheelBehavior(): 'pan' | 'zoom' | null {
		return this.user.userPreferences.get().wheelBehavior ?? null
	}

	/** Whether wheeling up zooms out rather than in. @public */
	@computed getIsZoomDirectionInverted() {
		return this.user.userPreferences.get().isZoomDirectionInverted ?? false
	}

	/** Whether a click or a brush can select locked shapes. @public */
	@computed getCanSelectLockedShapes() {
		return this.user.userPreferences.get().canSelectLockedShapes ?? false
	}

	/** Pixels per page unit in exported and copied pictures; 2 unless chosen. @public */
	@computed getExportPixelRatio() {
		return this.user.userPreferences.get().exportPixelRatio ?? 2
	}

	/** Whether new shapes keep their size on screen (fork-parity B10). @public */
	@computed getIsDynamicSizeMode() {
		return this.user.userPreferences.get().isDynamicSizeMode ?? false
	}

	/** Whether exports are trimmed to what's drawn. @public */
	@computed getIsExportTrimmed() {
		return this.user.userPreferences.get().isExportTrimmed ?? false
	}

	/**
	 * @deprecated use `getIsDarkMode` instead
	 */
	// eslint-disable-next-line no-restricted-syntax
	get isDarkMode() {
		warnDeprecatedGetter('isDarkMode')
		return this.getIsDarkMode()
	}

	@computed getAnimationSpeed() {
		return this.user.userPreferences.get().animationSpeed ?? defaultUserPreferences.animationSpeed
	}

	/**
	 * @deprecated use `getAnimationSpeed` instead
	 */
	// eslint-disable-next-line no-restricted-syntax
	get animationSpeed() {
		warnDeprecatedGetter('animationSpeed')
		return this.getAnimationSpeed()
	}

	@computed getId() {
		return this.user.userPreferences.get().id
	}

	/**
	 * @deprecated use `getId` instead
	 */
	// eslint-disable-next-line no-restricted-syntax
	get id() {
		warnDeprecatedGetter('id')
		return this.getId()
	}

	@computed getName() {
		return this.user.userPreferences.get().name ?? defaultUserPreferences.name
	}

	/**
	 * @deprecated use `getName` instead
	 */
	// eslint-disable-next-line no-restricted-syntax
	get name() {
		warnDeprecatedGetter('name')
		return this.getName()
	}

	@computed getLocale() {
		return this.user.userPreferences.get().locale ?? defaultUserPreferences.locale
	}

	/**
	 * @deprecated use `getLocale` instead
	 */
	// eslint-disable-next-line no-restricted-syntax
	get locale() {
		warnDeprecatedGetter('locale')
		return this.getLocale()
	}

	@computed getColor() {
		return this.user.userPreferences.get().color ?? defaultUserPreferences.color
	}

	/**
	 * @deprecated use `getColor` instead
	 */
	// eslint-disable-next-line no-restricted-syntax
	get color() {
		warnDeprecatedGetter('color')
		return this.getColor()
	}

	@computed getIsSnapMode() {
		return this.user.userPreferences.get().isSnapMode ?? defaultUserPreferences.isSnapMode
	}

	/**
	 * @deprecated use `getIsSnapMode` instead
	 */
	// eslint-disable-next-line no-restricted-syntax
	get isSnapMode() {
		warnDeprecatedGetter('isSnapMode')
		return this.getIsSnapMode()
	}
}
