export const FIELD_PAGE = 'new-field'

export const openDraft = (id = ''): void => {
	window.location.hash = `#/${FIELD_PAGE}${id && `/${encodeURIComponent(id)}`}`
}
