import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import { createTestConvex, createUser, type TestConvex } from './test.setup'

const CONTENT_ID = 'quiz-big-o'

const quizArgs = (contentId: string) => ({
	contentId,
	type: 'multiple-choice',
	category: 'dsa',
	subcategory: 'complexity',
	difficulty: 'easy' as const,
	tags: ['big-o'],
	version: '1',
	title: 'Big O basics',
	questions: [
		{
			question: 'What is the time complexity of binary search?',
			options: [
				{ label: 'A', text: 'O(n)' },
				{ label: 'B', text: 'O(log n)' },
			],
			answer: 'B',
			explanation: 'The search space is halved on every step.',
		},
	],
})

const setup = async () => {
	const t = createTestConvex()
	const owner = await createUser(t, 'clerk_owner')
	const other = await createUser(t, 'clerk_other')
	return { t, owner, other }
}

const getQuiz = (t: TestConvex, contentId: string) =>
	t.query(api.quizContent.getByContentId, { contentId })

describe('quizContent.create', () => {
	it('stores a draft owned by the caller', async () => {
		const { t, owner } = await setup()
		await owner.asUser.mutation(api.quizContent.create, quizArgs(CONTENT_ID))

		const quiz = await getQuiz(t, CONTENT_ID)
		expect(quiz).toMatchObject({ status: 'draft', createdBy: owner.userId })
	})

	it('rejects unauthenticated callers', async () => {
		const { t } = await setup()
		await expect(
			t.mutation(api.quizContent.create, quizArgs(CONTENT_ID)),
		).rejects.toThrow('Not authenticated')
	})

	it('rejects a duplicate content ID', async () => {
		const { owner, other } = await setup()
		await owner.asUser.mutation(api.quizContent.create, quizArgs(CONTENT_ID))
		await expect(
			other.asUser.mutation(api.quizContent.create, quizArgs(CONTENT_ID)),
		).rejects.toThrow('A quiz with this content ID already exists')
	})
})

describe('quizContent drafts', () => {
	it('lists and returns drafts only to their owner', async () => {
		const { t, owner, other } = await setup()
		await owner.asUser.mutation(api.quizContent.create, quizArgs(CONTENT_ID))

		expect(
			await owner.asUser.query(api.quizContent.listDrafts, {}),
		).toHaveLength(1)
		expect(await other.asUser.query(api.quizContent.listDrafts, {})).toEqual([])
		expect(
			await other.asUser.query(api.quizContent.getDraft, {
				contentId: CONTENT_ID,
			}),
		).toBeNull()
		expect(await t.query(api.quizContent.list, {})).toEqual([])
	})

	it('lets the owner update draft fields', async () => {
		const { t, owner } = await setup()
		await owner.asUser.mutation(api.quizContent.create, quizArgs(CONTENT_ID))
		await owner.asUser.mutation(api.quizContent.updateDraft, {
			contentId: CONTENT_ID,
			title: 'Big O, revisited',
			difficulty: 'medium',
		})

		const quiz = await getQuiz(t, CONTENT_ID)
		expect(quiz).toMatchObject({
			title: 'Big O, revisited',
			difficulty: 'medium',
			category: 'dsa',
		})
	})

	it('rejects updates from another user', async () => {
		const { owner, other } = await setup()
		await owner.asUser.mutation(api.quizContent.create, quizArgs(CONTENT_ID))
		await expect(
			other.asUser.mutation(api.quizContent.updateDraft, {
				contentId: CONTENT_ID,
				title: 'Hijacked',
			}),
		).rejects.toThrow('Not authorized to edit this draft')
	})
})

describe('quizContent.publish', () => {
	it('publishes a valid draft so it appears in the public list', async () => {
		const { t, owner } = await setup()
		await owner.asUser.mutation(api.quizContent.create, quizArgs(CONTENT_ID))
		await owner.asUser.mutation(api.quizContent.publish, {
			contentId: CONTENT_ID,
		})

		const list = await t.query(api.quizContent.list, {})
		expect(list.map((q) => q.contentId)).toEqual([CONTENT_ID])
		await expect(
			owner.asUser.mutation(api.quizContent.updateDraft, {
				contentId: CONTENT_ID,
				title: 'Too late',
			}),
		).rejects.toThrow('Only drafts can be edited')
	})

	it('rejects publishing from another user', async () => {
		const { owner, other } = await setup()
		await owner.asUser.mutation(api.quizContent.create, quizArgs(CONTENT_ID))
		await expect(
			other.asUser.mutation(api.quizContent.publish, { contentId: CONTENT_ID }),
		).rejects.toThrow('Not authorized to publish this draft')
	})

	it('rejects a draft without questions', async () => {
		const { owner } = await setup()
		await owner.asUser.mutation(api.quizContent.create, {
			...quizArgs(CONTENT_ID),
			questions: [],
		})
		await expect(
			owner.asUser.mutation(api.quizContent.publish, { contentId: CONTENT_ID }),
		).rejects.toThrow('Quiz must have at least one question before publishing')
	})
})

describe('quizContent.remove', () => {
	it('deletes the quiz with its sessions and answers', async () => {
		const { t, owner } = await setup()
		await owner.asUser.mutation(api.quizContent.create, quizArgs(CONTENT_ID))
		const sessionId = await owner.asUser.mutation(api.quizSessions.start, {
			quizId: CONTENT_ID,
			questionOrder: [0],
			totalQuestions: 1,
			verificationEnabled: false,
			contentHash: 'hash',
		})
		await owner.asUser.mutation(api.quizAnswers.saveAnswer, {
			sessionId,
			questionIndex: 0,
			orderPosition: 0,
			selectedAnswer: 'B',
			justification: 'Halving',
			isCorrect: true,
		})

		await owner.asUser.mutation(api.quizContent.remove, {
			contentId: CONTENT_ID,
		})

		expect(await getQuiz(t, CONTENT_ID)).toBeNull()
		const remaining = await t.run(async (ctx) => ({
			sessions: await ctx.db.query('quizSessions').collect(),
			answers: await ctx.db.query('quizAnswers').collect(),
		}))
		expect(remaining).toEqual({ sessions: [], answers: [] })
	})

	it('throws when the quiz does not exist', async () => {
		const { owner } = await setup()
		await expect(
			owner.asUser.mutation(api.quizContent.remove, { contentId: 'missing' }),
		).rejects.toThrow('Quiz not found')
	})
})
