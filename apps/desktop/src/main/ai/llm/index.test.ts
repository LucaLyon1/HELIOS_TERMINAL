import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { TurnCallbacks } from './types'

// Fake providers: each records sends and runs a scripted behaviour.
const fake = vi.hoisted(() => ({
  claude: { sends: 0, behave: async (_cb: unknown) => ({ text: 'claude' }) },
  gemini: { sends: 0, behave: async (_cb: unknown) => ({ text: 'gemini' }) },
}))
const make = (name: 'claude' | 'gemini') =>
  class {
    readonly name = name
    createConversation() {
      return {
        send: (_t: string, cb: unknown) => {
          fake[name].sends++
          return fake[name].behave(cb)
        },
      }
    }
    async structured() {
      return name
    }
  }
vi.mock('./claude', () => ({ ClaudeProvider: make('claude') }))
vi.mock('./gemini', () => ({ GeminiProvider: make('gemini') }))

const callbacks = (notices: string[]): TurnCallbacks => ({
  onText: () => {},
  onToolStart: () => {},
  onToolEnd: () => {},
  onNotice: t => notices.push(t),
})

async function freshProvider() {
  vi.resetModules()
  return (await import('./index')).getProvider()
}

describe('Claude → Gemini fallback', () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test'
    delete process.env.LLM_PROVIDER
    delete process.env.LLM_FALLBACK
    fake.claude.sends = 0
    fake.gemini.sends = 0
    fake.claude.behave = async () => ({ text: 'claude' })
  })

  it('uses Claude when it works', async () => {
    const convo = (await freshProvider()).createConversation('s', [])
    expect((await convo.send('q', callbacks([]))).text).toBe('claude')
    expect(fake.gemini.sends).toBe(0)
  })

  it('falls back on an auth error, says so, and stays on Gemini', async () => {
    fake.claude.behave = async () => {
      throw Object.assign(new Error('invalid x-api-key'), { status: 401 })
    }
    const notices: string[] = []
    const convo = (await freshProvider()).createConversation('s', [])
    expect((await convo.send('q1', callbacks(notices))).text).toBe('gemini')
    expect((await convo.send('q2', callbacks(notices))).text).toBe('gemini')
    expect(fake.claude.sends).toBe(1) // sticky after an auth failure
    expect(notices[0]).toMatch(/claude unavailable.*gemini/)
  })

  it('does not re-run a turn that already streamed', async () => {
    fake.claude.behave = async cb => {
      ;(cb as TurnCallbacks).onText('partial')
      throw new Error('connection reset')
    }
    const convo = (await freshProvider()).createConversation('s', [])
    await expect(convo.send('q', callbacks([]))).rejects.toThrow(
      'connection reset'
    )
    expect(fake.gemini.sends).toBe(0)
  })

  it('does not route around a refusal', async () => {
    const convo = (await freshProvider()).createConversation('s', [])
    // resetModules reloads ./types: throw the class the reloaded module checks against.
    const { LlmRefusal: Reloaded } = await import('./types')
    fake.claude.behave = async () => {
      throw new Reloaded('declined')
    }
    await expect(convo.send('q', callbacks([]))).rejects.toThrow('declined')
    expect(fake.gemini.sends).toBe(0)
  })

  it('is plain Claude when no Gemini key is set', async () => {
    delete process.env.GEMINI_API_KEY
    expect((await freshProvider()).name).toBe('claude')
  })
})
