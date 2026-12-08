import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useScrollEngine } from '../src/engine/useScrollEngine'
import { DEFAULT_SETTINGS } from '../src/state/defaults'
import type { Settings } from '../src/state/types'

let callbacks: Map<number, FrameRequestCallback>
let time: number

beforeEach(() => {
  callbacks = new Map()
  time = 0
  let nextId = 0
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    callbacks.set(++nextId, cb)
    return nextId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => callbacks.delete(id))
})

afterEach(() => vi.useRealTimers())

function frames(count = 60) {
  act(() => {
    for (let i = 0; i < count; i++) {
      time += 16
      const current = Array.from(callbacks.values())
      callbacks.clear()
      current.forEach((cb) => cb(time))
    }
  })
}

function mountEngine(overrides: Partial<Settings> = {}) {
  const viewport = document.createElement('div')
  const content = document.createElement('div')
  Object.defineProperty(viewport, 'clientHeight', { value: 800 })
  Object.defineProperty(content, 'offsetHeight', { value: 2800 })
  const options = {
    viewportRef: { current: viewport }, contentRef: { current: content },
    scrollerRef: { current: document.createElement('div') },
    playing: true, settings: { ...DEFAULT_SETTINGS, ...overrides }, onReachEnd: vi.fn(),
  }
  const hook = renderHook((props) => useScrollEngine(props), { initialProps: options })
  return { ...hook, options }
}

describe('speech-paced scrolling', () => {
  it('preserves classic constant-speed scrolling', () => {
    const hook = mountEngine()
    frames(61)
    expect(hook.result.current.getOffset()).toBeCloseTo(25.92 * 0.96)
    expect(hook.options.onReachEnd).not.toHaveBeenCalled()
  })

  it('does not move in voice mode until words match, then settles without drifting', () => {
    const hook = mountEngine({ scrollMode: 'voice', speed: 50 })
    frames(600)
    expect(hook.result.current.getOffset()).toBe(0)
    expect(callbacks.size).toBe(0)
    act(() => hook.result.current.followTo(400))
    frames(60)
    expect(hook.result.current.getOffset()).toBe(400)
    frames(600)
    expect(hook.result.current.getOffset()).toBe(400)
    expect(callbacks.size).toBe(0)
    act(() => hook.result.current.followTo(400))
    expect(callbacks.size).toBe(0)
    expect(hook.options.onReachEnd).not.toHaveBeenCalled()
  })

  it('responds on the first animation frame and reaches 90% of a new line within about 100ms', () => {
    const hook = mountEngine({ scrollMode: 'voice' })
    act(() => hook.result.current.followTo(100))
    frames(1)
    expect(hook.result.current.getOffset()).toBeGreaterThan(0)
    frames(6)
    expect(hook.result.current.getOffset()).toBeGreaterThan(90)
    expect(hook.result.current.getOffset()).toBeLessThanOrEqual(100)
  })

  it('holds during drags and discards the pre-drag target', () => {
    const hook = mountEngine({ scrollMode: 'voice' })
    act(() => {
      hook.result.current.followTo(400)
      hook.result.current.beginScrub()
      hook.result.current.setOffset(100)
      hook.result.current.followTo(500)
    })
    frames()
    expect(hook.result.current.getOffset()).toBe(100)
    act(() => hook.result.current.endScrub())
    frames()
    expect(hook.result.current.getOffset()).toBe(100)
    act(() => hook.result.current.followTo(700))
    frames()
    expect(hook.result.current.getOffset()).toBe(700)
  })

  it('clamps speech targets and respects vertical mirroring', () => {
    const hook = mountEngine({ scrollMode: 'voice', flipY: true })
    expect(hook.result.current.getOffset()).toBe(2000)
    act(() => hook.result.current.followTo(1500))
    frames()
    expect(hook.result.current.getOffset()).toBe(1500)
    act(() => hook.result.current.followTo(-100))
    frames()
    expect(hook.result.current.getOffset()).toBe(0)
    act(() => hook.result.current.followTo(4000))
    frames()
    expect(hook.result.current.getOffset()).toBe(2000)
  })

  it('stops immediately on Pause and never reuses the old speech target', () => {
    const hook = mountEngine({ scrollMode: 'voice' })
    act(() => hook.result.current.followTo(900))
    frames(5)
    hook.rerender({ ...hook.options, playing: false })
    const offset = hook.result.current.getOffset()
    frames(60)
    expect(hook.result.current.getOffset()).toBe(offset)
    hook.rerender(hook.options)
    frames(60)
    expect(hook.result.current.getOffset()).toBe(offset)
  })
})
