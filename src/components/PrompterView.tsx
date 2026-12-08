import { memo, type MutableRefObject } from 'react'
import type { Settings } from '../state/types'
import { EYE_LINE } from '../engine/useScrollEngine'

interface Props {
  viewportRef: MutableRefObject<HTMLDivElement | null>
  scrollerRef: MutableRefObject<HTMLDivElement | null>
  contentRef: MutableRefObject<HTMLDivElement | null>
  settings: Settings
  html: string
}

/**
 * viewport (clips, owns gestures)
 *  └ scroller (translate3d in *screen* space)
 *     └ mirror  (scaleX/scaleY, flips the block in place)
 *        └ content (typography + margins)
 */
export default memo(function PrompterView({
  viewportRef,
  scrollerRef,
  contentRef,
  settings,
  html,
}: Props) {
  const {
    flipX,
    flipY,
    margin,
    fontSize,
    textColor,
    bgColor,
    align,
    lineHeight,
    fontFamily,
  } = settings
  // Keep both script endpoints reachable at the voice reading line, including
  // flipY. The padding still totals one viewport, as it does in classic mode.
  const startPadding = settings.scrollMode === 'voice'
    ? (flipY ? 1 - EYE_LINE : EYE_LINE) * 100
    : 50

  return (
    <div
      ref={viewportRef}
      className="absolute inset-0 overflow-hidden touch-none select-none"
      style={{ background: bgColor }}
    >
      <div ref={scrollerRef} className="will-change-transform">
        <div style={{ transform: `scaleX(${flipX ? -1 : 1}) scaleY(${flipY ? -1 : 1})` }}>
          <div
            ref={contentRef}
            className="prompter-content relative"
            style={{
              paddingBlockStart: `${startPadding}dvh`,
              paddingBlockEnd: `${100 - startPadding}dvh`,
              paddingInline: `${margin}%`,
              fontSize: `${fontSize}px`,
              fontFamily,
              lineHeight,
              color: textColor,
              textAlign: align,
            }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      </div>
    </div>
  )
})
