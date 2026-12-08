import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { SpeechMatcher, speechWords } from '../lib/speechAlignment'
import { createRecognitionPreview } from '../lib/recognitionPreview'
import {
  getSpeechRecognition,
  recognitionLanguage,
  speechErrorMessage,
  speechSupportIssue,
  type SpeechRecognition,
} from '../lib/speechRecognition'
import { collectVoicePunctuation, measureVoiceWordTargets, prepareVoiceScript, updateVoiceReadProgress, voiceWordAtOffset } from '../lib/voiceScript'
import type { ScrollEngine } from './useScrollEngine'

export type VoiceStatus = 'idle' | 'starting' | 'listening' | 'following' | 'waiting' | 'finished' | 'error'

export const VOICE_STATUS_LABELS: Record<VoiceStatus, string> = {
  idle: 'Ready — press Play',
  starting: 'Starting microphone…',
  listening: 'Listening — read the script',
  following: 'Following your voice',
  waiting: 'No match — read near the current line',
  finished: 'Script complete — mic off',
  error: 'Microphone stopped',
}

interface Options {
  enabled: boolean
  playing: boolean
  language: string
  scriptHtml: string
  flipY: boolean
  /** Typography/column changes can reflow words without changing total height. */
  layoutKey: string
  contentRef: MutableRefObject<HTMLDivElement | null>
  viewportRef: MutableRefObject<HTMLDivElement | null>
  engine: ScrollEngine
  onStop: () => void
}

