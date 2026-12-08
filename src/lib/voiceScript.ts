import { speechWords } from './speechAlignment'
import { EYE_LINE } from '../engine/useScrollEngine'

interface PunctuationContext {
  previousCharacter: string
  hasWordInBlock: boolean
}

/** Give punctuation a word owner without requiring it in speech recognition. */
function appendPunctuation(
  fragment: DocumentFragment,
  text: string,
  wordIndex: number,
  wordCount: number,
  context: PunctuationContext,
): void {
  let run = ''
  let owner = -1
  const flush = () => {
    if (!run) return
    if (owner < 0) fragment.append(run)
    else {
      const span = fragment.ownerDocument.createElement('span')
      span.dataset.voicePunctuation = String(owner)
      span.textContent = run
      fragment.append(span)
    }
    run = ''
  }
  for (const char of text) {
    if (/\s/u.test(char)) {
      flush()
      fragment.append(char)
    } else {
      const previous = context.hasWordInBlock ? wordIndex - 1 : -1
      const next = wordIndex < wordCount ? wordIndex : -1
      const opening = /[\p{Ps}\p{Pi}]/u.test(char) || (
        /["'\p{Sc}]/u.test(char) && (!context.previousCharacter || /[\s\p{Ps}\p{Pi}]/u.test(context.previousCharacter))
      )
      const target = opening || previous < 0 ? (next >= 0 ? next : wordIndex - 1) : previous
      if (target !== owner) flush()
      owner = target
      run += char
    }
    context.previousCharacter = char
  }
  flush()
}

/** Add tracker spans to text nodes only; retain imported formatting and spacing. */
export function prepareVoiceScript(html: string, language: string): { html: string; words: string[] } {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  const nodes: { node: Text; lineBreak: boolean; tokens: ReturnType<typeof speechWords> }[] = []
  let lineBreak = false
  while (walker.nextNode()) {
    if (walker.currentNode.nodeName === 'BR') lineBreak = true
    if (walker.currentNode.nodeType !== Node.TEXT_NODE) continue
    const node = walker.currentNode as Text
    nodes.push({ node, lineBreak, tokens: speechWords(node.data, language) })
    lineBreak = false
  }
  const words = nodes.flatMap(({ tokens }) => tokens.map((word) => word.normalized))
  const context: PunctuationContext = { previousCharacter: '', hasWordInBlock: false }
  let previousBlock: Element | null = null
  let wordIndex = 0

  for (const { node, tokens, lineBreak } of nodes) {
    const block = node.parentElement?.closest('p,h1,h2,h3,h4,h5,h6,li,blockquote,div') ?? doc.body
    if (block !== previousBlock) {
      context.previousCharacter = ''
      context.hasWordInBlock = false
      previousBlock = block
    }
    if (lineBreak) context.previousCharacter = '\n'
    const text = node.data
    const fragment = doc.createDocumentFragment()
    let offset = 0
    for (const word of tokens) {
      appendPunctuation(fragment, text.slice(offset, word.start), wordIndex, words.length, context)
      const span = doc.createElement('span')
      span.dataset.voiceWord = String(wordIndex++)
      span.textContent = word.text
      fragment.append(span)
      context.previousCharacter = Array.from(word.text).at(-1) ?? ''
      context.hasWordInBlock = true
      offset = word.end
    }
    appendPunctuation(fragment, text.slice(offset), wordIndex, words.length, context)
    node.replaceWith(fragment)
  }
  return { html: doc.body.innerHTML, words }
}

export function voiceWordTarget(
  word: HTMLElement,
  content: HTMLElement,
  viewport: HTMLElement,
  flipY: boolean,
): number {
  // The content is the positioned offset parent. offsetTop is untransformed;
  // mirror it explicitly rather than mixing screen and source coordinates.
  const center = word.offsetTop + word.offsetHeight / 2
  const visual = flipY ? content.offsetHeight - center : center
  return visual - viewport.clientHeight * EYE_LINE
}

/** Measure once per layout, not once per speech event. Share a stable target
 * across each line so mixed-font glyph heights cannot make the text jitter. */
export function measureVoiceWordTargets(
  words: readonly HTMLElement[],
  content: HTMLElement,
  viewport: HTMLElement,
  flipY: boolean,
): number[] {
  const eye = viewport.clientHeight * EYE_LINE
  const height = content.offsetHeight
  const fontSize = parseFloat(getComputedStyle(content).fontSize) || 30
  const tolerance = Math.max(2, fontSize * 0.3)
  let lineCenter = NaN
  return words.map((word) => {
    const center = word.offsetTop + word.offsetHeight / 2
    if (!Number.isFinite(lineCenter) || Math.abs(center - lineCenter) > tolerance) lineCenter = center
    return (flipY ? height - lineCenter : lineCenter) - eye
  })
}

/** Cache punctuation companions once, including across inline formatting boundaries. */
export function collectVoicePunctuation(content: HTMLElement, wordCount: number): HTMLElement[][] {
  const groups: HTMLElement[][] = Array.from({ length: wordCount }, () => [])
  for (const part of content.querySelectorAll<HTMLElement>('[data-voice-punctuation]')) {
    const index = Number(part.dataset.voicePunctuation)
    if (Number.isInteger(index) && index >= 0 && index < wordCount) groups[index].push(part)
  }
  return groups
}

/** Only touch words (and their punctuation) whose read/unread state changed. */
export function updateVoiceReadProgress(
  words: readonly HTMLElement[],
  previous: number,
  next: number,
  punctuation: readonly (readonly HTMLElement[])[] = [],
): number {
  const end = Math.max(-1, Math.min(words.length - 1, next))
  const mark = (index: number, read: boolean) => {
    const apply = (element: HTMLElement) => {
      if (read) element.setAttribute('data-voice-read', '')
      else element.removeAttribute('data-voice-read')
    }
    apply(words[index])
    punctuation[index]?.forEach(apply)
  }
  if (end > previous) {
    for (let i = Math.max(0, previous + 1); i <= end; i++) mark(i, true)
  } else {
    for (let i = end + 1; i <= Math.min(previous, words.length - 1); i++) mark(i, false)
  }
  return end
}

export function voiceWordAtOffset(targets: readonly number[], offset: number): number {
  let closest = 0
  let distance = Infinity
  targets.forEach((target, index) => {
    const next = Math.abs(target - offset)
    if (next < distance) {
      closest = index
      distance = next
    }
  })
  return closest
}

/** First word on the line closest to the reading line, including mirrored text. */
export function voiceWordAtEye(
  words: readonly HTMLElement[],
  content: HTMLElement,
  viewport: HTMLElement,
  offset: number,
  flipY: boolean,
): number {
  return voiceWordAtOffset(measureVoiceWordTargets(words, content, viewport, flipY), offset)
}
