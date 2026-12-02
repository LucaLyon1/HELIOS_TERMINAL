/** Gemini provider (Google GenAI SDK, streaming manual tool loop). Fallback for Claude. */
import { type Content, GoogleGenAI, type Part } from '@google/genai'
import { z } from 'zod'

import {
  type AnalystConversation,
  type AnalystTool,
  type LlmProvider,
  LlmRefusal,
  type TurnCallbacks,
} from './types'

// Live check 2026-12-02 (free-tier key): gemini-pro-latest → 429 (no free Pro quota),
// gemini-flash-latest → 503 (overloaded), gemini-2.5-flash → closed to new users,
// gemini-3.5-flash → works but 85 s per turn, gemini-3.5-flash-lite → works in 17 s.
// Override with GEMINI_MODEL (e.g. gemini-3.5-flash, or gemini-pro-latest on a paid key).
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
const MAX_STEPS = 12 // tool-loop iterations per user turn
const PARAGRAPH = '\n\n'
const BLOCKED = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'])

class GeminiConversation implements AnalystConversation {
  private readonly contents: Content[] = []
  private readonly declarations

  constructor(
    private readonly ai: GoogleGenAI,
    private readonly system: string,
    private readonly tools: AnalystTool[]
  ) {
    this.declarations = tools.map(t => ({
      name: t.name,
      description: t.description,
      parametersJsonSchema: z.toJSONSchema(t.input),
    }))
  }

  async send(userText: string, cb: TurnCallbacks, signal?: AbortSignal) {
    const checkpoint = this.contents.length
    this.contents.push({ role: 'user', parts: [{ text: userText }] })
    try {
      return await this.loop(cb, signal)
    } catch (err) {
      // Drop the failed turn so the history stays a clean, append-only prefix.
      this.contents.length = checkpoint
      throw err
    }
  }

  private async loop(cb: TurnCallbacks, signal?: AbortSignal) {
    let text = ''
    for (let step = 0; step < MAX_STEPS; step++) {
      const stream = await this.ai.models.generateContentStream({
        model: MODEL,
        contents: this.contents,
        config: {
          systemInstruction: this.system,
          tools: [{ functionDeclarations: this.declarations }],
          abortSignal: signal,
        },
      })
      // Keep every part as returned (incl. thought signatures, which Gemini needs back).
      const parts: Part[] = []
      let iterationStarted = false
      let finish: string | undefined
      for await (const chunk of stream) {
        const cand = chunk.candidates?.[0]
        finish = cand?.finishReason ?? finish
        if (chunk.promptFeedback?.blockReason)
          throw new LlmRefusal(
            `Gemini blocked the request (${chunk.promptFeedback.blockReason}).`
          )
        for (const part of cand?.content?.parts ?? []) {
          parts.push(part)
          if (part.text && !part.thought) {
            if (!iterationStarted && text && !text.endsWith('\n')) {
              text += PARAGRAPH
              cb.onText(PARAGRAPH)
            }
            iterationStarted = true
            text += part.text
            cb.onText(part.text)
          }
        }
      }
      if (finish && BLOCKED.has(finish))
        throw new LlmRefusal(`Gemini declined this request (${finish}).`)
      this.contents.push({ role: 'model', parts })

      const calls = parts.flatMap(p => (p.functionCall ? [p.functionCall] : []))
      if (calls.length === 0) return { text }
      // Parallel tool calls: run concurrently, answer all in one user turn.
      const responses = await Promise.all(
        calls.map((c, i) => this.runTool(c, `${step}-${i}`, cb))
      )
      this.contents.push({ role: 'user', parts: responses })
    }
    throw new Error(`Analyst exceeded ${MAX_STEPS} tool steps`)
  }

  private async runTool(
    call: { id?: string; name?: string; args?: Record<string, unknown> },
    fallbackId: string,
    cb: TurnCallbacks
  ): Promise<Part> {
    const id = call.id ?? `gemini-${fallbackId}`
    const name = call.name ?? ''
    const tool = this.tools.find(t => t.name === name)
    cb.onToolStart(id, name, call.args ?? {})
    const reply = (ok: boolean, content: string): Part => {
      cb.onToolEnd(id, ok, content)
      return {
        functionResponse: {
          id: call.id,
          name,
          response: ok ? { output: content } : { error: content },
        },
      }
    }
    if (!tool) return reply(false, `Unknown tool ${name}`)
    const parsed = tool.input.safeParse(call.args ?? {})
    if (!parsed.success)
      return reply(
        false,
        JSON.stringify({ INVALID_INPUT: parsed.error.issues })
      )
    try {
      return reply(true, await tool.run(parsed.data))
    } catch (err) {
      return reply(false, (err as Error).message)
    }
  }
}

export class GeminiProvider implements LlmProvider {
  readonly name = 'gemini'
  // GEMINI_API_KEY from <repo>/.env (main process only).
  // v1beta: the *-latest aliases and JSON-schema tool parameters are only served there.
  private readonly ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    apiVersion: 'v1beta',
  })

  createConversation(
    system: string,
    tools: AnalystTool[]
  ): AnalystConversation {
    return new GeminiConversation(this.ai, system, tools)
  }

  async structured<T>({
    system,
    user,
    schema,
  }: {
    system: string
    user: string
    schema: z.ZodType<T>
  }) {
    const res = await this.ai.models.generateContent({
      model: MODEL,
      contents: user,
      config: {
        systemInstruction: system,
        responseMimeType: 'application/json',
        responseJsonSchema: z.toJSONSchema(schema),
      },
    })
    const finish = res.candidates?.[0]?.finishReason
    if (finish && BLOCKED.has(finish))
      throw new LlmRefusal('Gemini declined the layout request.')
    if (!res.text) throw new Error('Gemini returned no structured output')
    return schema.parse(JSON.parse(res.text))
  }
}
