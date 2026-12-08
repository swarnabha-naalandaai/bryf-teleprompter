import { describe, expect, it } from 'vitest'
import { alignSpeech, normalizeSpeechWord, SpeechMatcher, speechWords } from '../src/lib/speechAlignment'

const tokens = (text: string) => speechWords(text, 'en-US').map((word) => word.normalized)

describe('speech text alignment', () => {
  it('normalizes punctuation and contractions without losing Indic vowel signs', () => {
    expect(normalizeSpeechWord('Don’t!')).toBe('dont')
    expect(normalizeSpeechWord('हिन्दी')).toBe('हिन्दी')
    expect(tokens('Hello, world!')).toEqual(['hello', 'world'])
    expect(speechWords('你好世界', 'zh-CN').length).toBeGreaterThan(1)
  })

  it('advances according to matched words, not a chosen speed', () => {
    const script = tokens('Welcome to this voice following teleprompter demo today')
    expect(alignSpeech(script, tokens('welcome'), 0)).toBe(1)
    expect(alignSpeech(script, tokens('welcome to this voice following'), 0)).toBe(5)
    expect(alignSpeech(script, [], 0)).toBe(0)
  })

  it('tolerates a small skipped word and a recognition typo', () => {
    const script = tokens('Welcome to this wonderful teleprompter demo today')
    expect(alignSpeech(script, tokens('welcome this wonderful telepromter demo'), 0)).toBe(6)
  })

  it('requires ordered phrase evidence before jumping ahead', () => {
    const script = tokens('one two three four five six seven eight nine ten eleven twelve')
    expect(alignSpeech(script, tokens('eleven'), 0)).toBe(0)
    expect(alignSpeech(script, tokens('unrelated conversation about lunch'), 0)).toBe(0)
    expect(alignSpeech(script, tokens('eight nine ten'), 0)).toBe(10)
    expect(alignSpeech(tokens('a b c d e f g h i j'), tokens('i h g'), 0)).toBe(0)
  })

  it('does not scan the entire document to match a distant phrase', () => {
    const script = tokens(`${'filler '.repeat(80)} distant matching phrase here`)
    expect(alignSpeech(script, tokens('distant matching phrase'), 0)).toBe(0)
  })

  it('handles long continuously extended results in bounded chunks', () => {
    const words = Array.from({ length: 400 }, (_, i) => `word${i}`)
    const matcher = new SpeechMatcher(words)
    expect(matcher.update(0, words.slice(0, 200))).toBe(199)
    expect(matcher.update(0, words)).toBe(399)
    expect(matcher.update(0, words)).toBeNull()
  })

  it('does not advance twice for repeated interim/final results', () => {
    const matcher = new SpeechMatcher(tokens('go go go now'))
    expect(matcher.update(0, tokens('go'))).toBe(0)
    expect(matcher.update(0, tokens('go'))).toBeNull()
    expect(matcher.update(0, tokens('go go'))).toBe(1)
    expect(matcher.update(0, tokens('go go'))).toBeNull()
    expect(matcher.update(1, tokens('go now'))).toBe(3)
  })

  it('keeps progress on corrected partial results and recognition restarts', () => {
    const matcher = new SpeechMatcher(tokens('welcome to the demo today'))
    matcher.update(0, tokens('welcome to the demo'))
    expect(matcher.update(0, tokens('welcome'))).toBeNull()
    expect(matcher.cursor).toBe(4)
    matcher.beginSession()
    expect(matcher.update(0, tokens('today'))).toBe(4)
    matcher.reset(1)
    expect(matcher.update(0, tokens('to the'))).toBe(2)
  })
})
