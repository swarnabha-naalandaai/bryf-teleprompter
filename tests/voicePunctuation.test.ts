import { describe, expect, it, vi } from 'vitest'
import { collectVoicePunctuation, prepareVoiceScript, updateVoiceReadProgress } from '../src/lib/voiceScript'

function prepare(html: string) {
  const prepared = prepareVoiceScript(html, 'en-US')
  const root = document.createElement('div')
  root.innerHTML = prepared.html
  const words = Array.from(root.querySelectorAll<HTMLElement>('[data-voice-word]'))
  const punctuation = collectVoicePunctuation(root, words.length)
  return { root, words, punctuation, prepared }
}

const readText = (root: HTMLElement) => Array.from(root.querySelectorAll('[data-voice-read]'))
  .map((element) => element.textContent).join('')

describe('spoken punctuation', () => {
  it.each([
    ['<p>Hello, world!</p>', 'Hello,'],
    ['<p>“Hello,” (world)!</p>', '“Hello,”'],
    ['<p>"Hello," \'world\'…</p>', '"Hello,"'],
    ['<p>“<strong>Hello</strong>,” <em>(world)</em>!</p>', '“Hello,”'],
    ['<p><strong>नमस्ते</strong>, दोस्तों।</p>', 'नमस्ते,'],
    ['<p>Namaste, <strong>dosto</strong>! Aaj…</p>', 'Namaste,'],
    ['<p>Hello—world; next: line?</p>', 'Hello—'],
    ['<p>Hello!<br>"World?"</p>', 'Hello!'],
    ['<p>Done.</p><p>"Next."</p>', 'Done.'],
    ['<p>₹500, $20.</p>', '₹500,'],
    ['<p>Hello🙂 world.</p>', 'Hello🙂'],
    ['<p>James\' book.</p>', 'James\''],
    ['<p>Hello… world॥</p>', 'Hello…'],
  ])('marks punctuation with its word while preserving %s', (html, firstRead) => {
    const { root, words, punctuation, prepared } = prepare(html)
    const original = document.createElement('div')
    original.innerHTML = html
    expect(root.textContent).toBe(original.textContent)
    expect(words).toHaveLength(prepared.words.length)
    expect(words.map((word) => word.dataset.voiceWord)).toEqual(words.map((_, i) => String(i)))
    let read = updateVoiceReadProgress(words, -1, 0, punctuation)
    expect(readText(root)).toBe(firstRead)
    read = updateVoiceReadProgress(words, read, words.length - 1, punctuation)
    expect(readText(root)).toBe(root.textContent!.replace(/\s/gu, ''))
    read = updateVoiceReadProgress(words, read, 0, punctuation)
    expect(readText(root)).toBe(firstRead)
    updateVoiceReadProgress(words, read, -1, punctuation)
    expect(root.querySelectorAll('[data-voice-read]')).toHaveLength(0)
  })

  it('keeps opening punctuation unread until its following word is spoken', () => {
    const { root, words, punctuation } = prepare('<p>Hello, “<strong>world</strong>!”</p>')
    const read = updateVoiceReadProgress(words, -1, 0, punctuation)
    const openingQuote = Array.from(root.querySelectorAll<HTMLElement>('[data-voice-punctuation]'))
      .find((part) => part.textContent === '“')!
    expect(openingQuote.dataset.voicePunctuation).toBe('1')
    expect(openingQuote.hasAttribute('data-voice-read')).toBe(false)
    const comma = root.querySelector<HTMLElement>('[data-voice-punctuation="0"]')!
    const write = vi.spyOn(comma, 'setAttribute')
    updateVoiceReadProgress(words, read, 1, punctuation)
    expect(openingQuote.hasAttribute('data-voice-read')).toBe(true)
    expect(readText(root)).toBe('Hello,“world!”')
    expect(write).not.toHaveBeenCalled()
  })

  it('does not add punctuation to recognition tokens or change imported formatting', () => {
    const { root, prepared } = prepare('<p style="margin-bottom:1.8em">“Hello,” <strong>world</strong>!<br>Next?</p>')
    expect(prepared.words).toEqual(['hello', 'world', 'next'])
    expect(root.querySelector('strong')?.textContent).toBe('world')
    expect(root.querySelector('p')?.style.marginBottom).toBe('1.8em')
    expect(root.querySelector('br')).not.toBeNull()
  })

  it('preserves punctuation-only content without creating nonexistent word owners', () => {
    const { root, prepared } = prepare('<p>… — !</p>')
    expect(prepared.words).toEqual([])
    expect(root.textContent).toBe('… — !')
    expect(root.querySelector('[data-voice-punctuation]')).toBeNull()
  })
})
