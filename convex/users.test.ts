import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import { createTestConvex } from './test.setup'

const CLERK_ID = 'clerk_user'

describe('users.upsertFromClerk', () => {
	it('creates the user on first sign-in and updates it afterwards', async () => {
		const t = createTestConvex()
		const asUser = t.withIdentity({ subject: CLERK_ID })

		const createdId = await asUser.mutation(api.users.upsertFromClerk, {
			clerkId: CLERK_ID,
			name: 'Ada',
		})
		const updatedId = await asUser.mutation(api.users.upsertFromClerk, {
			clerkId: CLERK_ID,
			name: 'Ada Lovelace',
		})

		expect(updatedId).toEqual(createdId)
		expect(await asUser.query(api.users.current, {})).toMatchObject({
			_id: createdId,
			name: 'Ada Lovelace',
		})
	})

	it('rejects unauthenticated callers', async () => {
		const t = createTestConvex()
		await expect(
			t.mutation(api.users.upsertFromClerk, { clerkId: CLERK_ID }),
		).rejects.toThrow('Not authenticated')
	})

	it('rejects a clerkId that does not match the identity', async () => {
		const t = createTestConvex()
		await expect(
			t
				.withIdentity({ subject: CLERK_ID })
				.mutation(api.users.upsertFromClerk, { clerkId: 'someone_else' }),
		).rejects.toThrow('Unauthorized: clerkId mismatch')
	})
})

describe('users.current', () => {
	it('throws when the identity has no user record yet', async () => {
		const t = createTestConvex()
		await expect(
			t.withIdentity({ subject: CLERK_ID }).query(api.users.current, {}),
		).rejects.toThrow('User not found in database')
	})
})
