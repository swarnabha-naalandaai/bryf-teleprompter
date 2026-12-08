# Textream-inspired features

Reference: [f/textream](https://github.com/f/textream), especially its README's
Guidance Modes, Remote Connection, Director Mode and File Support sections.
Textream is a native Swift app. Its Apple speech, window and display APIs cannot
be dropped into this static React/browser app; the beta is a browser-native
implementation of the same word-following interaction, not a port of its code.

## Included in this change

- **Voice follow (Beta), on `/beta` only:** recognized script words determine scrolling pace;
  silence holds position without choosing a speed.
- **Progressive spoken-text coloring** without a moving word box, and responsive
  line-based positioning at the reading line.
- **Hindi, English and Hinglish selection**, visible microphone/tracking status, and
  pause/resume without enabling the microphone on page load.
- Existing manual speed, mirror controls and gestures remain available.

## Recommended next additions

| Feature from Textream | Fit for this project | What it would take |
| --- | --- | --- |
| Keyboard / Bluetooth pedal shortcuts | High; useful on iPad with a keyboard and for hands-free control | Space for play/pause, arrows for sentence/paragraph navigation, Escape to pause; ignore shortcuts while editing or using controls. Many pedals emit keyboard events. |
| Adjustable reading position / near-camera layout | High; complements the existing 35% reading line | Let users move the reading line and optionally narrow the text column near the camera; use the same position for both scrolling modes and mirroring. |
| Script library, export and multiple pages | High; currently there is only one locally saved script | Named local scripts, JSON/text download/import, page navigation and optional page transitions. No backend is necessary. |
| Voice-activated classic scrolling | High; a useful alternative when recognition cannot match the script | Use Web Audio microphone activity detection to run/pause a chosen speed. It can work without a transcription service, but it is not the same as automatically following reading speed, and background noise can trigger it. |
| PowerPoint presenter-notes import | Medium; valuable for presentation scripts | Parse `.pptx` notes in-browser, preserve slide/page boundaries, and add archive-size/format validation. |
| Presenter-only camera recording | Medium; useful for creators | Optional camera preview and MediaRecorder video/audio capture, with the DOM prompt excluded from the video. Requires permissions, browser/codec checks, local download UX and iPad memory/storage testing. |
| Second-screen presenter view | Medium; builds on mirror support | A synchronized same-origin window can use BroadcastChannel. Mobile pop-up and fullscreen restrictions need testing. OS-level display targeting is less portable. |
| QR remote / director control | Valuable, but larger than a static-only change | Cross-device synchronization needs a local WebSocket server or a WebRTC signaling/pairing service, authentication and explicit session controls. A QR code alone cannot provide a cross-device connection. |

The first three are the smallest, most useful follow-ups. Textream's macOS
notch overlay, always-on-top floating windows and hiding from screen sharing do
not have reliable equivalents in an ordinary browser tab.
