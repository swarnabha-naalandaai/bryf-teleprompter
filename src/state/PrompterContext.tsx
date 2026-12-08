import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type Dispatch,
  type ReactNode,
} from 'react'
import { loadState, saveState } from './persistence'
import { prompterReducer } from './prompterReducer'
import type { Action, PrompterState } from './types'

interface Ctx {
  state: PrompterState
  dispatch: Dispatch<Action>
  betaEnabled: boolean
}

const PrompterCtx = createContext<Ctx | null>(null)

export function PrompterProvider({ children, betaEnabled = false }: { children: ReactNode; betaEnabled?: boolean }) {
  const [rawState, dispatch] = useReducer(prompterReducer, undefined, loadState)
  // Keep the saved beta preference, but never expose a voice-mode state to the
  // normal page. Engines, playback handlers and controls all see classic mode.
  const settings = useMemo(
    () => !betaEnabled && rawState.settings.scrollMode === 'voice'
      ? { ...rawState.settings, scrollMode: 'classic' as const }
      : rawState.settings,
    [rawState.settings, betaEnabled],
  )
  const state = useMemo(() => ({ ...rawState, settings }), [rawState, settings])

  useEffect(() => {
    saveState(rawState)
  }, [rawState.settings, rawState.script])

  const value = useMemo(() => ({ state, dispatch, betaEnabled }), [state, betaEnabled])
  return <PrompterCtx.Provider value={value}>{children}</PrompterCtx.Provider>
}

export function usePrompter(): Ctx {
  const ctx = useContext(PrompterCtx)
  if (!ctx) throw new Error('usePrompter must be used inside <PrompterProvider>')
  return ctx
}