/** Browser recognition only. Audio/transcripts are never recorded or persisted by the app. */
export function useVoiceFollow(options: Options) {
  const { enabled, playing, language, scriptHtml } = options
  const latest = useRef(options)
  latest.current = options
  const prepared = useMemo(
    () => enabled ? prepareVoiceScript(scriptHtml, language) : { html: scriptHtml, words: [] },
    [enabled, scriptHtml, language],
  )
  const matcher = useMemo(() => new SpeechMatcher(prepared.words, language), [prepared, language])
  const [status, setStatus] = useState<VoiceStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const preview = useMemo(createRecognitionPreview, [])
  const recognitionRef = useRef<SpeechRecognition | null>(null)
  const activeRef = useRef(false)
  const timers = useRef(new Set<number>())
  const statusTimer = useRef<number | null>(null)
  const highlighted = useRef<HTMLElement | null>(null)
  const needsAnchor = useRef(true)
  const wordElements = useRef<HTMLElement[]>([])
  const punctuation = useRef<HTMLElement[][]>([])
  const wordTargets = useRef<number[]>([])
  const readThrough = useRef(-1)
  const transcripts = useRef(new Map<number, string[]>())
  const ignoredPrefixes = useRef(new Map<number, string[]>())
  const ignoreUntil = useRef(0)

  const later = useCallback((callback: () => void, delay: number) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id)
      callback()
    }, delay)
    timers.current.add(id)
    return id
  }, [])

  const clearHighlight = useCallback(() => {
    highlighted.current?.removeAttribute('data-voice-current')
    highlighted.current = null
  }, [])

  const markReadThrough = useCallback((index: number) => {
    readThrough.current = updateVoiceReadProgress(wordElements.current, readThrough.current, index, punctuation.current)
  }, [])

  const clearProgress = useCallback(() => {
    clearHighlight()
    markReadThrough(-1)
  }, [clearHighlight, markReadThrough])

  const measureLayout = useCallback(() => {
    const { contentRef, viewportRef, flipY } = latest.current
    const content = contentRef.current
    const viewport = viewportRef.current
    if (content && viewport) {
      wordTargets.current = measureVoiceWordTargets(wordElements.current, content, viewport, flipY)
    }
  }, [])

  const followWord = useCallback((index: number) => {
    const target = wordTargets.current[index]
    if (target !== undefined) latest.current.engine.followTo(target)
  }, [])

  const cleanup = useCallback(() => {
    activeRef.current = false
    preview.setText(null)
    for (const id of timers.current) clearTimeout(id)
    timers.current.clear()
    statusTimer.current = null
    transcripts.current.clear()
    ignoredPrefixes.current.clear()
    const recognition = recognitionRef.current
    recognitionRef.current = null
    if (recognition) {
      // Detach before abort: late end/result events must not resurrect a session.
      recognition.onstart = recognition.onend = recognition.onresult = recognition.onerror = null
      try { recognition.abort() } catch { /* Already ended. */ }
    }
  }, [preview])

  const stop = useCallback(() => {
    cleanup()
    setStatus((current) => current === 'finished' || current === 'error' ? current : 'idle')
  }, [cleanup])

  const fail = useCallback((message: string) => {
    cleanup()
    setError(message)
    setStatus('error')
    latest.current.onStop()
  }, [cleanup])

  const anchorAtViewport = useCallback(() => {
    const { contentRef, viewportRef, engine } = latest.current
    const content = contentRef.current
    if (!content || !viewportRef.current) return
    wordElements.current = Array.from(content.querySelectorAll<HTMLElement>('[data-voice-word]'))
    punctuation.current = collectVoicePunctuation(content, wordElements.current.length)
    measureLayout()
    matcher.reset(voiceWordAtOffset(wordTargets.current, engine.getOffset()))
    needsAnchor.current = false
    clearHighlight()
    markReadThrough(matcher.cursor - 1)
  }, [matcher, clearHighlight, markReadThrough, measureLayout])

  /** Manual navigation wins. Ignore pre-jump transcripts and re-anchor after the scrub settles. */
  const reanchor = useCallback(() => {
    needsAnchor.current = true
    ignoredPrefixes.current = new Map(transcripts.current)
    ignoreUntil.current = performance.now() + 250
    clearProgress()
    setStatus((current) => current === 'finished' ? 'idle' : current)
  }, [clearProgress])

  // Called directly by the Play/tap handler, not an effect: Safari needs a user gesture.
  const start = useCallback((): boolean => {
    cleanup()
    const issue = speechSupportIssue()
    if (issue) {
      fail(issue)
      return false
    }
    if (prepared.words.length === 0) {
      fail('Add a script with readable words before starting Voice follow.')
      return false
    }
    const Constructor = getSpeechRecognition()!
    setError(null)
    setStatus('starting')
    if (matcher.cursor >= prepared.words.length) {
      latest.current.engine.rewind()
      needsAnchor.current = true
    }
    if (needsAnchor.current) anchorAtViewport()
    activeRef.current = true
    let quickEnds = 0

    const begin = (): boolean => {
      if (!activeRef.current) return false
      let recognition: SpeechRecognition
      try {
        recognition = new Constructor()
      } catch {
        fail(speechErrorMessage('unavailable'))
        return false
      }
      recognitionRef.current = recognition
      recognition.lang = recognitionLanguage(latest.current.language)
      recognition.continuous = true
      recognition.interimResults = true
      recognition.maxAlternatives = 1
      matcher.beginSession()
      transcripts.current.clear()
      ignoredPrefixes.current.clear()
      ignoreUntil.current = 0
      const startedAt = performance.now()
      const isCurrent = () => activeRef.current && recognitionRef.current === recognition
      let startTimer: number | null = later(() => {
        if (isCurrent()) fail('Speech recognition did not start. Check microphone permissions and your connection, then press Play again.')
      }, 20000)
      const clearStartTimer = () => {
        if (startTimer !== null) {
          clearTimeout(startTimer)
          timers.current.delete(startTimer)
          startTimer = null
        }
      }

      recognition.onstart = () => {
        if (!isCurrent()) return
        clearStartTimer()
        setStatus('listening')
      }
      recognition.onresult = (event) => {
        if (!isCurrent()) return
        clearStartTimer()
        quickEnds = 0
        const lastText = event.results[event.results.length - 1]?.[0]?.transcript ?? ''
        preview.setText(lastText)
        const { engine } = latest.current
        const scrubbing = engine.isScrubbing() || performance.now() < ignoreUntil.current
        if (needsAnchor.current && !scrubbing) anchorAtViewport()
        let matched: number | null = null
        let changed = false
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const text = event.results[i][0]?.transcript ?? ''
          const words = speechWords(text, latest.current.language).map((word) => word.normalized)
          const previous = transcripts.current.get(i)
          changed ||= !previous || previous.length !== words.length || words.some((word, j) => word !== previous[j])
          transcripts.current.set(i, words)
          if (scrubbing) {
            ignoredPrefixes.current.set(i, words)
            needsAnchor.current = true
            continue
          }
          // Interim transcripts can revise their tail: strip the surviving
          // common prefix, not a fixed character count captured before a jump.
          const prefix = ignoredPrefixes.current.get(i) ?? []
          let common = 0
          while (common < prefix.length && common < words.length && prefix[common] === words[common]) common++
          const next = matcher.update(i, words.slice(common))
          if (next !== null) matched = next
        }
        if (scrubbing) return
        if (matched === null) {
          // Repeated interim/final results are not new speech or lost tracking.
          if (changed && statusTimer.current === null) setStatus('waiting')
          return
        }
        const word = wordElements.current[matched]
        if (word) {
          // Progressive read coloring, no moving box and no layout reads here.
          markReadThrough(matched)
          clearHighlight()
          word.setAttribute('data-voice-current', '')
          highlighted.current = word
          followWord(matched)
        }
        setStatus('following')
        if (statusTimer.current !== null) {
          clearTimeout(statusTimer.current)
          timers.current.delete(statusTimer.current)
        }
        statusTimer.current = later(() => {
          statusTimer.current = null
          if (activeRef.current) setStatus('listening')
        }, 1400)
        if (matcher.cursor === prepared.words.length) {
          cleanup()
          setStatus('finished')
          // Let the final line settle before stopping playback; the mic is
          // already released, and no recognition restart can be scheduled.
          later(() => latest.current.onStop(), 450)
        }
      }
      recognition.onerror = ({ error: code }) => {
        if (!isCurrent() || code === 'no-speech') return
        fail(speechErrorMessage(code))
      }
      recognition.onend = () => {
        if (!isCurrent()) return
        clearStartTimer()
        recognitionRef.current = null
        recognition.onstart = recognition.onend = recognition.onresult = recognition.onerror = null
        if (performance.now() - startedAt < 3000) quickEnds++
        else quickEnds = 0
        if (quickEnds >= 5) {
          fail('Speech recognition keeps disconnecting. Press Play to retry, or use manual speed.')
          return
        }
        setStatus('listening')
        later(() => begin(), Math.min(2500, 300 * (quickEnds + 1)))
      }
      try {
        recognition.start()
        return true
      } catch (cause) {
        const denied = cause instanceof DOMException && cause.name === 'NotAllowedError'
        fail(speechErrorMessage(denied ? 'not-allowed' : 'start-failed'))
        return false
      }
    }
    return begin()
  }, [anchorAtViewport, cleanup, clearHighlight, fail, followWord, later, markReadThrough, matcher, prepared.words.length, preview])

  useEffect(() => {
    cleanup()
    needsAnchor.current = true
    clearProgress()
    wordElements.current = []
    punctuation.current = []
    wordTargets.current = []
    transcripts.current.clear()
    ignoredPrefixes.current.clear()
    setError(null)
    setStatus('idle')
    return cleanup
  }, [prepared, cleanup, clearProgress])

  useEffect(() => {
    if (!playing || !enabled) stop()
  }, [playing, enabled, stop])

  useEffect(() => {
    const pauseInBackground = () => {
      if (!activeRef.current) return
      stop()
      latest.current.onStop()
    }
    const onVisibility = () => {
      if (document.hidden) pauseInBackground()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', pauseInBackground)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', pauseInBackground)
    }
  }, [stop])

  // A layout/mirror change moves the highlighted word, not the logical cursor.
  useEffect(() => {
    if (!enabled || !playing) return
    const { contentRef, viewportRef, engine } = latest.current
    const content = contentRef.current
    const viewport = viewportRef.current
    if (!content || !viewport) return
    let disposed = false
    const place = () => {
      if (disposed) return
      measureLayout()
      if (highlighted.current && !needsAnchor.current && !engine.isScrubbing()) {
        followWord(Number(highlighted.current.dataset.voiceWord))
      }
    }
    const observer = new ResizeObserver(place)
    observer.observe(content)
    observer.observe(viewport)
    document.fonts?.addEventListener('loadingdone', place)
    void document.fonts?.ready.then(place)
    place()
    return () => {
      disposed = true
      observer.disconnect()
      document.fonts?.removeEventListener('loadingdone', place)
    }
  }, [enabled, playing, options.flipY, options.layoutKey, measureLayout, followWord])

  return {
    html: prepared.html,
    status,
    error,
    preview,
    supportIssue: speechSupportIssue(),
    start,
    stop,
    reanchor,
  }
}
