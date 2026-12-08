import { doubleMetaphone } from 'double-metaphone'

const CONSONANTS: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'ng',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'ny',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h', ळ: 'l',
}
const NUKTA: Record<string, string> = {
  क: 'q', ख: 'kh', ग: 'g', ज: 'z', ड: 'd', ढ: 'dh', फ: 'f', य: 'y', र: 'r',
}
const VOWELS: Record<string, string> = {
  अ: 'a', आ: 'aa', इ: 'i', ई: 'ii', उ: 'u', ऊ: 'uu', ऋ: 'ri', ॠ: 'ri',
  ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e',
}
const MATRAS: Record<string, string> = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ii', 'ु': 'u', 'ू': 'uu', 'ृ': 'ri', 'ॄ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e',
}

interface Part {
  text: string
  vowel?: boolean
  consonant?: boolean
  implicit?: boolean
}

/**
 * Hindi-oriented transliteration, not Sanskrit spelling: remove final schwas
 * and simple medial schwas, retaining conjuncts, matras, nasalization and nukta.
 * The original display text is never changed.
 */
export function transliterateHindi(word: string): string {
  const chars = Array.from(word.normalize('NFD'))
  const parts: Part[] = []
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i]
    if (CONSONANTS[char]) {
      const nukta = chars[i + 1] === '़'
      parts.push({ text: nukta ? NUKTA[char] ?? CONSONANTS[char] : CONSONANTS[char], consonant: true })
      if (nukta) i++
      if (chars[i + 1] === '्') {
        i++
      } else if (MATRAS[chars[i + 1]]) {
        parts.push({ text: MATRAS[chars[++i]], vowel: true })
      } else {
        parts.push({ text: 'a', vowel: true, implicit: true })
      }
    } else if (VOWELS[char]) {
      parts.push({ text: VOWELS[char], vowel: true })
    } else if (char === 'ं' || char === 'ँ') {
      parts.push({ text: /[पबम]/u.test(chars[i + 1] ?? '') ? 'm' : 'n', consonant: true })
    } else if (char === 'ः') {
      parts.push({ text: 'h', consonant: true })
    } else if (char >= '०' && char <= '९') {
      parts.push({ text: String(char.charCodeAt(0) - '०'.charCodeAt(0)) })
    } else if (/[a-z0-9]/i.test(char)) {
      parts.push({ text: char })
    }
  }

  const last = parts.at(-1)
  if (last?.implicit && parts.length > 2) last.text = ''
  for (let i = parts.length - 3; i >= 1; i--) {
    const part = parts[i]
    if (!part.implicit || !part.text) continue
    // V C(a) C V -> V C C V. Do not delete before an existing cluster
    // (namaste), or when the following syllable has no remaining vowel.
    if (parts[i + 1]?.consonant && parts[i + 2]?.vowel && parts[i + 2].text &&
      parts.slice(0, i).some((previous) => previous.vowel && previous.text)) {
      part.text = ''
    }
  }
  return parts.map((part) => part.text).join('')
}

// Common Roman-Hindi spellings that speech services spell differently. Keep
// short function words explicit instead of treating every short homophone alike.
const ALIASES: Record<string, string> = {
  ham: 'hum', hum: 'hum',
  hame: 'hume', hamen: 'hume', hamein: 'hume', hume: 'hume', humen: 'hume', humein: 'hume',
  hai: 'hai', hain: 'hai',
  main: 'main', mein: 'main', men: 'main', me: 'main',
  nahi: 'nahi', nahin: 'nahi',
  ye: 'ye', yeh: 'ye', yah: 'ye',
  vo: 'vo', voh: 'vo', vah: 'vo',
  dosto: 'dosto', doston: 'dosto',
  to: 'to', toh: 'to',
  kyu: 'kyu', kyun: 'kyu', kyon: 'kyu', kyo: 'kyu',
  hu: 'hun', hun: 'hun',
  yaha: 'yaha', yahan: 'yaha', vaha: 'vaha', vahan: 'vaha',
}
const SHORT_WORDS = new Set([
  ...Object.values(ALIASES), 'ka', 'ki', 'ke', 'ko', 'se', 'ne', 'na', 'ha', 'is', 'us', 'ek', 'aur',
])

export interface HinglishWord {
  canonical: string
  phonetics: string[]
  devanagari: boolean
}

export function hinglishWord(word: string): HinglishWord {
  const devanagari = /\p{Script=Devanagari}/u.test(word)
  let canonical = (devanagari ? transliterateHindi(word) : word)
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]/g, '')
    .replace(/scr/g, 'skr')
    .replace(/^follow/, 'folo')
    .replace(/ow$/g, 'o')
    .replace(/w/g, 'v')
    .replace(/aa+/g, 'a')
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/^humar/, 'hamar')
  if (Object.hasOwn(ALIASES, canonical)) canonical = ALIASES[canonical]
  const variants = [canonical]
  // Hindi transcripts often omit the nukta in borrowed z sounds (ज / ज़).
  if (devanagari && canonical.includes('j')) variants.push(canonical.replace(/j/g, 'z'))
  // English spelling hides the ch sound in natural / culture / future.
  if (!devanagari) variants.push(canonical.replace(/tural/g, 'chural').replace(/ture/g, 'char'))
  const phonetics = [...new Set(variants.flatMap((variant) => doubleMetaphone(variant)).filter(Boolean))]
  return { canonical, phonetics, devanagari }
}

/** Opt-in phonetic equivalence for mixed Hindi/English, never for other modes. */
export function sameHinglishWord(a: HinglishWord, b: HinglishWord): boolean {
  if (!a.canonical || !b.canonical) return false
  if (a.canonical === b.canonical) return true
  if (/\d/.test(a.canonical + b.canonical)) return false
  if (SHORT_WORDS.has(a.canonical) || SHORT_WORDS.has(b.canonical)) return false
  // A two-phone code is too ambiguous in general. Only accept it across
  // writing systems for a longer word, e.g. voice / वॉइस or pause / पॉज़.
  return a.phonetics.some((code) => b.phonetics.includes(code) && (
    code.length >= 3 || (
      code.length >= 2 && a.devanagari !== b.devanagari &&
      Math.max(a.canonical.length, b.canonical.length) >= 4
    )
  ))
}
