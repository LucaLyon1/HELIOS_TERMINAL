import type { z } from 'zod'

import { ClaudeProvider } from './claude'
import { GeminiProvider } from './gemini'
import {
  type AnalystConversation,
  type AnalystTool,
  type LlmProvider,
  LlmRefusal,
  type TurnCallbacks,
} from './types'

let provider: LlmProvider | null = null

const FACTORIES: Record<string, () => LlmProvider> = {
  claude: () => new ClaudeProvider(),
  gemini: () => new GeminiProvider(),
}

/** Missing or rejected credentials: stop trying that provider for the session. */
function isAuthError(err: unknown): boolean {
  const e = err as { status?: number; message?: string }
  return (
    e?.status === 401 ||
    e?.status === 403 ||
    /api[_ -]?key|authenticat|credential/i.test(e?.message ?? '')
  )
}

/** A refusal or a user abort is an answer, not an outage: never re-run it elsewhere. */
function shouldFallBack(err: unknown): boolean {
  if (err instanceof LlmRefusal) return false
  return (err as Error)?.name !== 'AbortError'
}

/**
 * Primary provider with a fallback (DECISIONS 2026-12-02). A turn falls back only
 * if the primary failed before streaming any text or starting any tool, so no
 * side effect runs twice. Auth failures make the fallback sticky for the session.
 * The fallback conversation starts without the primary's earlier turns.
 */
class FallbackProvider implements LlmProvider {
  readonly name: string
  private primaryDown = false

  constructor(
    private readonly primary: LlmProvider,
    private readonly secondary: LlmProvider
  ) {
    this.name = `${primary.name}→${secondary.name}`
  }

  createConversation(
    system: string,
    tools: AnalystTool[]
  ): AnalystConversation {
    let first: AnalystConversation | null = null
    let second: AnalystConversation | null = null
    const viaSecondary = (
      text: string,
      cb: TurnCallbacks,
      signal?: AbortSignal
    ) => {
      second ??= this.secondary.createConversation(system, tools)
      return second.send(text, cb, signal)
    }
    return {
      send: async (text, cb, signal) => {
        if (this.primaryDown) return viaSecondary(text, cb, signal)
        let started = false
        const tracked: TurnCallbacks = {
          ...cb,
          onText: d => {
            started = true
            cb.onText(d)
          },
          onToolStart: (...a) => {
            started = true
            cb.onToolStart(...a)
          },
        }
        try {
          first ??= this.primary.createConversation(system, tools)
          return await first.send(text, tracked, signal)
        } catch (err) {
          if (started || !shouldFallBack(err)) throw err
          if (isAuthError(err)) this.primaryDown = true
          cb.onNotice?.(
            `${this.primary.name} unavailable (${(err as Error).message.slice(0, 80)}): answering with ${this.secondary.name}`
          )
          return viaSecondary(text, cb, signal)
        }
      },
    }
  }

  async structured<T>(args: {
    system: string
    user: string
    schema: z.ZodType<T>
  }) {
    if (!this.primaryDown) {
      try {
        return await this.primary.structured(args)
      } catch (err) {
        if (!shouldFallBack(err)) throw err
        if (isAuthError(err)) this.primaryDown = true
      }
    }
    return this.secondary.structured(args)
  }
}

/**
 * LLM_PROVIDER selects the primary (default claude). The fallback is LLM_FALLBACK,
 * or gemini when GEMINI_API_KEY is set. A primary that can't be constructed is skipped.
 */
export function getProvider(): LlmProvider {
  if (provider) return provider
  const primaryName = process.env.LLM_PROVIDER ?? 'claude'
  const fallbackName =
    process.env.LLM_FALLBACK ?? (process.env.GEMINI_API_KEY ? 'gemini' : '')
  for (const n of [primaryName, fallbackName])
    if (n && !FACTORIES[n])
      throw new Error(
        `LLM provider "${n}" is not implemented (available: ${Object.keys(FACTORIES).join(', ')})`
      )
  let primary: LlmProvider | null = null
  try {
    primary = FACTORIES[primaryName]()
  } catch (err) {
    if (!fallbackName) throw err
  }
  const secondary =
    fallbackName && fallbackName !== primaryName
      ? FACTORIES[fallbackName]()
      : null
  provider =
    primary && secondary
      ? new FallbackProvider(primary, secondary)
      : (primary ?? (secondary as LlmProvider))
  return provider
}

export type {
  AnalystConversation,
  AnalystTool,
  LlmProvider,
  TurnCallbacks,
} from './types'
export { LlmRefusal } from './types'
