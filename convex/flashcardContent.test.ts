import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import { createTestConvex, createUser } from './test.setup'

const CONTENT_ID = 'flashcards-big-o'

const flashcardArgs = (contentId: string) => ({
	contentId,
	category: 'dsa',
	subcategory: 'complexity',
	difficulty: 'easy' as const,
	tags: ['big-o'],
	version: '1',
	title: 'Big O flashcards',
	cards: [
		{ front: 'Binary search', back: 'O(log n)' },
		{ front: 'Linear search', back: 'O(n)' },
	],
})

const setup = async () => {
	const t = createTestConvex()
	const owner = await createUser(t, 'clerk_owner')
	const other = await createUser(t, 'clerk_other')
	return { t, owner, other }
}

describe('flashcardContent.create', () => {
	it('stores the group owned by the caller', async () => {
		const { t, owner } = await setup()
		await owner.asUser.mutation(
			api.flashcardContent.create,
			flashcardArgs(CONTENT_ID),
		)

		const group = await t.query(api.flashcardContent.getByContentId, {
			contentId: CONTENT_ID,
		})
		expect(group).toMatchObject({
			title: 'Big O flashcards',
			createdBy: owner.userId,
		})
		expect(await t.query(api.flashcardContent.list, {})).toHaveLength(1)
	})

	it('rejects unauthenticated callers', async () => {
		const { t } = await setup()
		await expect(
			t.mutation(api.flashcardContent.create, flashcardArgs(CONTENT_ID)),
		).rejects.toThrow('Not authenticated')
	})

	it('rejects a duplicate content ID', async () => {
		const { owner, other } = await setup()
		await owner.asUser.mutation(
			api.flashcardContent.create,
			flashcardArgs(CONTENT_ID),
		)
		await expect(
			other.asUser.mutation(
				api.flashcardContent.create,
				flashcardArgs(CONTENT_ID),
			),
		).rejects.toThrow('A flashcard group with this content ID already exists')
	})
})

describe('flashcardContent.remove', () => {
	it('deletes the group with its sessions and reveals', async () => {
		const { t, owner } = await setup()
		await owner.asUser.mutation(
			api.flashcardContent.create,
			flashcardArgs(CONTENT_ID),
		)
		const sessionId = await owner.asUser.mutation(api.flashcardSessions.start, {
			groupId: CONTENT_ID,
			totalCards: 2,
		})
		await owner.asUser.mutation(api.flashcardReveals.revealCard, {
			sessionId,
			cardIndex: 0,
		})

		await owner.asUser.mutation(api.flashcardContent.remove, {
			contentId: CONTENT_ID,
		})

		const remaining = await t.run(async (ctx) => ({
			groups: await ctx.db.query('flashcardContent').collect(),
			sessions: await ctx.db.query('flashcardSessions').collect(),
			reveals: await ctx.db.query('flashcardReveals').collect(),
		}))
		expect(remaining).toEqual({ groups: [], sessions: [], reveals: [] })
	})

	it('requires authentication', async () => {
		const { t, owner } = await setup()
		await owner.asUser.mutation(
			api.flashcardContent.create,
			flashcardArgs(CONTENT_ID),
		)
		await expect(
			t.mutation(api.flashcardContent.remove, { contentId: CONTENT_ID }),
		).rejects.toThrow('Not authenticated')
	})

	it('throws when the group does not exist', async () => {
		const { owner } = await setup()
		await expect(
			owner.asUser.mutation(api.flashcardContent.remove, {
				contentId: 'missing',
			}),
		).rejects.toThrow('Flashcard group not found')
	})
})
