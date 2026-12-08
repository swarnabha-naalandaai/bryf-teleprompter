import { describe, expect, it, vi } from 'vitest'
import { measureVoiceWordTargets, prepareVoiceScript, updateVoiceReadProgress, voiceWordAtEye, voiceWordTarget } from '../src/lib/voiceScript'

const dimension = (element: HTMLElement, name: string, value: number) =>
  Object.defineProperty(element, name, { configurable: true, value })

describe('voice script markup', () => {
  it('preserves formatting, paragraphs, punctuation, spaces and line breaks', () => {
    const source = '<h2>Demo!</h2><p style="margin-bottom:1.8em">Hello <strong>brave world</strong>.<br>Don’t stop.</p>'
    const prepared = prepareVoiceScript(source, 'en-US')
    const root = document.createElement('div')
    root.innerHTML = prepared.html
    expect(prepared.words).toEqual(['demo', 'hello', 'brave', 'world', 'dont', 'stop'])
    expect(root.textContent).toBe('Demo!Hello brave world.Don’t stop.')
    expect(root.querySelector('strong')?.textContent).toBe('brave world')
    expect(root.querySelector('p')?.style.marginBottom).toBe('1.8em')
    expect(root.querySelector('br')).not.toBeNull()
    expect(Array.from(root.querySelectorAll('[data-voice-word]')).map((el) => el.getAttribute('data-voice-word')))
      .toEqual(['0', '1', '2', '3', '4', '5'])
  })

  it('does not interpret escaped script text as HTML', () => {
    const prepared = prepareVoiceScript('<p>&lt;img src=x onerror=alert(1)&gt; &amp; hello</p>', 'en-US')
    const root = document.createElement('div')
    root.innerHTML = prepared.html
    expect(root.querySelector('img')).toBeNull()
    expect(root.textContent).toBe('<img src=x onerror=alert(1)> & hello')
  })

  it('places matched words at the reading line on either vertical mirror axis', () => {
    const content = document.createElement('div')
    const viewport = document.createElement('div')
    const word = document.createElement('span')
    dimension(content, 'offsetHeight', 2000)
    dimension(viewport, 'clientHeight', 800)
    dimension(word, 'offsetTop', 500)
    dimension(word, 'offsetHeight', 40)
    expect(voiceWordTarget(word, content, viewport, false)).toBe(240)
    expect(voiceWordTarget(word, content, viewport, true)).toBe(1200)
  })

  it('uses one stable scroll target per line despite mixed-font glyph heights', () => {
    const content = document.createElement('div')
    const viewport = document.createElement('div')
    dimension(content, 'offsetHeight', 2000)
    dimension(viewport, 'clientHeight', 800)
    const words = [[500, 40], [500, 48], [550, 40]].map(([top, height]) => {
      const span = document.createElement('span')
      dimension(span, 'offsetTop', top)
      dimension(span, 'offsetHeight', height)
      return span
    })
    expect(measureVoiceWordTargets(words, content, viewport, false)).toEqual([240, 240, 290])
    expect(measureVoiceWordTargets(words, content, viewport, true)).toEqual([1200, 1200, 1150])
  })

  it('colors the spoken prefix incrementally and supports backward jumps and reset', () => {
    const words = Array.from({ length: 5 }, () => document.createElement('span'))
    let read = updateVoiceReadProgress(words, -1, 2)
    expect(words.map((el) => el.hasAttribute('data-voice-read'))).toEqual([true, true, true, false, false])
    const firstWrite = vi.spyOn(words[0], 'setAttribute')
    read = updateVoiceReadProgress(words, read, 100)
    expect(firstWrite).not.toHaveBeenCalled()
    expect(read).toBe(4)
    read = updateVoiceReadProgress(words, read, 1)
    expect(words.map((el) => el.hasAttribute('data-voice-read'))).toEqual([true, true, false, false, false])
    read = updateVoiceReadProgress(words, read, -1)
    expect(read).toBe(-1)
    expect(words.some((el) => el.hasAttribute('data-voice-read'))).toBe(false)
    expect(updateVoiceReadProgress([], -1, 10)).toBe(-1)
  })

  it('anchors to the first word on the closest visible line', () => {
    const content = document.createElement('div')
    const viewport = document.createElement('div')
    dimension(content, 'offsetHeight', 2000)
    dimension(viewport, 'clientHeight', 800)
    const words = [500, 500, 600, 600].map((top) => {
      const span = document.createElement('span')
      dimension(span, 'offsetTop', top)
      dimension(span, 'offsetHeight', 40)
      return span
    })
    expect(voiceWordAtEye(words, content, viewport, 340, false)).toBe(2)
    expect(voiceWordAtEye(words, content, viewport, 1100, true)).toBe(2)
  })
})
