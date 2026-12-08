/** Minimal Web Speech types: Safari still exposes the prefixed constructor. */
export interface SpeechResult {
  readonly isFinal: boolean
  readonly length: number
  readonly [index: number]: { transcript: string }
}

export interface SpeechResultEvent {
  readonly resultIndex: number
  readonly results: { readonly length: number; readonly [index: number]: SpeechResult }
}

export interface SpeechRecognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onstart: (() => void) | null
  onend: (() => void) | null
  onresult: ((event: SpeechResultEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  start(): void
  abort(): void
}

type RecognitionConstructor = new () => SpeechRecognition

export function getSpeechRecognition(): RecognitionConstructor | null {
  const browser = window as Window & {
    SpeechRecognition?: RecognitionConstructor
    webkitSpeechRecognition?: RecognitionConstructor
  }
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition ?? null
}

export function speechSupportIssue(): string | null {
  if (!window.isSecureContext) {
    return 'Voice follow needs HTTPS or localhost. An iPad LAN address over HTTP will not work.'
  }
  if (!getSpeechRecognition()) {
    return 'Speech recognition is unavailable in this browser. Try a current Safari or Chrome, or use manual speed.'
  }
  return null
}

export function speechErrorMessage(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone or speech recognition access was denied. Allow access in your browser and device settings, then press Play again.'
    case 'audio-capture':
      return 'No microphone is available. Connect one and check that another app is not using it.'
    case 'network':
      return 'Speech recognition could not connect. Check your internet connection, or switch to manual speed.'
    case 'language-not-supported':
      return 'This speech language is unavailable on your device. Choose another language, or use manual speed.'
    default:
      return 'Speech recognition stopped. Press Play to retry, or switch to manual speed.'
  }
}

// A saved application mode, not a locale sent to the recognition service.
export const HINGLISH_LANGUAGE = 'hi-IN-x-hinglish'

export function recognitionLanguage(language: string): string {
  return language === HINGLISH_LANGUAGE ? 'hi-IN' : language
}

export const SPEECH_LANGUAGES = [
  { value: 'hi-IN', label: 'Hindi' },
  { value: 'en-US', label: 'English' },
  { value: HINGLISH_LANGUAGE, label: 'Hinglish' },
] as const
