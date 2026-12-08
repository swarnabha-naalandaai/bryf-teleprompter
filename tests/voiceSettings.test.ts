import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, SAMPLE_SCRIPT } from '../src/state/defaults'
import { loadState, saveState } from '../src/state/persistence'
import { prompterReducer } from '../src/state/prompterReducer'
import { HINGLISH_LANGUAGE, SPEECH_LANGUAGES } from '../src/lib/speechRecognition'

beforeEach(() => localStorage.clear())

describe('beta settings', () => {
  it('defaults to classic mode and migrates existing settings without changing speed', () => {
    expect(loadState().settings.scrollMode).toBe('classic')
    localStorage.setItem('bryf-teleprompter/v2', JSON.stringify({ settings: { speed: 32 }, script: SAMPLE_SCRIPT }))
    const loaded = loadState()
    expect(loaded.settings.speed).toBe(32)
    expect(loaded.settings.scrollMode).toBe('classic')
    expect(loaded.settings.speechLanguage).toBe('en-US')
    expect(loaded.playing).toBe(false)
  })

  it('validates saved guidance/language and never restores microphone playback', () => {
    localStorage.setItem('bryf-teleprompter/v2', JSON.stringify({
      settings: { scrollMode: 'unknown', speechLanguage: 'invalid-language' }, playing: true,
    }))
    expect(loadState().settings.scrollMode).toBe('classic')
    expect(loadState().settings.speechLanguage).toBe('en-US')
    expect(loadState().playing).toBe(false)
    localStorage.setItem('bryf-teleprompter/v2', JSON.stringify({
      settings: { scrollMode: 'voice', speechLanguage: 'hi-IN' }, playing: true,
    }))
    expect(loadState().settings.scrollMode).toBe('voice')
    expect(loadState().settings.speechLanguage).toBe('hi-IN')
    expect(loadState().playing).toBe(false)
  })

  it('offers only Hindi, English and Hinglish', () => {
    expect(SPEECH_LANGUAGES.map(({ label }) => label)).toEqual(['Hindi', 'English', 'Hinglish'])
  })

  it.each(['en-GB', 'en-IN', 'fr-FR', 'bn-IN'])('migrates a removed saved language (%s) to the English choice', (language) => {
    localStorage.setItem('bryf-teleprompter/v2', JSON.stringify({
      settings: { speechLanguage: language, speed: 32 }, script: SAMPLE_SCRIPT,
    }))
    const state = loadState()
    expect(state.settings.speechLanguage).toBe('en-US')
    expect(state.settings.speed).toBe(32)
    expect(state.script).toEqual(SAMPLE_SCRIPT)
  })

  it('remembers the Hinglish mode without starting the microphone', () => {
    localStorage.setItem('bryf-teleprompter/v2', JSON.stringify({
      settings: { scrollMode: 'voice', speechLanguage: HINGLISH_LANGUAGE }, playing: true,
    }))
    expect(loadState().settings.speechLanguage).toBe(HINGLISH_LANGUAGE)
    expect(loadState().playing).toBe(false)
  })

  it('pauses on guidance/language changes without altering the manual speed', () => {
    const playing = { ...loadState(), playing: true }
    const voice = prompterReducer(playing, { type: 'SET_SETTING', key: 'scrollMode', value: 'voice' })
    expect(voice.playing).toBe(false)
    expect(voice.settings.speed).toBe(DEFAULT_SETTINGS.speed)
    const changed = prompterReducer({ ...voice, playing: true }, { type: 'SET_SETTING', key: 'speechLanguage', value: 'hi-IN' })
    expect(changed.playing).toBe(false)
    expect(prompterReducer(playing, { type: 'SET_SETTING', key: 'fontSize', value: 60 }).playing).toBe(true)
  })

  it('persists only settings and the original script, not listening/session state', () => {
    vi.useFakeTimers()
    try {
      const state = { ...loadState(), playing: true }
      saveState(state)
      vi.advanceTimersByTime(300)
      const saved = JSON.parse(localStorage.getItem('bryf-teleprompter/v2')!)
      expect(Object.keys(saved).sort()).toEqual(['script', 'settings'])
      expect(saved.script).toEqual(SAMPLE_SCRIPT)
    } finally {
      vi.useRealTimers()
    }
  })
})
