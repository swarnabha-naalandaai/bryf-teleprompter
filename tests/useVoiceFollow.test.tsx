import { StrictMode, type ReactNode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useVoiceFollow } from '../src/engine/useVoiceFollow'
import { prepareVoiceScript } from '../src/lib/voiceScript'
import { HINGLISH_LANGUAGE } from '../src/lib/speechRecognition'
import { installSpeechMock, MockSpeechRecognition } from './speechMock'

const SCRIPT = '<p>Welcome to this voice following teleprompter demo today.</p>'

function mountVoice(overrides: { scriptHtml?: string; language?: string } = {}) {
  const scriptHtml = overrides.scriptHtml ?? SCRIPT
  const language = overrides.language ?? 'en-US'
  const content = document.createElement('div')
  content.innerHTML = prepareVoiceScript(scriptHtml, language).html
  Object.defineProperty(content, 'offsetHeight', { value: 1500 })
  const viewport = document.createElement('div')
  Object.defineProperty(viewport, 'clientHeight', { value: 800 })
  Array.from(content.querySelectorAll('span')).forEach((word, i) => {
    Object.defineProperty(word, 'offsetTop', { configurable: true, value: 400 + Math.floor(i / 2) * 50 })
    Object.defineProperty(word, 'offsetHeight', { configurable: true, value: 40 })
  })
  const engine = {
    getOffset: vi.fn(() => 0), getMaxScroll: vi.fn(() => 700),
    setOffset: vi.fn(), nudge: vi.fn(), animateTo: vi.fn(), followTo: vi.fn(),
    isScrubbing: vi.fn(() => false), rewind: vi.fn(), beginScrub: vi.fn(),
    endScrub: vi.fn(), wheel: vi.fn(), remeasure: vi.fn(),
  }
  const options = {
    enabled: true, playing: false, language, scriptHtml, flipY: false, layoutKey: 'initial-layout',
    contentRef: { current: content }, viewportRef: { current: viewport },
    engine, onStop: vi.fn(),
  }
  let renders = 0
  const hook = renderHook((props) => {
    renders++
    return useVoiceFollow(props)
  }, {
    initialProps: options,
    wrapper: ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>,
  })
  const start = () => {
    let started = false
    act(() => { started = hook.result.current.start() })
    hook.rerender({ ...options, playing: started })
    return MockSpeechRecognition.instances.at(-1)!
  }
  return { ...hook, options, engine, content, start, getRenderCount: () => renders }
}

beforeEach(() => {
  vi.useFakeTimers()
  installSpeechMock()
})

afterEach(() => vi.useRealTimers())

