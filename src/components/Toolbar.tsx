import { useRef, useState } from "react";
import { SETTING_LIMITS } from "../state/defaults";
import { usePrompter } from "../state/PrompterContext";
import AppearanceControl from "./AppearanceControl";
import ImportButton from "./ImportButton";
import RangeControl from "./RangeControl";
import ToolbarButton from "./ToolbarButton";
import VoiceFollowControl from "./VoiceFollowControl";
import type { VoiceStatus } from "../engine/useVoiceFollow";
import type { RecognitionPreview } from "../lib/recognitionPreview";
import {
  AlignIcon,
  FlipXIcon,
  FlipYIcon,
  FullscreenIcon,
  GripIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  RewindIcon,
} from "./icons";

interface Props {
  fullscreenActive: boolean;
  fullscreenSupported: boolean;
  onFullscreenToggle: () => void;
  onRewind: () => void;
  onTogglePlay: () => void;
  voiceStatus: VoiceStatus;
  voiceError: string | null;
  voicePreview: RecognitionPreview;
  voiceSupportIssue: string | null;
}

export default function Toolbar({
  fullscreenActive,
  fullscreenSupported,
  onFullscreenToggle,
  onRewind,
  onTogglePlay,
  voiceStatus,
  voiceError,
  voicePreview,
  voiceSupportIssue,
}: Props) {
  const { state, dispatch, betaEnabled } = usePrompter();
  const { settings, playing } = state;
  const barRef = useRef<HTMLDivElement | null>(null);
  const grabOffset = useRef(0);
  const [dragTop, setDragTop] = useState<number | null>(null);

  const set = <K extends keyof typeof settings>(
    key: K,
    value: (typeof settings)[K],
  ) => dispatch({ type: "SET_SETTING", key, value });

  // Grip drags the whole bar between the top and bottom edge.
  const startDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect) return;
    grabOffset.current = e.clientY - rect.top;
    setDragTop(rect.top);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragTop === null) return;
    const height = barRef.current?.offsetHeight ?? 0;
    const next = Math.min(
      window.innerHeight - height,
      Math.max(0, e.clientY - grabOffset.current),
    );
    setDragTop(next);
  };

  const endDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragTop === null) return;
    const height = barRef.current?.offsetHeight ?? 0;
    set(
      "toolbarSide",
      dragTop + height / 2 < window.innerHeight / 2 ? "top" : "bottom",
    );
    setDragTop(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const docked = settings.toolbarSide;
  const position =
    dragTop !== null
      ? { top: `${dragTop}px` }
      : docked === "top"
        ? { top: 0 }
        : { bottom: 0 };

  return (
    <div
      ref={barRef}
      data-toolbar
      className="fixed inset-x-0 z-10 border-neutral-800 bg-neutral-950/95 backdrop-blur"
      style={{
        ...position,
        paddingTop: docked === "top" ? "env(safe-area-inset-top)" : undefined,
        paddingBottom:
          docked === "bottom" ? "env(safe-area-inset-bottom)" : undefined,
        borderBottomWidth: docked === "top" ? 1 : 0,
        borderTopWidth: docked === "bottom" ? 1 : 0,
      }}
    >
      <div className="px-2 py-2.5 sm:px-3">
        {/* Wraps to a second line on tablet widths rather than scrolling controls
            off the right edge, and stays centred either way. */}
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-2 xl:gap-x-3">
          {/* Groups wrap at seams on tablets; controls can also wrap within
              the wider groups on smaller screens. */}
          <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-2">
            <button
              type="button"
              aria-label="Move toolbar"
              title="Drag to move the toolbar"
              onPointerDown={startDrag}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className="flex h-14 w-11 shrink-0 cursor-grab touch-none items-center justify-center text-neutral-500 active:cursor-grabbing"
            >
              <GripIcon />
            </button>

            <ToolbarButton
              big
              label={playing ? "Pause" : "Play"}
              onClick={onTogglePlay}
            >
              {playing ? <PauseIcon className="h-9 w-9" /> : <PlayIcon className="h-9 w-9" />}
            </ToolbarButton>

            <ToolbarButton label="Back to start" onClick={onRewind}>
              <RewindIcon />
            </ToolbarButton>

            {fullscreenSupported && (
              <ToolbarButton
                label={fullscreenActive ? "Exit full screen" : "Enter full screen"}
                active={fullscreenActive}
                onClick={onFullscreenToggle}
              >
                <FullscreenIcon active={fullscreenActive} />
              </ToolbarButton>
            )}

            <ToolbarButton
              label={`Align: ${settings.align}`}
              onClick={() => dispatch({ type: "CYCLE_ALIGN" })}
            >
              <AlignIcon align={settings.align} />
            </ToolbarButton>

            <ToolbarButton
              label="Mirror left/right"
              active={settings.flipX}
              onClick={() => dispatch({ type: "TOGGLE_FLIP_X" })}
            >
              <FlipXIcon />
            </ToolbarButton>

            <ToolbarButton
              label="Mirror top/bottom"
              active={settings.flipY}
              onClick={() => dispatch({ type: "TOGGLE_FLIP_Y" })}
            >
              <FlipYIcon />
            </ToolbarButton>
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            <AppearanceControl
              bgColor={settings.bgColor}
              textColor={settings.textColor}
              fontFamily={settings.fontFamily}
              lineHeight={settings.lineHeight}
              openDown={docked === "top"}
              onBgColor={(v) => set("bgColor", v)}
              onTextColor={(v) => set("textColor", v)}
              onFontFamily={(v) => set("fontFamily", v)}
              onLineHeight={(v) => set("lineHeight", v)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-2">
            <RangeControl
              label={`Text size: ${settings.fontSize}px`}
              value={settings.fontSize}
              {...SETTING_LIMITS.fontSize}
              onChange={(v) => set("fontSize", v)}
            />
            <RangeControl
              label={`Margin: ${settings.margin}%`}
              value={settings.margin}
              {...SETTING_LIMITS.margin}
              onChange={(v) => set("margin", v)}
            />
            {settings.scrollMode !== "voice" && (
              <RangeControl
                label={`Speed: ${settings.speed}`}
                value={settings.speed}
                {...SETTING_LIMITS.speed}
                onChange={(v) => set("speed", v)}
              />
            )}
            {betaEnabled && (
              <VoiceFollowControl
                enabled={settings.scrollMode === "voice"}
                language={settings.speechLanguage}
                status={voiceStatus}
                error={voiceError}
                preview={voicePreview}
                supportIssue={voiceSupportIssue}
                onModeChange={(enabled) => set("scrollMode", enabled ? "voice" : "classic")}
                onLanguageChange={(language) => set("speechLanguage", language)}
              />
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            <ImportButton
              onImported={(html, name) =>
                dispatch({ type: "SET_SCRIPT", html, name })
              }
              onError={(message) => dispatch({ type: "TOAST", message })}
            />

            <ToolbarButton
              label="Edit script"
              onClick={() => dispatch({ type: "SET_EDITOR_OPEN", open: true })}
            >
              <PencilIcon />
            </ToolbarButton>
          </div>
        </div>
      </div>
    </div>
  );
}
