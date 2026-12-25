import { defineConfig } from 'rolldown'

export default defineConfig([
	{
		input: { main: 'src/main.ts' },
		platform: 'node',
		external: ['electron'],
		output: { dir: 'dist', format: 'esm', sourcemap: true, cleanDir: true },
	},
	{
		// A sandboxed preload can only be CommonJS, and only one file.
		input: { preload: 'src/preload.ts' },
		platform: 'node',
		external: ['electron'],
		output: { dir: 'dist', format: 'cjs', entryFileNames: '[name].cjs', sourcemap: true },
	},
])
