import { describe, expect, it, vi } from 'vitest'
import { createRecognitionPreview } from '../src/lib/recognitionPreview'

describe('temporary recognition preview', () => {
  it('retains a bounded preview without requiring a prompter render or an open panel', () => {
    const preview = createRecognitionPreview()
    preview.setText('spoken '.repeat(100))
    expect(preview.getSnapshot()?.length).toBe(240)
    preview.setText(null)
    expect(preview.getSnapshot()).toBeNull()
  })

  it('only notifies subscribers on a change and stops after the panel unsubscribes', () => {
    const preview = createRecognitionPreview()
    const listener = vi.fn()
    const unsubscribe = preview.subscribe(listener)
    preview.setText('नमस्ते dosto')
    expect(listener).toHaveBeenCalledTimes(1)
    preview.setText('नमस्ते dosto')
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    preview.setText('a new line')
    expect(listener).toHaveBeenCalledTimes(1)
    expect(preview.getSnapshot()).toBe('a new line')
  })
})
