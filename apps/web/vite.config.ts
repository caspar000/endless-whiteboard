import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { visualizer } from 'rollup-plugin-visualizer'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { agentHostPlugin } from './vite/agentHost'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
	version: string
}

export default defineConfig({
	define: {
		__APP_VERSION__: JSON.stringify(pkg.version),
		// Changes with every build: what the GPU layer keeps of each shape between sessions is kept for
		// one build, as styles (and so what a shape looks like) can change from one to the next.
		__BUILD_ID__: JSON.stringify(Date.now().toString(36)),
	},
	plugins: [
		react(),
		// Starts the in-app agent's host process with the dev server, so the panel needs no setup.
		agentHostPlugin(),
		VitePWA({
			registerType: 'prompt',
			includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
			manifest: {
				name: 'Lifeboard',
				short_name: 'Lifeboard',
				description: 'An endless whiteboard where every element is a typed node.',
				theme_color: '#101012',
				background_color: '#101012',
				display: 'standalone',
				orientation: 'any',
				// A stable identity, so an installed copy stays the same app whatever the start page.
				id: '/',
				scope: '/',
				start_url: '/',
				// Opening it again (its icon, a shortcut) brings back the window already open rather than a
				// second one, which would hold the same boards out of step with it.
				launch_handler: { client_mode: ['focus-existing', 'auto'] },
				categories: ['productivity'],
				// A long press on the icon (a right click in the dock or taskbar on a computer).
				shortcuts: [{ name: 'Today’s page', short_name: 'Today', url: '/#/journal', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }] }],
				icons: [
					{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
					{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
					{
						src: 'icon-512-maskable.png',
						sizes: '512x512',
						type: 'image/png',
						purpose: 'maskable',
					},
				],
			},
			workbox: {
				// tldraw ships large chunks; the default 2 MiB cap would silently drop them from the
				// precache and the app would not actually work offline.
				maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
				globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
				navigateFallback: 'index.html',
				// Served by apps/server, not the app. Answering them from the cache would make the login
				// page unreachable once the service worker is installed.
				navigateFallbackDenylist: [/^\/login/, /^\/logout/, /^\/api\//],
			},
		}),
		// Writes stats.html on build so bundle growth is visible (§7).
		visualizer({ filename: 'stats.html', gzipSize: true, template: 'treemap' }),
	],
	build: {
		target: 'es2022',
		sourcemap: true,
	},
	server: {
		// Oritask's agent machines reach the dev server under these names: <task>-web.sofia.test on
		// the machine, and the machine's tailnet name for a preview. Vite refuses other hosts.
		allowedHosts: ['.sofia.test', '.ts.net'],
		// Opt-in, so plain `pnpm dev` stays the local-only app with no server to reach: run apps/server
		// with LIFEBOARD_INSECURE_COOKIES=1, then `LIFEBOARD_SERVER_URL=http://127.0.0.1:8790 pnpm dev`.
		...(process.env.LIFEBOARD_SERVER_URL
			? {
					proxy: Object.fromEntries(
						['/api', '/login', '/logout'].map((path) => [
							path,
							{ target: process.env.LIFEBOARD_SERVER_URL, ws: true },
						])
					),
				}
			: {}),
	},
})
