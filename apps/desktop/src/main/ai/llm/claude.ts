/** Claude provider (Messages API, streaming manual tool loop). */
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'

import {
  type AnalystConversation,
  type AnalystTool,
  type LlmProvider,
  LlmRefusal,
  type TurnCallbacks,
} from './types'

const MODEL = 'claude-opus-5-5'
// Server-side refusal fallback: a safety decline is re-run on a fallback model in the same call.
const BETAS = ['server-side-fallback-2026-07-01']
const MAX_STEPS = 12 // tool-loop iterations per user turn
const MAX_JSON_RETRIES = 2
const PARAGRAPH = '\n\n'

type Msg = Anthropic.Beta.BetaMessageParam

class ClaudeConversation implements AnalystConversation {
  private readonly messages: Msg[] = []
  private readonly toolDefs: Anthropic.Beta.BetaTool[]

  constructor(
    private readonly client: Anthropic,
    private readonly system: string,
    private readonly tools: AnalystTool[]
  ) {
    this.toolDefs = tools.map(t => ({
      name: t.name,
      description: t.description,
      input_schema: z.toJSONSchema(
        t.input
      ) as Anthropic.Beta.BetaTool.InputSchema,
      eager_input_streaming: true, // stream tool inputs as generated; validated below
    }))
  }

  async send(userText: string, cb: TurnCallbacks, signal?: AbortSignal) {
    const checkpoint = this.messages.length
    this.messages.push({ role: 'user', content: userText })
    try {
      return await this.loop(cb, signal)
    } catch (err) {
      // Drop the failed turn so the history stays a clean, append-only prefix.
      this.messages.length = checkpoint
      throw err
    }
  }

  private async loop(cb: TurnCallbacks, signal?: AbortSignal) {
    let text = ''
    let jsonRetries = 0
    for (let step = 0; step < MAX_STEPS; step++) {
      const stream = this.client.beta.messages.stream(
        {
          model: MODEL,
          max_tokens: 64000,
          betas: BETAS,
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          // Opus 5.5 defaults to medium; set explicitly for a responsive chat turn.
          output_config: { effort: 'medium' },
          system: [
            {
              type: 'text',
              text: this.system,
              cache_control: { type: 'ephemeral' },
            },
          ],
          tools: this.toolDefs,
          messages: this.messages,
        },
        { signal }
      )
      let iterationStarted = false
      stream.on('text', delta => {
        // Text from an earlier tool-loop iteration must not run into this one.
        if (!iterationStarted && text && !text.endsWith('\n')) {
          text += PARAGRAPH
          cb.onText(PARAGRAPH)
        }
        iterationStarted = true
        text += delta
        cb.onText(delta)
      })

      let message: Anthropic.Beta.BetaMessage
      try {
        message = await stream.finalMessage()
        jsonRetries = 0
      } catch (err) {
        // Unparseable eager tool input or a dropped connection: re-issue the turn.
        if (
          err instanceof Anthropic.APIError ||
          jsonRetries++ >= MAX_JSON_RETRIES
        )
          throw err
        continue
      }

      if (message.stop_reason === 'refusal')
        throw new LlmRefusal(
          message.stop_details?.explanation ??
            'The model declined this request.'
        )
      this.messages.push({ role: 'assistant', content: message.content })
      if (message.stop_reason === 'pause_turn') continue

      const uses = message.content.filter(
        (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use'
      )
      if (uses.length === 0) return { text }
      if (message.stop_reason === 'max_tokens')
        throw new Error('Tool input truncated at max_tokens')

      // Parallel tool calls: run concurrently, return every result in one user message.
      const results = await Promise.all(uses.map(u => this.runTool(u, cb)))
      this.messages.push({ role: 'user', content: results })
    }
    throw new Error(`Analyst exceeded ${MAX_STEPS} tool steps`)
  }

  private async runTool(
    use: Anthropic.Beta.BetaToolUseBlock,
    cb: TurnCallbacks
  ): Promise<Anthropic.Beta.BetaToolResultBlockParam> {
    const tool = this.tools.find(t => t.name === use.name)
    cb.onToolStart(use.id, use.name, use.input)
    const fail = (content: string) => {
      cb.onToolEnd(use.id, false, content)
      return {
        type: 'tool_result' as const,
        tool_use_id: use.id,
        is_error: true,
        content,
      }
    }
    if (!tool) return fail(`Unknown tool ${use.name}`)
    const parsed = tool.input.safeParse(use.input)
    if (!parsed.success)
      return fail(JSON.stringify({ INVALID_INPUT: parsed.error.issues }))
    try {
      const content = await tool.run(parsed.data)
      cb.onToolEnd(use.id, true, content)
      return { type: 'tool_result', tool_use_id: use.id, content }
    } catch (err) {
      return fail((err as Error).message)
    }
  }
}

export class ClaudeProvider implements LlmProvider {
  readonly name = 'claude'
  private readonly client = new Anthropic() // ANTHROPIC_API_KEY from <repo>/.env (main process only)

  createConversation(
    system: string,
    tools: AnalystTool[]
  ): AnalystConversation {
    return new ClaudeConversation(this.client, system, tools)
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
    const res = await this.client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: BETAS,
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low', format: betaZodOutputFormat(schema) },
      system,
      messages: [{ role: 'user', content: user }],
    })
    if (res.stop_reason === 'refusal')
      throw new LlmRefusal('The model declined the layout request.')
    if (res.parsed_output == null)
      throw new Error('Structured output did not parse')
    return res.parsed_output as T
  }
}
