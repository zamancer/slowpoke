/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import contentCollections from '@content-collections/vite'
import netlify from '@netlify/vite-plugin-tanstack-start'
import tailwindcss from '@tailwindcss/vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import viteTsConfigPaths from 'vite-tsconfig-paths'
import { configDefaults } from 'vitest/config'

const config = defineConfig({
	resolve: {
		alias: {
			'@': fileURLToPath(new URL('./src', import.meta.url)),
		},
	},
	plugins: [
		contentCollections(),
		devtools(),
		netlify(),
		// this is the plugin that enables path aliases
		viteTsConfigPaths({
			projects: ['./tsconfig.json'],
		}),
		tailwindcss(),
		tanstackStart(),
		viteReact(),
	],
	test: {
		// Convex functions are tested separately with `pnpm test:convex`
		exclude: [...configDefaults.exclude, 'convex/**'],
	},
})

export default config
