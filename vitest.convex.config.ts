import { defineConfig } from 'vitest/config'

// Convex function tests run with convex-test in the edge-runtime environment,
// which is closer to the Convex runtime than jsdom/node.
export default defineConfig({
	test: {
		include: ['convex/**/*.test.ts'],
		environment: 'edge-runtime',
		server: { deps: { inline: ['convex-test'] } },
	},
})
