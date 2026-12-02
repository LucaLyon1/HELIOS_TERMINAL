import { ClaudeProvider } from './claude'
import type { LlmProvider } from './types'

let provider: LlmProvider | null = null

/** LLM_PROVIDER selects the System 2 provider; only "claude" is implemented so far. */
export function getProvider(): LlmProvider {
  if (provider) return provider
  const name = process.env.LLM_PROVIDER ?? 'claude'
  if (name !== 'claude')
    throw new Error(
      `LLM_PROVIDER "${name}" is not implemented (available: claude)`
    )
  provider = new ClaudeProvider()
  return provider
}

export type {
  AnalystConversation,
  AnalystTool,
  LlmProvider,
  TurnCallbacks,
} from './types'
export { LlmRefusal } from './types'
