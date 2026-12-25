import { GoogleGenAI, ThinkingLevel } from '@google/genai'
import { z } from 'zod'
import { generateHabitSuggestions } from './habitSuggestions.js'

const text = (length) => z.string().trim().min(1).max(length)
  .refine((value) => !/[\d%]/.test(value), 'Commentary must not invent numerical statistics.')
export const reportSchema = z.strictObject({
  summary: text(500),
  wins: z.array(text(200)).min(1).max(3),
  reflection: text(300),
  nextStep: text(200),
})
const responseJsonSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    summary: { type: 'string' },
    wins: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string' } },
    reflection: { type: 'string' }, nextStep: { type: 'string' },
  },
  required: ['summary', 'wins', 'reflection', 'nextStep'],
}
const instruction = `Write a short, kind habit-tracking reflection using only the supplied aggregate totals.
The seven-day review includes today, which is still open. Flexible recorded dates are not daily requirements.
Current calendar-week goals are Monday-to-Sunday goals, not rolling seven-day goals, and still have time.
Do not calculate or invent statistics, rates, streaks, dates, numbers, or percentages. Use qualitative words only.
Do not infer why progress happened, the person's identity, habit names, goals, health, or mental state.
Do not diagnose, give medical advice, shame, promise outcomes, or claim to have changed anything.
Suggest only a small optional routine-organising step for the person to consider themselves.
Missing or empty data is not evidence of failure. Return only the requested JSON fields.`

export function createWeeklyReporter({ apiKey, model = 'gemini-3.8-flash', client } = {}) {
  if (typeof apiKey !== 'string' || !apiKey.trim() || !/^gemini-[a-z0-9.-]{1,70}$/.test(model)) return null
  const ai = client ?? new GoogleGenAI({
    apiKey: apiKey.trim(), vertexai: false,
    httpOptions: { timeout: 8000, retryOptions: { attempts: 1 } },
  })
  return {
    suggest(inputs) { return generateHabitSuggestions(ai, model, inputs) },
    async generate(totals) {
      const response = await ai.models.generateContent({
        model, contents: JSON.stringify(totals),
        config: {
          systemInstruction: instruction,
          responseMimeType: 'application/json', responseJsonSchema,
          maxOutputTokens: 1024, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          automaticContinuation: false, store: false,
          abortSignal: AbortSignal.timeout(8000),
        },
      })
      if (response.candidates?.[0]?.finishReason !== 'STOP'
        || typeof response.text !== 'string' || response.text.length > 6000) throw new Error('Unusable AI report.')
      return reportSchema.parse(JSON.parse(response.text))
    },
  }
}
