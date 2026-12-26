import { fileURLToPath } from 'node:url'
import { defineConfig } from 'rolldown'

const packages = fileURLToPath(new URL('../../packages', import.meta.url))

export default defineConfig([
	{
		input: { main: 'src/main.ts' },
		platform: 'node',
		external: ['electron'],
		output: { dir: 'dist', format: 'esm', sourcemap: true, cleanDir: true },
	},
	{
		// The agent host, from its source and with everything it needs in the one file.
		input: { 'agent-host': `${packages}/agent-host/src/index.ts` },
		platform: 'node',
		resolve: {
			alias: { '@lifeboard/mcp-server': `${packages}/mcp-server/src` },
			extensionAlias: { '.js': ['.ts', '.js'] },
		},
		output: { dir: 'dist', format: 'esm', sourcemap: true, codeSplitting: false },
	},
	{
		// A sandboxed preload can only be CommonJS, and only one file.
		input: { preload: 'src/preload.ts' },
		platform: 'node',
		external: ['electron'],
		output: { dir: 'dist', format: 'cjs', entryFileNames: '[name].cjs', sourcemap: true },
	},
])