describe('Voice follow lifecycle', () => {
  it('never opens the microphone on mount, including a remembered beta setting and StrictMode', () => {
    const hook = mountVoice()
    expect(hook.result.current.status).toBe('idle')
    expect(MockSpeechRecognition.instances).toHaveLength(0)
  })

  it('starts synchronously from Play and follows matched words only', () => {
    const hook = mountVoice()
    const recognition = hook.start()
    expect(recognition.start).toHaveBeenCalledTimes(1)
    expect(recognition.lang).toBe('en-US')
    expect(recognition.interimResults).toBe(true)
    expect(hook.result.current.status).toBe('listening')
    act(() => recognition.emit('welcome to this'))
    expect(hook.engine.followTo).toHaveBeenLastCalledWith(190)
    expect(hook.content.querySelector('[data-voice-current]')?.textContent).toBe('this')
    expect(hook.result.current.status).toBe('following')
    act(() => vi.advanceTimersByTime(5000))
    expect(hook.engine.followTo).toHaveBeenCalledTimes(1)
    expect(hook.result.current.status).toBe('listening')
    act(() => recognition.emit('unrelated conversation about lunch'))
    expect(hook.engine.followTo).toHaveBeenCalledTimes(1)
  })

  it('ignores repeated interim/final results and handles subsequent result indexes', () => {
    const hook = mountVoice()
    const recognition = hook.start()
    act(() => recognition.emit('welcome to this'))
    act(() => vi.advanceTimersByTime(1500))
    act(() => recognition.emit('welcome to this', 0, true))
    expect(hook.result.current.status).toBe('listening')
    expect(hook.engine.followTo).toHaveBeenCalledTimes(1)
    act(() => recognition.emit(['welcome to this', 'voice following'], 1))
    expect(hook.content.querySelector('[data-voice-current]')?.textContent).toBe('following')
  })

  it('releases the microphone on Pause and ignores queued events/restarts', () => {
    const hook = mountVoice()
    const recognition = hook.start()
    const staleResult = recognition.onresult!
    const staleEnd = recognition.onend!
    hook.rerender({ ...hook.options, playing: false })
    expect(recognition.abort).toHaveBeenCalledTimes(1)
    act(() => {
      staleResult({ resultIndex: 0, results: Object.assign([], { length: 0 }) })
      staleEnd()
      vi.advanceTimersByTime(30000)
    })
    expect(hook.engine.followTo).not.toHaveBeenCalled()
    expect(MockSpeechRecognition.instances).toHaveLength(1)
  })

  it('stops on permission errors without retrying', () => {
    const hook = mountVoice()
    const recognition = hook.start()
    act(() => recognition.onerror?.({ error: 'not-allowed' }))
    expect(hook.result.current.status).toBe('error')
    expect(hook.result.current.error).toContain('denied')
    expect(hook.options.onStop).toHaveBeenCalledTimes(1)
    act(() => vi.advanceTimersByTime(30000))
    expect(MockSpeechRecognition.instances).toHaveLength(1)
    expect(recognition.abort).toHaveBeenCalledTimes(1)
  })

  it('offers an actionable network failure instead of silently falling back to a fixed speed', () => {
    const hook = mountVoice()
    const recognition = hook.start()
    act(() => recognition.onerror?.({ error: 'network' }))
    expect(hook.result.current.error).toContain('internet connection')
    expect(hook.result.current.status).toBe('error')
    expect(hook.options.onStop).toHaveBeenCalled()
    expect(hook.engine.followTo).not.toHaveBeenCalled()
  })

  it('handles no-speech session endings and resumes with the existing script progress', () => {
    const hook = mountVoice()
    const first = hook.start()
    act(() => first.emit('welcome to this'))
    act(() => {
      first.onerror?.({ error: 'no-speech' })
      first.onend?.()
      vi.advanceTimersByTime(600)
    })
    const second = MockSpeechRecognition.instances.at(-1)!
    expect(second).not.toBe(first)
    act(() => second.emit('voice following'))
    expect(hook.content.querySelector('[data-voice-current]')?.textContent).toBe('following')
    hook.unmount()
    expect(second.abort).toHaveBeenCalledTimes(1)
    act(() => vi.advanceTimersByTime(30000))
    expect(MockSpeechRecognition.instances).toHaveLength(2)
  })

  it('bounds rapid disconnection retries', () => {
    const hook = mountVoice()
    hook.start()
    for (let i = 0; i < 5; i++) {
      act(() => MockSpeechRecognition.instances.at(-1)!.onend?.())
      if (i < 4) act(() => vi.advanceTimersByTime(300 * (i + 2)))
    }
    expect(hook.result.current.error).toContain('keeps disconnecting')
    act(() => vi.advanceTimersByTime(30000))
    expect(MockSpeechRecognition.instances).toHaveLength(5)
  })

  it('stops capture immediately at the last word, then lets the line settle', () => {
    const hook = mountVoice()
    const recognition = hook.start()
    act(() => recognition.emit('welcome to this voice following teleprompter demo today'))
    expect(hook.result.current.status).toBe('finished')
    expect(recognition.abort).toHaveBeenCalledTimes(1)
    expect(hook.options.onStop).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(450))
    expect(hook.options.onStop).toHaveBeenCalledTimes(1)
    act(() => vi.advanceTimersByTime(30000))
    expect(MockSpeechRecognition.instances).toHaveLength(1)
    act(() => hook.result.current.reanchor())
    expect(hook.result.current.status).toBe('idle')
  })

  it('lets manual scrubbing win and ignores speech from before the new position', () => {
    const hook = mountVoice()
    const recognition = hook.start()
    act(() => recognition.emit('welcome to this'))
    act(() => hook.result.current.reanchor())
    hook.engine.isScrubbing.mockReturnValue(true)
    act(() => recognition.emit('welcome to this voice'))
    expect(hook.engine.followTo).toHaveBeenCalledTimes(1)
    hook.engine.isScrubbing.mockReturnValue(false)
    hook.engine.getOffset.mockReturnValue(240)
    act(() => vi.advanceTimersByTime(300))
    act(() => recognition.emit('welcome to this voice following teleprompter'))
    expect(hook.content.querySelector('[data-voice-current]')?.textContent).toBe('teleprompter')
  })

  it('does not restart after language changes, replacement scripts or backgrounding', () => {
    const hook = mountVoice()
    const first = hook.start()
    hook.rerender({ ...hook.options, language: 'hi-IN' })
    expect(first.abort).toHaveBeenCalledTimes(1)
    expect(MockSpeechRecognition.instances).toHaveLength(1)
    hook.rerender({ ...hook.options, scriptHtml: '<p>New script</p>' })
    expect(hook.result.current.status).toBe('idle')
    hook.rerender(hook.options)
    const next = hook.start()
    act(() => window.dispatchEvent(new Event('pagehide')))
    expect(next.abort).toHaveBeenCalledTimes(1)
    expect(hook.options.onStop).toHaveBeenCalled()
  })

  it('fails safely on insecure origins and browsers without speech recognition', () => {
    vi.stubGlobal('isSecureContext', false)
    const hook = mountVoice()
    act(() => { expect(hook.result.current.start()).toBe(false) })
    expect(hook.result.current.error).toContain('HTTPS')
    expect(MockSpeechRecognition.instances).toHaveLength(0)
    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('SpeechRecognition', undefined)
    act(() => { expect(hook.result.current.start()).toBe(false) })
    expect(hook.result.current.error).toContain('unavailable')
  })

  it('handles a synchronous start rejection and an unresponsive speech service', () => {
    vi.stubGlobal('SpeechRecognition', class extends MockSpeechRecognition {
      start = vi.fn(() => { throw new DOMException('Denied', 'NotAllowedError') })
    })
    const hook = mountVoice()
    act(() => { expect(hook.result.current.start()).toBe(false) })
    expect(hook.result.current.error).toContain('denied')
    vi.stubGlobal('SpeechRecognition', class extends MockSpeechRecognition {
      start = vi.fn()
    })
    act(() => { expect(hook.result.current.start()).toBe(true) })
    hook.rerender({ ...hook.options, playing: true })
    expect(hook.result.current.status).toBe('starting')
    act(() => vi.advanceTimersByTime(20000))
    expect(hook.result.current.error).toContain('did not start')
    expect(MockSpeechRecognition.instances.at(-1)!.abort).toHaveBeenCalledTimes(1)
  })

  it('rejects empty scripts without opening the microphone', () => {
    const hook = mountVoice()
    hook.rerender({ ...hook.options, scriptHtml: '<p>…</p>' })
    act(() => { expect(hook.result.current.start()).toBe(false) })
    expect(hook.result.current.error).toContain('readable words')
    expect(MockSpeechRecognition.instances).toHaveLength(0)
  })

  it('recognizes Hinglish with hi-IN and highlights Roman words from Devanagari results', () => {
    const hook = mountVoice({ language: HINGLISH_LANGUAGE, scriptHtml: '<p>Namaste dosto aaj hum ek demo kar rahe hain.</p>' })
    const recognition = hook.start()
    expect(recognition.lang).toBe('hi-IN')
    act(() => recognition.emit('नमस्ते दोस्तों आज'))
    expect(hook.result.current.status).toBe('following')
    expect(hook.content.querySelector('[data-voice-current]')?.textContent).toBe('aaj')
    expect(hook.result.current.preview.getSnapshot()).toBe('नमस्ते दोस्तों आज')
    act(() => recognition.emit('नमस्ते दोस्तों आज हम एक'))
    expect(hook.content.querySelector('[data-voice-current]')?.textContent).toBe('ek')
    hook.rerender({ ...hook.options, playing: false })
    expect(hook.result.current.preview.getSnapshot()).toBeNull()
  })

  it('provides bounded, temporary recognition diagnostics even when words do not match', () => {
    const hook = mountVoice()
    const recognition = hook.start()
    act(() => recognition.emit('नमस्ते दोस्तों आज'))
    expect(hook.result.current.status).toBe('waiting')
    expect(hook.result.current.preview.getSnapshot()).toBe('नमस्ते दोस्तों आज')
    act(() => recognition.emit('अलग '.repeat(200)))
    expect(hook.result.current.preview.getSnapshot()?.length).toBe(240)
    act(() => recognition.onerror?.({ error: 'network' }))
    expect(hook.result.current.preview.getSnapshot()).toBeNull()
  })

  it('keeps already-spoken words colored through pause/resume and clears them on rewind', () => {
    const hook = mountVoice()
    let recognition = hook.start()
    act(() => recognition.emit('welcome to this'))
    expect(Array.from(hook.content.querySelectorAll('[data-voice-read]')).map((el) => el.textContent))
      .toEqual(['Welcome', 'to', 'this'])
    const first = hook.content.querySelector<HTMLElement>('[data-voice-word="0"]')!
    const setAttribute = vi.spyOn(first, 'setAttribute')
    act(() => recognition.emit('welcome to this voice following'))
    expect(hook.content.querySelectorAll('[data-voice-read]')).toHaveLength(5)
    expect(setAttribute).not.toHaveBeenCalled()
    hook.rerender({ ...hook.options, playing: false })
    expect(hook.content.querySelectorAll('[data-voice-read]')).toHaveLength(5)
    recognition = hook.start()
    act(() => recognition.emit('teleprompter'))
    expect(hook.content.querySelectorAll('[data-voice-read]')).toHaveLength(6)
    act(() => hook.result.current.reanchor())
    expect(hook.content.querySelectorAll('[data-voice-read]')).toHaveLength(0)
  })

  it('does not reread word geometry on speech events and refreshes it on a layout change', () => {
    const hook = mountVoice()
    const recognition = hook.start()
    const reads = vi.fn()
    Array.from(hook.content.querySelectorAll<HTMLElement>('[data-voice-word]')).forEach((word, i) => {
      Object.defineProperty(word, 'offsetTop', { configurable: true, get() {
        reads()
        return 520 + Math.floor(i / 2) * 50
      } })
    })
    act(() => recognition.emit('welcome to this'))
    expect(reads).not.toHaveBeenCalled()
    expect(hook.engine.followTo).toHaveBeenLastCalledWith(190)
    hook.rerender({ ...hook.options, playing: true, layoutKey: 'different-column-same-content-height' })
    expect(reads).toHaveBeenCalled()
    expect(hook.engine.followTo).toHaveBeenLastCalledWith(310)
  })

  it('keeps interim recognition preview updates out of the main rendering path', () => {
    const hook = mountVoice()
    const recognition = hook.start()
    act(() => recognition.emit('welcome to this'))
    const count = hook.getRenderCount()
    for (const suffix of ['quasar', 'nebula', 'telescope']) {
      act(() => recognition.emit(`welcome to this ${suffix}`))
    }
    expect(hook.getRenderCount()).toBe(count)
    expect(hook.result.current.preview.getSnapshot()).toBe('welcome to this telescope')
    hook.unmount()
    expect(hook.result.current.preview.getSnapshot()).toBeNull()
  })

  it('supports Safari’s prefixed constructor', () => {
    vi.stubGlobal('SpeechRecognition', undefined)
    vi.stubGlobal('webkitSpeechRecognition', MockSpeechRecognition)
    const hook = mountVoice()
    expect(hook.start().start).toHaveBeenCalledTimes(1)
  })
})
