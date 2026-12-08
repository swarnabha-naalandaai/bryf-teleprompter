import { hinglishWord, sameHinglishWord } from './hinglish'
import { HINGLISH_LANGUAGE, recognitionLanguage } from './speechRecognition'

export interface SpeechWord {
  text: string
  normalized: string
  start: number
  end: number
}

export function normalizeSpeechWord(word: string): string {
  return word.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
}

/** Segment both the script and transcript identically, including non-space-delimited languages. */
export function speechWords(text: string, language: string): SpeechWord[] {
  if (typeof Intl.Segmenter === 'function') {
    return Array.from(new Intl.Segmenter(recognitionLanguage(language), { granularity: 'word' }).segment(text))
      .filter((part) => part.isWordLike)
      .map(({ segment, index }) => ({
        text: segment,
        normalized: normalizeSpeechWord(segment),
        start: index,
        end: index + segment.length,
      }))
  }

  return Array.from(text.matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’][\p{L}\p{M}\p{N}]+)*/gu))
    .map((match) => ({
      text: match[0],
      normalized: normalizeSpeechWord(match[0]),
      start: match.index!,
      end: match.index! + match[0].length,
    }))
}

/** Allow a single recognition typo in longer words, but not in short/common words. */
function similarWord(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let differences = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
    } else {
      if (++differences > 1) return false
      if (a.length >= b.length) i++
      if (b.length >= a.length) j++
    }
  }
  return differences + (a.length - i) + (b.length - j) <= 1
}

interface Cell {
  score: number
  matches: number
  exact: number
  first: number
}

const EMPTY: Cell = { score: 0, matches: 0, exact: 0, first: -1 }

/**
 * Bounded local sequence alignment. Skipped words and recognition mistakes cost
 * score; unrelated speech cannot scan the whole script for a coincidental word.
 * A jump needs multiple ordered matches, with stronger evidence for larger gaps.
 */
export function alignSpeech(
  script: readonly string[],
  spoken: readonly string[],
  anchor: number,
  language?: string,
): number {
  // Some browsers keep extending one interim result for a long time. Process
  // bounded chunks so a long monologue stays linear, rather than quadratic.
  if (spoken.length > 80) {
    let next = anchor
    for (let i = 0; i < spoken.length; i += 80) {
      next = alignSpeech(script, spoken.slice(i, i + 80), next, language)
    }
    return next
  }
  const end = Math.min(script.length, anchor + Math.max(40, spoken.length + 24))
  const width = Math.max(0, end - anchor)
  // Profiles live only for this comparison, not in a retained transcript cache.
  const scriptSounds = language === HINGLISH_LANGUAGE ? script.slice(anchor, end).map(hinglishWord) : null
  const spokenSounds = language === HINGLISH_LANGUAGE ? spoken.map(hinglishWord) : null
  let previous: Cell[] = Array(width + 1).fill(EMPTY)
  let bestScore = 0
  let bestNext = anchor

  for (const [spokenIndex, word] of spoken.entries()) {
    const row: Cell[] = [EMPTY]
    for (let j = 1; j <= width; j++) {
      const index = anchor + j - 1
      const exact = word === script[index] || !!(scriptSounds && spokenSounds &&
        sameHinglishWord(scriptSounds[j - 1], spokenSounds[spokenIndex]))
      const matches = exact || similarWord(word, script[index])
      const diagonal = previous[j - 1]
      const score = diagonal.score + (matches ? (exact ? 3 : 2) : -3)
      let cell: Cell = {
        score,
        matches: diagonal.matches + Number(matches),
        exact: diagonal.exact + Number(exact),
        first: diagonal.first < 0 && matches ? index : diagonal.first,
      }
      for (const gap of [previous[j], row[j - 1]]) {
        if (gap.score - 2 > cell.score) cell = { ...gap, score: gap.score - 2 }
      }
      if (cell.score <= 0) cell = EMPTY
      row.push(cell)

      // Only a diagonal match is a real endpoint, not a gap carried forward.
      if (!matches || cell.score !== score || cell.first < anchor) continue
      const skip = cell.first - anchor
      const required = skip === 0 ? 1 : skip <= 5 ? 2 : 3
      const density = cell.matches / (index - cell.first + 1)
      if (cell.matches < required || cell.exact < Math.min(required, 2) || density < 0.55) continue
      if (cell.score > bestScore || (cell.score === bestScore && index + 1 < bestNext)) {
        bestScore = cell.score
        bestNext = index + 1
      }
    }
    previous = row
  }
  return bestNext
}

/**
 * Web Speech revises each interim result many times. Keep a fixed anchor per
 * result index so the same transcript cannot repeatedly consume repeated words.
 */
export class SpeechMatcher {
  cursor = 0
  private anchors = new Map<number, number>()

  constructor(private readonly script: readonly string[], private readonly language?: string) {}

  reset(cursor = 0): void {
    this.cursor = Math.max(0, Math.min(this.script.length, cursor))
    this.beginSession()
  }

  beginSession(): void {
    this.anchors.clear()
  }

  update(resultIndex: number, words: readonly string[]): number | null {
    const anchor = this.anchors.get(resultIndex) ?? this.cursor
    this.anchors.set(resultIndex, anchor)
    const next = alignSpeech(this.script, words, anchor, this.language)
    if (next <= this.cursor) return null
    this.cursor = next
    return next - 1
  }
}
