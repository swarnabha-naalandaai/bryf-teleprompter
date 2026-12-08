import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { isBetaPath } from '../src/lib/routes'
import { DEFAULT_SETTINGS } from '../src/state/defaults'
import { installSpeechMock, MockSpeechRecognition } from './speechMock'

const KEY = 'bryf-teleprompter/v2'
const script = { html: '<p>Hello world this is a shared script.</p>', name: 'Shared script' }

function seed(voice = false) {
  localStorage.setItem(KEY, JSON.stringify({
    settings: { ...DEFAULT_SETTINGS, speed: 31, scrollMode: voice ? 'voice' : 'classic' },
    script,
  }))
}

function visit(path: string) {
  window.history.replaceState({}, '', path)
  return render(<App />)
}

beforeEach(() => {
  vi.useFakeTimers()
  installSpeechMock()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

afterEach(() => {
  vi.useRealTimers()
  window.history.replaceState({}, '', '/')
})

describe('dedicated beta page', () => {
  it.each(['/beta', '/beta/', '/beta/index.html'])('recognizes the beta entry %s', (path) => {
    expect(isBetaPath(path)).toBe(true)
  })

  it.each(['/', '/?beta=1', '/#/beta', '/beta-test', '/beta/extra', '/other/beta'])('never exposes the beta on %s, even with a saved voice preference', (path) => {
    seed(true)
    const app = visit(path)
    expect(screen.queryByRole('button', { name: 'Voice follow (Beta) settings' })).toBeNull()
    expect(screen.getByRole('slider', { name: 'Speed: 31' })).not.toBeNull()
    expect(app.container.querySelector('[data-voice-word]')).toBeNull()
    expect(app.container.querySelector<HTMLElement>('.prompter-content')?.style.paddingBlockStart).toBe('50dvh')
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    expect(MockSpeechRecognition.instances).toHaveLength(0)
  })

  it.each(['/beta', '/beta/', '/beta/index.html', '/beta?trial=1'])('offers opt-in voice following on %s', (path) => {
    seed()
    const app = visit(path)
    fireEvent.click(screen.getByRole('button', { name: 'Voice follow (Beta) settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enable Voice follow beta' }))
    expect(MockSpeechRecognition.instances).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    expect(MockSpeechRecognition.instances).toHaveLength(1)
    act(() => MockSpeechRecognition.instances[0].emit('hello world'))
    expect(app.container.querySelector('[data-voice-current]')?.textContent).toBe('world')
  })

  it('runs classic scrolling on the normal page without speech support', () => {
    seed(true)
    vi.stubGlobal('isSecureContext', false)
    vi.stubGlobal('SpeechRecognition', undefined)
    const app = visit('/')
    const content = app.container.querySelector<HTMLElement>('.prompter-content')!
    const viewport = content.parentElement!.parentElement!.parentElement!
    Object.defineProperty(content, 'offsetHeight', { value: 2800 })
    Object.defineProperty(viewport, 'clientHeight', { value: 800 })
    act(() => window.dispatchEvent(new Event('orientationchange')))
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    act(() => vi.advanceTimersByTime(160))
    const transform = app.container.querySelector<HTMLElement>('.will-change-transform')!.style.transform
    const offset = Number(transform.match(/translate3d\(0, (-?[\d.]+)px, 0\)/)?.[1])
    expect(offset).toBeLessThan(0)
    expect(MockSpeechRecognition.instances).toHaveLength(0)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('does not overwrite the beta preference when using normal-page settings', () => {
    seed(true)
    visit('/')
    fireEvent.change(screen.getByRole('slider', { name: 'Speed: 31' }), { target: { value: 35 } })
    act(() => vi.advanceTimersByTime(350))
    const saved = JSON.parse(localStorage.getItem(KEY)!)
    expect(saved.settings.speed).toBe(35)
    expect(saved.settings.scrollMode).toBe('voice')
    expect(saved.script).toEqual(script)
    expect(screen.getByRole('slider', { name: 'Speed: 35' })).not.toBeNull()
  })

  it('releases the mic when leaving beta and keeps normal playback isolated on return', () => {
    seed(true)
    const beta = visit('/beta')
    expect(MockSpeechRecognition.instances).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    const first = MockSpeechRecognition.instances[0]
    act(() => vi.advanceTimersByTime(350))
    beta.unmount()
    expect(first.abort).toHaveBeenCalledTimes(1)

    const normal = visit('/')
    expect(screen.queryByRole('button', { name: 'Voice follow (Beta) settings' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    expect(MockSpeechRecognition.instances).toHaveLength(1)
    act(() => vi.advanceTimersByTime(350))
    normal.unmount()

    visit('/beta/')
    expect(screen.getByRole('button', { name: 'Voice follow (Beta) settings' })).not.toBeNull()
    expect(screen.queryByRole('slider', { name: /Speed:/ })).toBeNull()
    expect(MockSpeechRecognition.instances).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }))
    expect(MockSpeechRecognition.instances).toHaveLength(2)
  })
})
