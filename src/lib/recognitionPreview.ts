export interface RecognitionPreview {
  getSnapshot: () => string | null
  subscribe: (listener: () => void) => () => void
}

/** Only the open diagnostics panel subscribes; interim speech never rerenders the prompter. */
export function createRecognitionPreview(): RecognitionPreview & { setText: (text: string | null) => void } {
  let text: string | null = null
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => text,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setText(value) {
      const next = value?.slice(-240) || null
      if (next === text) return
      text = next
      listeners.forEach((listener) => listener())
    },
  }
}
