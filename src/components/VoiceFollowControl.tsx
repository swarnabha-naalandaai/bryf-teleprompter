import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { VOICE_STATUS_LABELS, type VoiceStatus } from '../engine/useVoiceFollow'
import { HINGLISH_LANGUAGE, SPEECH_LANGUAGES } from '../lib/speechRecognition'
import { MicrophoneIcon } from './icons'
import type { RecognitionPreview } from '../lib/recognitionPreview'

interface Props {
  enabled: boolean
  language: string
  status: VoiceStatus
  error: string | null
  preview: RecognitionPreview
  supportIssue: string | null
  onModeChange: (enabled: boolean) => void
  onLanguageChange: (language: string) => void
}

function HeardPreview({ preview }: { preview: RecognitionPreview }) {
  const heardText = useSyncExternalStore(preview.subscribe, preview.getSnapshot, preview.getSnapshot)
  return (
    <section aria-labelledby="voice-heard-title" className="rounded-xl border border-neutral-700 p-3">
      <h3 id="voice-heard-title" className="mb-2 text-xs font-medium text-neutral-400">Last heard (not saved)</h3>
      <p data-voice-heard dir="auto" className="break-words text-sm text-neutral-200">
        {heardText ?? 'Nothing heard yet. Close settings, press Play and read a line.'}
      </p>
    </section>
  )
}

export default function VoiceFollowControl({
  enabled, language, status, error, preview, supportIssue, onModeChange, onLanguageChange,
}: Props) {
  const [open, setOpen] = useState(false)
  const dialogRef = useRef<HTMLDialogElement | null>(null)

  useEffect(() => {
    if (open && !dialogRef.current?.open) dialogRef.current?.showModal()
  }, [open])

  const choose = (voice: boolean) => {
    onModeChange(voice)
    dialogRef.current?.close()
  }

  const label = supportIssue ? 'Unavailable — tap for details'
    : error ? 'Mic stopped — tap for details'
    : VOICE_STATUS_LABELS[status]

  return (
    <>
      <button
        type="button"
        aria-label="Voice follow (Beta) settings"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={`flex min-h-14 items-center gap-2 rounded-lg px-3 text-left ${
          enabled ? 'bg-blue-600/25 text-blue-100 ring-1 ring-blue-500/60' : 'text-neutral-200 active:bg-neutral-700'
        }`}
      >
        <MicrophoneIcon />
        <span className="flex max-w-48 flex-col gap-1">
          <span className="flex items-center gap-2 text-sm font-medium">
            Voice follow
            <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">Beta</span>
          </span>
          <span role="status" className={`text-[11px] leading-tight ${enabled && (error || supportIssue) ? 'text-red-300' : 'text-neutral-300'}`}>
            {enabled ? `Auto pace · ${label}` : 'Try hands-free pacing'}
          </span>
        </span>
      </button>

      {open && createPortal(
        <dialog
          ref={dialogRef}
          data-toolbar
          aria-labelledby="voice-follow-title"
          aria-describedby="voice-follow-description"
          onClose={() => setOpen(false)}
          onClick={(event) => {
            if (event.target === event.currentTarget) event.currentTarget.close()
          }}
          className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-neutral-700 bg-neutral-900 p-0 text-neutral-100 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
        >
          <div className="flex flex-col gap-4 p-5">
            <h2 id="voice-follow-title" className="text-lg font-semibold">Voice follow <span className="text-amber-300">Beta</span></h2>
            <p id="voice-follow-description" className="text-sm leading-relaxed text-neutral-300">
              Read at your own pace. The script follows the words you say and holds its place
              when you pause or go off-script. Already-spoken text fades to a softer shade,
              keeping the unread text clear. No speed adjustment needed.
            </p>

            <label className="flex flex-col gap-2 text-sm">
              Speech language
              <select
                value={language}
                onChange={(event) => onLanguageChange(event.target.value)}
                className="min-h-11 rounded-lg border border-neutral-600 bg-neutral-950 px-3 text-neutral-100"
              >
                {SPEECH_LANGUAGES.map(({ value, label: name }) => <option key={value} value={value}>{name}</option>)}
              </select>
              <span className="text-xs text-neutral-400">
                {language === HINGLISH_LANGUAGE
                  ? 'Uses Hindi (India) recognition and phonetic matching for Roman Hindi, Devanagari and English. Mixed-language accuracy varies by browser.'
                  : 'For Roman Hindi mixed with English, choose Hinglish. Language availability and accuracy vary by browser.'}
              </span>
            </label>

            {enabled && <HeardPreview preview={preview} />}

            <div className="rounded-xl border border-neutral-700 bg-neutral-950/60 p-3 text-xs leading-relaxed text-neutral-300">
              <p>The microphone starts only when you press Play. Pause turns it off. Drag or swipe to change your place, then continue reading.</p>
              <p className="mt-2">
                Your browser may send audio to its speech service (for example, Apple or Google),
                which may require internet access. This app does not record or store audio or transcripts.{' '}
                <a href="/privacy.html" target="_blank" rel="noopener noreferrer" className="text-blue-300 underline">Privacy details</a>
              </p>
            </div>

            {(supportIssue || error) && (
              <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
                {supportIssue ?? error}
              </p>
            )}

            <button
              type="button"
              disabled={!!supportIssue}
              onClick={() => choose(true)}
              className="min-h-12 rounded-xl bg-blue-600 px-4 py-3 text-sm font-medium text-white active:bg-blue-700 disabled:opacity-40"
            >
              {enabled ? 'Keep Voice follow' : 'Enable Voice follow beta'}
            </button>
            <button
              type="button"
              onClick={() => choose(false)}
              className="min-h-11 rounded-xl border border-neutral-600 px-4 text-sm text-neutral-200 active:bg-neutral-800"
            >
              Use manual speed
            </button>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="min-h-11 rounded-lg text-sm text-neutral-400 active:bg-neutral-800"
            >
              Close
            </button>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  )
}
