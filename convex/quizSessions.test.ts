import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { createTestConvex, createUser } from './test.setup'

const QUIZ_ID = 'quiz-big-o'
const LOCAL_DATE = '2026-01-15'
const QUESTION_ORDER = [1, 0]

type AsUser = Awaited<ReturnType<typeof createUser>>['asUser']

const setup = async () => {
	const t = createTestConvex()
	const owner = await createUser(t, 'clerk_owner')
	const other = await createUser(t, 'clerk_other')
	const sessionId = await owner.asUser.mutation(api.quizSessions.start, {
		quizId: QUIZ_ID,
		questionOrder: QUESTION_ORDER,
		totalQuestions: QUESTION_ORDER.length,
		verificationEnabled: true,
		contentHash: 'hash',
	})
	return { t, owner, other, sessionId }
}

const answerAt = (
	asUser: AsUser,
	sessionId: Id<'quizSessions'>,
	answer: {
		orderPosition: number
		isCorrect: boolean
		verdict?: 'PASS' | 'FAIL'
	},
) =>
	asUser.mutation(api.quizAnswers.saveAnswer, {
		sessionId,
		questionIndex: QUESTION_ORDER[answer.orderPosition],
		orderPosition: answer.orderPosition,
		selectedAnswer: 'A',
		justification: 'Because',
		isCorrect: answer.isCorrect,
		aiVerification: answer.verdict && {
			verdict: answer.verdict,
			explanation: 'Checked',
			status: 'complete',
		},
	})

describe('quizSessions.start', () => {
	it('starts an in-progress session for the caller', async () => {
		const { owner, sessionId } = await setup()
		const active = await owner.asUser.query(api.quizSessions.getActiveSession, {
			quizId: QUIZ_ID,
		})
		expect(active).toMatchObject({
			_id: sessionId,
			userId: owner.userId,
			status: 'in_progress',
			currentQuestionIndex: 0,
		})
	})

	it('hides the session from other users', async () => {
		const { other, sessionId } = await setup()
		await expect(
			other.asUser.query(api.quizSessions.getSession, { sessionId }),
		).rejects.toThrow('Unauthorized: not session owner')
		await expect(
			answerAt(other.asUser, sessionId, { orderPosition: 0, isCorrect: true }),
		).rejects.toThrow('Unauthorized: not session owner')
	})
})

describe('quizSessions.complete', () => {
	it('scores with the AI verdict, falls back to isCorrect and records daily activity', async () => {
		const { t, owner, sessionId } = await setup()
		await answerAt(owner.asUser, sessionId, {
			orderPosition: 0,
			isCorrect: false,
			verdict: 'PASS',
		})
		await answerAt(owner.asUser, sessionId, {
			orderPosition: 1,
			isCorrect: true,
		})

		const result = await owner.asUser.mutation(api.quizSessions.complete, {
			sessionId,
			localDate: LOCAL_DATE,
		})

		expect(result).toEqual({ correctCount: QUESTION_ORDER.length })
		const activity = await t.run((ctx) =>
			ctx.db.query('dailyActivity').collect(),
		)
		expect(activity).toMatchObject([
			{ userId: owner.userId, date: LOCAL_DATE, quizCompleted: true },
		])
		await expect(
			owner.asUser.mutation(api.quizSessions.complete, { sessionId }),
		).rejects.toThrow('Session is not in progress')
	})

	it('rejects completion by another user', async () => {
		const { other, sessionId } = await setup()
		await expect(
			other.asUser.mutation(api.quizSessions.complete, { sessionId }),
		).rejects.toThrow('Unauthorized: not session owner')
	})
})

describe('quizSessions progress and answers', () => {
	it('rejects an out-of-bounds question index', async () => {
		const { owner, sessionId } = await setup()
		await expect(
			owner.asUser.mutation(api.quizSessions.updateProgress, {
				sessionId,
				currentQuestionIndex: QUESTION_ORDER.length,
			}),
		).rejects.toThrow('Invalid question index: out of bounds')
	})

	it('rejects an answer whose position does not match the question order', async () => {
		const { owner, sessionId } = await setup()
		await expect(
			owner.asUser.mutation(api.quizAnswers.saveAnswer, {
				sessionId,
				questionIndex: QUESTION_ORDER[0],
				orderPosition: 1,
				selectedAnswer: 'A',
				justification: 'Because',
				isCorrect: true,
			}),
		).rejects.toThrow('Invalid answer mapping')
	})

	it('overwrites an earlier answer to the same question', async () => {
		const { owner, sessionId } = await setup()
		await answerAt(owner.asUser, sessionId, {
			orderPosition: 0,
			isCorrect: false,
		})
		await answerAt(owner.asUser, sessionId, {
			orderPosition: 0,
			isCorrect: true,
		})

		const answers = await owner.asUser.query(api.quizAnswers.listBySession, {
			sessionId,
		})
		expect(answers).toHaveLength(1)
		expect(answers[0].isCorrect).toBe(true)
	})
})
