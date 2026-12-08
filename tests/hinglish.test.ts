import { describe, expect, it } from 'vitest'
import { hinglishWord, sameHinglishWord, transliterateHindi } from '../src/lib/hinglish'
import { alignSpeech, SpeechMatcher, speechWords } from '../src/lib/speechAlignment'
import { HINGLISH_LANGUAGE, recognitionLanguage } from '../src/lib/speechRecognition'
import { prepareVoiceScript } from '../src/lib/voiceScript'
import { HINGLISH_PASSAGES } from './fixtures/hinglish'

const tokens = (text: string) => speechWords(text, HINGLISH_LANGUAGE).map((word) => word.normalized)

describe('Hinglish matching', () => {
  it.each([
    ['नमस्ते', 'namaste'], ['दोस्तों', 'doston'], ['करना', 'karnaa'],
    ['अपनी', 'apnii'], ['पढ़ना', 'padhnaa'], ['आवाज़', 'aavaaz'],
    ['स्क्रिप्ट', 'skript'], ['स्पीड', 'spiid'], ['शुरू', 'shuruu'],
  ])('transliterates %s without losing Hindi marks or conjuncts', (word, roman) => {
    expect(transliterateHindi(word)).toBe(roman)
  })

  it.each([
    ['namaste', 'नमस्ते'], ['dosto', 'दोस्तों'], ['aaj', 'आज'], ['hum', 'हम'],
    ['rahe', 'रहे'], ['hain', 'हैं'], ['ek', 'एक'], ['hamari', 'हमारी'],
    ['awaaz', 'आवाज़'], ['humein', 'हमें'], ['mein', 'में'], ['main', 'मैं'],
    ['nahi', 'नहीं'], ['bhi', 'भी'], ['karna', 'करना'], ['padhna', 'पढ़ना'],
    ['dheere', 'धीरे'], ['thoda', 'थोड़ा'], ['speed', 'स्पीड'], ['script', 'स्क्रिप्ट'],
    ['teleprompter', 'टेलीप्रॉम्प्टर'], ['voice', 'वॉइस'], ['following', 'फॉलोइंग'],
    ['pause', 'पॉज़'], ['manually', 'मैन्युअली'], ['delivery', 'डिलीवरी'],
    ['normally', 'नॉर्मली'], ['robotic', 'रोबोटिक'], ['background', 'बैकग्राउंड'],
    ['focus', 'फोकस'], ['technology', 'टेक्नोलॉजी'], ['interesting', 'इंटरेस्टिंग'],
    ['presentation', 'प्रेजेंटेशन'], ['natural', 'नैचुरल'], ['adjust', 'एडजस्ट'],
    ['clearly', 'क्लियरली'], ['audience', 'ऑडियंस'],
  ])('matches Roman %s to recognized %s', (roman, hindi) => {
    const a = hinglishWord(roman)
    const b = hinglishWord(hindi)
    expect(sameHinglishWord(a, b), JSON.stringify({ a, b })).toBe(true)
  })

  it.each([
    ['ka', 'कि'], ['ki', 'के'], ['hum', 'हमें'], ['main', 'मनी'],
    ['voice', 'वर्ल्ड'], ['script', 'hello'], ['plan2', 'प्लान3'],
  ])('does not collapse unrelated or ambiguous words: %s / %s', (a, b) => {
    expect(sameHinglishWord(hinglishWord(a), hinglishWord(b))).toBe(false)
  })

  it('handles arbitrary script words safely', () => {
    expect(hinglishWord('constructor').canonical).toBe('constructor')
    expect(sameHinglishWord(hinglishWord('こんにちは'), hinglishWord('안녕하세요'))).toBe(false)
  })

  it('uses a real Hindi recognition locale, not the application mode identifier', () => {
    expect(recognitionLanguage(HINGLISH_LANGUAGE)).toBe('hi-IN')
    expect(recognitionLanguage('en-IN')).toBe('en-IN')
    expect(speechWords('नमस्ते dosto', HINGLISH_LANGUAGE).map((word) => word.text)).toEqual(['नमस्ते', 'dosto'])
  })

  it('tracks the supplied Roman Hinglish introduction against a mixed Hindi/English transcript', () => {
    const script = tokens('Namaste dosto! Aaj hum try kar rahe hain ek smart teleprompter. Iska idea simple hai hum apne natural pace mein bolein aur script hamari awaaz ko follow kare.')
    const spoken = tokens('नमस्ते दोस्तों आज हम try कर रहे हैं एक स्मार्ट टेलीप्रॉम्प्टर इसका idea simple है हम अपने natural pace में बोलें और स्क्रिप्ट हमारी आवाज़ को फॉलो करे')
    expect(alignSpeech(script, spoken, 0, HINGLISH_LANGUAGE)).toBe(script.length)
  })

  it('follows every paragraph of the supplied script using representative Hindi-only transcripts', () => {
    const script = tokens(HINGLISH_PASSAGES.map((passage) => passage.script).join(' '))
    const matcher = new SpeechMatcher(script, HINGLISH_LANGUAGE)
    let expected = 0
    HINGLISH_PASSAGES.forEach((passage, index) => {
      const recognized = tokens(passage.transcript)
      matcher.update(index, recognized.slice(0, 6))
      matcher.update(index, recognized)
      expected += tokens(passage.script).length
      expect(matcher.cursor, passage.script).toBe(expected)
      expect(matcher.update(index, recognized)).toBeNull()
    })
  })

  it('keeps up with word-by-word Hindi results throughout the sample, not just completed paragraphs', () => {
    for (const passage of HINGLISH_PASSAGES) {
      const script = tokens(passage.script)
      const spoken = tokens(passage.transcript)
      expect(spoken.length).toBe(script.length)
      const matcher = new SpeechMatcher(script, HINGLISH_LANGUAGE)
      for (let count = 1; count <= spoken.length; count++) {
        matcher.update(0, spoken.slice(0, count))
        expect(matcher.cursor, `${passage.script} (spoken: ${count})`).toBeGreaterThanOrEqual(Math.max(0, count - 3))
        expect(matcher.cursor, `${passage.script} (spoken: ${count})`).toBeLessThanOrEqual(count)
      }
      expect(matcher.cursor).toBe(script.length)
    }
  })

  it('preserves progress through incremental mixed-script results and repeated words', () => {
    const matcher = new SpeechMatcher(tokens('hum hum ab bolenge'), HINGLISH_LANGUAGE)
    expect(matcher.update(0, tokens('हम'))).toBe(0)
    expect(matcher.update(0, tokens('हम'))).toBeNull()
    expect(matcher.update(0, tokens('हम हम'))).toBe(1)
    expect(matcher.update(0, tokens('हम हम अब'))).toBe(2)
    matcher.beginSession()
    expect(matcher.update(0, tokens('बोलेंगे'))).toBe(3)
  })

  it('keeps phonetic matching opt-in and does not jump on unrelated speech', () => {
    const script = tokens('namaste dosto aaj hum ek demo kar rahe hain')
    expect(alignSpeech(script, tokens('नमस्ते दोस्तों'), 0, 'en-US')).toBe(0)
    expect(alignSpeech(script, tokens('नमस्ते दोस्तों'), 0, 'hi-IN')).toBe(0)
    expect(alignSpeech(script, tokens('आज मौसम बहुत खराब है'), 0, HINGLISH_LANGUAGE)).toBe(0)
  })

  it('leaves the visible Roman script, formatting and word indexes unchanged', () => {
    const prepared = prepareVoiceScript('<p>Namaste <strong>dosto!</strong> Aaj hum bolenge.</p>', HINGLISH_LANGUAGE)
    const root = document.createElement('div')
    root.innerHTML = prepared.html
    expect(root.textContent).toBe('Namaste dosto! Aaj hum bolenge.')
    expect(root.querySelector('strong')?.textContent).toBe('dosto!')
    expect(prepared.words).toEqual(['namaste', 'dosto', 'aaj', 'hum', 'bolenge'])
  })
})
