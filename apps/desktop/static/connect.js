// The page the app shows when it has nothing from the server to show yet, or when the menu asks for
// another server. `lifeboardConnect` comes from src/preload.ts.
const form = document.querySelector('form')
const button = document.querySelector('button')
const alert = document.querySelector('[role="alert"]')

void window.lifeboardConnect.state().then(({ server, failed }) => {
	form.elements.address.value = server
	document.querySelector('h1').textContent = failed ? 'Can’t reach your server' : 'Choose your server'
	document.querySelector('#why').textContent = failed
		? 'Lifeboard loads from your server the first time it opens. After that it also works offline.'
		: 'Lifeboard keeps your boards on this server.'
	button.textContent = failed ? 'Retry' : 'Connect'
	button.focus()
})

form.addEventListener('submit', async (event) => {
	event.preventDefault()
	button.disabled = true
	alert.textContent = ''
	// On success the window moves to the server, and this page with it.
	alert.textContent = (await window.lifeboardConnect.connect(form.elements.address.value)) ?? ''
	button.disabled = false
})
