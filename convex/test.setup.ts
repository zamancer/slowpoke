/// <reference types="vite/client" />
import { convexTest } from 'convex-test'
import schema from './schema'

// Every Convex module except files with more than one dot (tests, this setup).
export const modules = import.meta.glob('./**/!(*.*.*)*.*s')

export const createTestConvex = () => convexTest(schema, modules)

export type TestConvex = ReturnType<typeof createTestConvex>

export const createUser = async (t: TestConvex, clerkId: string) => {
	const userId = await t.run((ctx) => ctx.db.insert('users', { clerkId }))
	return { userId, asUser: t.withIdentity({ subject: clerkId }) }
}
