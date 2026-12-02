/** Provider-neutral LLM interface (DECISIONS: pluggable, Claude implemented first). */
import type { z } from 'zod'

export interface AnalystTool<I = unknown> {
  name: string
  description: string
  /** Validated before `run` (inputs streamed eagerly are not server-validated). */
  input: z.ZodType<I>
  /** Returns the tool_result text (JSON). Throw to report an error result. */
  run(input: I): Promise<string>
}

export interface TurnCallbacks {
  onText(delta: string): void
  onToolStart(callId: string, name: string, input: unknown): void
  onToolEnd(callId: string, ok: boolean, detail: string): void
  /** Provider-level notice for the status log (e.g. a fallback took over). */
  onNotice?(text: string): void
}

/** One chat thread; the provider keeps history in its own native format. */
export interface AnalystConversation {
  send(
    userText: string,
    cb: TurnCallbacks,
    signal?: AbortSignal
  ): Promise<{ text: string }>
}

export interface LlmProvider {
  readonly name: string
  createConversation(system: string, tools: AnalystTool[]): AnalystConversation
  /** Single structured-output call (used by the router's llm-fallback). */
  structured<T>(args: {
    system: string
    user: string
    schema: z.ZodType<T>
  }): Promise<T>
}

export class LlmRefusal extends Error {}
