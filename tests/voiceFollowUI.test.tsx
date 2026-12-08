import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { DEFAULT_SETTINGS } from '../src/state/defaults'
import { HINGLISH_LANGUAGE } from '../src/lib/speechRecognition'
import { installSpeechMock, MockSpeechRecognition } from './speechMock'

beforeEach(() => {
  window.history.replaceState({}, '', '/beta')
  vi.useFakeTimers()
  installSpeechMock()
  localStorage.clear()
  localStorage.setItem('bryf-teleprompter/v2', JSON.stringify({
    settings: { ...DEFAULT_SETTINGS, speed: 31 },
    script: { html: '<p>Hello world this is a voice following demo.</p>', name: 'Voice demo' },
  }))
})

afterEach(() => {
  vi.useRealTimers()
  window.history.replaceState({}, '', '/')
})

const openSettings = () => fireEvent.click(screen.getByRole('button', { name: 'Voice follow (Beta) settings' }))

describe('Voice follow beta UI', () => {
  it('is opt-in, explains speech privacy, starts on Play and returns to the original manual speed', () => {
    const app = render(<App />)
    expect(MockSpeechRecognition.instances).toHaveLength(0)
    expect(screen.getByRole('slider', { name: 'Speed: 31' })).not.toBeNull()
    openSettings()
    expect(screen.getByRole('dialog')).not.toBeNull()
    expect(screen.getByText(/Your browser may send audio/)).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Enable Voice follow beta' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('slider', { name: /Speed:/ })).toBeNull()
    expect(MockSpeechRecognition.instances).toHaveLength(0)
    act(() => vi.advanceTimersByTime(350))
    const saved = JSON.parse(localStorage.getItem('bryf-teleprompter/v2')!)
    expect(saved.settings.scrollMode).toBe('voice')
    expect(saved.script.html).not.toContain('data-voice-word')
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    const recognition = MockSpeechRecognition.instances[0]
    expect(recognition.start).toHaveBeenCalledTimes(1)
    act(() => recognition.emit('hello world'))
    expect(app.container.querySelector('[data-voice-current]')?.textContent).toBe('world')
    fireEvent.click(screen.getByRole('button', { name: 'Pause', exact: true }))
    expect(recognition.abort).toHaveBeenCalledTimes(1)
    openSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Use manual speed' }))
    expect(screen.getByRole('slider', { name: 'Speed: 31' })).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    expect(MockSpeechRecognition.instances).toHaveLength(1)
  })

  it('keeps both script endpoints reachable at the reading line when mirrored', () => {
    const app = render(<App />)
    openSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Enable Voice follow beta' }))
    const content = app.container.querySelector<HTMLElement>('.prompter-content')!
    expect(content.style.paddingBlockStart).toBe('35dvh')
    expect(content.style.paddingBlockEnd).toBe('65dvh')
    fireEvent.click(screen.getByRole('button', { name: 'Mirror top/bottom' }))
    expect(content.style.paddingBlockStart).toBe('65dvh')
    expect(content.style.paddingBlockEnd).toBe('35dvh')
    openSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Use manual speed' }))
    expect(content.style.paddingBlockStart).toBe('50dvh')
    expect(content.style.paddingBlockEnd).toBe('50dvh')
  })

  it('shows permission errors persistently and lets the user recover to manual mode', () => {
    render(<App />)
    openSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Enable Voice follow beta' }))
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    act(() => MockSpeechRecognition.instances[0].onerror?.({ error: 'not-allowed' }))
    expect(screen.getByText(/Mic stopped — tap for details/)).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Play', exact: true })).not.toBeNull()
    openSettings()
    expect(screen.getByRole('alert').textContent).toContain('denied')
    fireEvent.click(screen.getByRole('button', { name: 'Use manual speed' }))
    expect(screen.getByRole('slider', { name: 'Speed: 31' })).not.toBeNull()
  })

  it('blocks enabling on insecure origins without disturbing manual playback', () => {
    vi.stubGlobal('isSecureContext', false)
    render(<App />)
    openSettings()
    expect((screen.getByRole('button', { name: 'Enable Voice follow beta' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('HTTPS')
    fireEvent.click(screen.getByRole('button', { name: 'Use manual speed' }))
    expect(screen.getByRole('slider', { name: 'Speed: 31' })).not.toBeNull()
    expect(MockSpeechRecognition.instances).toHaveLength(0)
  })

  it('offers Hinglish, tracks Devanagari speech and shows diagnostics without persisting transcripts', () => {
    const html = '<p>Namaste dosto aaj hum ek voice demo kar rahe hain.</p>'
    localStorage.setItem('bryf-teleprompter/v2', JSON.stringify({
      settings: DEFAULT_SETTINGS, script: { html, name: 'Hinglish demo' },
    }))
    const app = render(<App />)
    openSettings()
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Hindi', 'English', 'Hinglish'])
    fireEvent.change(screen.getByRole('combobox', { name: /Speech language/ }), { target: { value: HINGLISH_LANGUAGE } })
    fireEvent.click(screen.getByRole('button', { name: 'Enable Voice follow beta' }))
    expect(MockSpeechRecognition.instances).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    const recognition = MockSpeechRecognition.instances[0]
    expect(recognition.lang).toBe('hi-IN')
    act(() => recognition.emit('नमस्ते दोस्तों आज'))
    expect(app.container.querySelector('[data-voice-current]')?.textContent).toBe('aaj')
    openSettings()
    expect(screen.getByText('Last heard (not saved)')).not.toBeNull()
    expect(screen.getByText('नमस्ते दोस्तों आज')).not.toBeNull()
    act(() => vi.advanceTimersByTime(350))
    const saved = JSON.parse(localStorage.getItem('bryf-teleprompter/v2')!)
    expect(saved.settings.speechLanguage).toBe(HINGLISH_LANGUAGE)
    expect(saved.script.html).toBe(html)
    expect(JSON.stringify(saved)).not.toContain('नमस्ते')
    expect(saved.heardText).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: 'Close', exact: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Pause', exact: true }))
    openSettings()
    expect(screen.queryByText('नमस्ते दोस्तों आज')).toBeNull()
    expect(screen.getByText(/Nothing heard yet/)).not.toBeNull()
  })

  it.each([
    { language: 'en-US', html: '<p>“Hello,” <strong>world</strong>! Keep reading.</p>', first: 'hello', second: 'hello world', firstRead: '“Hello,”', secondRead: '“Hello,”world!' },
    { language: 'hi-IN', html: '<p>“नमस्ते,” <strong>दोस्तों</strong>। आगे पढ़ते रहें।</p>', first: 'नमस्ते', second: 'नमस्ते दोस्तों', firstRead: '“नमस्ते,”', secondRead: '“नमस्ते,”दोस्तों।' },
    { language: HINGLISH_LANGUAGE, html: '<p>“Namaste,” <strong>dosto</strong>! Aaj hum bolenge.</p>', first: 'नमस्ते', second: 'नमस्ते दोस्तों', firstRead: '“Namaste,”', secondRead: '“Namaste,”dosto!' },
  ])('marks punctuation without speaking it in $language, including outside formatting tags', ({ language, html, first, second, firstRead, secondRead }) => {
    localStorage.setItem('bryf-teleprompter/v2', JSON.stringify({
      settings: { ...DEFAULT_SETTINGS, speechLanguage: language }, script: { html, name: 'Punctuation test' },
    }))
    const app = render(<App />)
    const read = () => Array.from(app.container.querySelectorAll('[data-voice-read]')).map((el) => el.textContent).join('')
    openSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Enable Voice follow beta' }))
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    const recognition = MockSpeechRecognition.instances[0]
    act(() => recognition.emit(first))
    expect(read()).toBe(firstRead)
    act(() => recognition.emit(second))
    expect(read()).toBe(secondRead)
    fireEvent.click(screen.getByRole('button', { name: 'Pause', exact: true }))
    expect(read()).toBe(secondRead)
    fireEvent.click(screen.getByRole('button', { name: 'Back to start' }))
    expect(read()).toBe('')
  })

  it('keeps spoken text marked instead of moving a box, retains it on pause and resets on rewind', () => {
    const app = render(<App />)
    openSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Enable Voice follow beta' }))
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    act(() => MockSpeechRecognition.instances[0].emit('hello world this'))
    expect(Array.from(app.container.querySelectorAll('[data-voice-read]')).map((el) => el.textContent))
      .toEqual(['Hello', 'world', 'this'])
    act(() => MockSpeechRecognition.instances[0].emit('hello world this is a'))
    expect(app.container.querySelectorAll('[data-voice-read]')).toHaveLength(5)
    expect(app.container.querySelector('[data-voice-word="5"]')?.hasAttribute('data-voice-read')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Pause', exact: true }))
    expect(app.container.querySelectorAll('[data-voice-read]')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'Back to start' }))
    expect(app.container.querySelectorAll('[data-voice-read]')).toHaveLength(0)
  })

  it('pauses and releases the mic on language changes, editor opens and rewind', () => {
    render(<App />)
    openSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Enable Voice follow beta' }))
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    openSettings()
    fireEvent.change(screen.getByRole('combobox', { name: /Speech language/ }), { target: { value: 'hi-IN' } })
    expect(MockSpeechRecognition.instances[0].abort).toHaveBeenCalledTimes(1)
    expect(MockSpeechRecognition.instances).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Close', exact: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    expect(MockSpeechRecognition.instances[1].lang).toBe('hi-IN')
    fireEvent.click(screen.getByRole('button', { name: 'Back to start' }))
    expect(MockSpeechRecognition.instances[1].abort).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit script' }))
    expect(MockSpeechRecognition.instances[2].abort).toHaveBeenCalledTimes(1)
  })
})
