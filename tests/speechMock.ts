import { vi } from 'vitest'
import type { SpeechRecognition, SpeechResultEvent } from '../src/lib/speechRecognition'

export class MockSpeechRecognition implements SpeechRecognition {
  static instances: MockSpeechRecognition[] = []
  lang = ''
  continuous = false
  interimResults = false
  maxAlternatives = 0
  onstart: SpeechRecognition['onstart'] = null
  onend: SpeechRecognition['onend'] = null
  onresult: SpeechRecognition['onresult'] = null
  onerror: SpeechRecognition['onerror'] = null
  start = vi.fn(() => this.onstart?.())
  abort = vi.fn()

  constructor() { MockSpeechRecognition.instances.push(this) }

  emit(text: string | string[], resultIndex = 0, isFinal = false) {
    const results = (typeof text === 'string' ? [text] : text)
      .map((transcript) => Object.assign([{ transcript }], { isFinal }))
    this.onresult?.({ resultIndex, results } as SpeechResultEvent)
  }
}

export function installSpeechMock() {
  MockSpeechRecognition.instances = []
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('SpeechRecognition', MockSpeechRecognition)
  vi.stubGlobal('webkitSpeechRecognition', undefined)
}
