# bryf-teleprompter

A QuePrompter-style teleprompter that runs in the browser, tuned for **iPad Safari**.
No backend, no accounts — script and settings live in `localStorage`.

## Run

```bash
npm install
npm run dev        # binds 0.0.0.0; open http://<your-ip>:5173 on the iPad
npm run build      # static bundle in dist/
npm test           # speech matching, microphone lifecycle, scrolling and UI tests
```

- **Normal teleprompter:** `http://localhost:5173/` — classic scrolling only,
  with no beta button or speech controls.
- **Beta teleprompter:** `http://localhost:5173/beta` — the same prompter with
  the opt-in Voice follow beta available. `/beta/` works too.

Scripts and appearance/speed settings are shared. A remembered voice-mode setting
cannot enable voice following on the normal page, and using the normal page does
not clear that saved beta preference. Neither page starts the microphone on load.

The production build includes both `dist/index.html` and `dist/beta/index.html`;
deploy the entire `dist/` directory so the beta page works on static hosts.

## Toolbar

| Control | What it does |
|---|---|
| grip | drag the whole bar between the top and bottom edge (remembered) |
| play / pause | start and stop playback; in Voice follow beta, also starts/stops listening |
| rewind | back to the first line |
| full screen | hides Safari's browser controls on supported iPads; tap again to exit |
| align | cycles left → center → right |
| mirror ⇄ | flips left/right for beamsplitter rigs |
| mirror ⇅ | flips top/bottom; scroll direction follows so text still reads forward |
| background / text color | 8 presets + native color picker |
| text size | 20–140px |
| margin | 0–40% of screen width per side |
| speed | classic mode: 1–50 whole-number steps; 20 matches the previous speed 12 and 50 its former practical maximum of 30, scaled by text size |
| Voice follow · Beta | **`/beta` only:** opt-in speech-paced scrolling with softly dimmed spoken text, Hindi / English / Hinglish selection and microphone status |
| Import | opens a source sheet: device file picker, or Google Drive |
| pencil | type or paste a script directly |

## Voice follow (Beta)

Inspired by [Textream's word-tracking mode](https://github.com/f/textream), adapted
for this browser app rather than its native Apple speech APIs.

1. Open **`/beta`**, then tap **Voice follow · Beta** in the toolbar, choose the script's speech
   language, read the microphone/privacy notice, and tap **Enable Voice follow beta**.
2. Press **Play** and allow microphone/speech recognition access. Read the script
   near your current position: already-spoken text and its punctuation stay in
   a softer shade, while unread text keeps its original color. Punctuation follows
   its word automatically; you do not need to say punctuation names. There is no moving word box;
   each line smoothly moves to the reading line. Faster/slower speech changes the pace
   automatically; there is no speed slider in this mode.
3. Pause speaking to hold your place. Unmatched/off-script speech does not
   intentionally advance the script. Drag, flick, wheel or two-finger swipe to
   reposition, then continue reading from there. Both mirror axes still work.
4. **Pause**, rewind, opening the editor, changing guidance/language, leaving
   the page or finishing the script turns the microphone off. Short browser
   recognition sessions reconnect automatically, with bounded retries.
5. To leave the beta, open its settings and choose **Use manual speed**. Your
   original speed is preserved.

The beta is off by default. Its selection and language are remembered, but the
microphone **never starts on page load**; Play must be a user action.
The language selector has only **Hindi, English and Hinglish**. Older saved
regional English choices migrate to English.

Spoken-text coloring is updated immediately from interim recognition results.
Line positions are cached until the layout changes, and the diagnostics preview
updates only its open panel rather than re-rendering the prompter. Browser
speech-service latency can still delay recognition itself.

### Hinglish scripts

For a Roman-Hindi script such as **“Namaste dosto, aaj hum…”**, select
**Speech language → Hinglish** before pressing Play. This mode
requests Hindi (`hi-IN`) recognition and matches Roman Hindi against Devanagari
transcripts, common Roman spelling variants, and English words. The visible
script and formatting stay unchanged. Other language modes retain their stricter
matching rules.

While listening, reopen Voice follow settings to see **Last heard (not saved)**.
This short, temporary preview helps distinguish a microphone/recognition problem
from a word-matching problem. It is cleared when listening stops and is never
persisted. Mixed-language recognition remains approximate and browser-dependent;
this mode does not translate speech or reliably follow paraphrases.

### Browser requirements and limitations

- Requires **HTTPS or localhost** and the browser's Web Speech recognition API
  (`SpeechRecognition` / `webkitSpeechRecognition`). Try a current Safari or
  Chrome. An iPad opening `http://192.168.x.x:5173` cannot use this beta; serve
  it over HTTPS instead. The classic prompter still works over LAN HTTP.
- API presence is not a guarantee of service availability. Browser/device
  settings, microphone permissions, language support and connectivity affect
  whether recognition works. On Safari/iPad, check the device's speech/Siri
  settings if the service is unavailable.
- Speech may be processed by the browser vendor's service (such as Apple or
  Google) and may require internet access. This is **not guaranteed offline or
  on-device**. The app does not record audio, save transcripts or send them to
  an app backend. See [the privacy policy](public/privacy.html).
- Best with one speaker, a quiet room, and close reading of the script.
  Recognition mistakes, accents, numbers, unusual names and large unscripted
  jumps can lose alignment. Reposition to the right line or switch back to
  manual speed. This beta does not identify individual speakers.
- Automated tests simulate recognition events. Real microphone accuracy,
  permission prompts and service reconnect behavior still need verification on
  a physical iPad and the target browser.

See [other Textream-inspired feature candidates](docs/textream-features.md).

## Import

**Import** opens a small sheet with two sources:

- **Upload from device** — the native file picker. On iPad this is the Files app,
  so iCloud Drive, Dropbox and the Google Drive app's file provider all work.
- **Upload from Google Drive** — the Google Picker, in-page. Hidden unless the
  build has Google credentials (see below). Picks `.docx` files and native
  Google Docs; a Google Doc is exported to `.docx` by Drive on the way in.

### Google Drive setup

Copy `.env.example` to `.env` and fill it in. In the
[Google Cloud console](https://console.cloud.google.com/):

1. Enable **Google Drive API** and **Google Picker API**.
2. Create an **API key** → `VITE_GOOGLE_API_KEY`. Restrict it to the Picker API.
3. Create an **OAuth client ID** of type *Web application* → `VITE_GOOGLE_CLIENT_ID`.
   Add every origin you serve from to *Authorised JavaScript origins*. Google only
   accepts `https://` public hostnames plus `http://localhost`, so a LAN address
   like `http://192.168.1.20:5173` is rejected — Drive import works on the deployed
   HTTPS origin and on localhost, and the device picker covers LAN testing.
4. Add the project number from the console dashboard as `VITE_GOOGLE_APP_ID`.
   This is required. Under the `drive.file` scope the picker only grants the app
   access to the file you picked if the picker was built with the project number,
   so a build without it opens the picker fine and then fails the download with
   a 404. The Drive option hides until all three values are set.

`VITE_*` values are inlined at build time, so set them before building and
rebuild after any change.

The OAuth scope is `drive.file`, the narrowest scope the Picker can grant: the
app only ever sees the one document you tapped, never the rest of the Drive.
Tokens are held in memory only — nothing about the Google account is persisted.

## Touch

- **Tap** the script — play / pause.
- **Drag up/down** — scroll the script, playing or paused. Auto-advance is held
  for the length of the drag and resumes from wherever you let go.
- **Flick** — a fast drag coasts on with momentum, like a normal scroller.
- **Wheel / trackpad** — scrolls too; auto-advance resumes once the wheel is idle.
- **Two-finger swipe** — jump one paragraph forward or back.
- In classic mode, speed is the slider only. In Voice follow beta, speech sets
  the pace; manual gestures still reposition the script.

Screen Wake Lock keeps the iPad awake while playback is active, including
listening pauses in Voice follow beta.

## Privacy policy

`public/privacy.html` is a standalone static page, copied verbatim into `dist/`
by Vite and served at `/privacy.html`. Google's OAuth consent screen requires a
public privacy policy URL before the app can be switched out of *Testing* into
external production, and that is the URL to give it.

## Notes

- `.docx` import keeps paragraphs, headings, bold and italic; everything else is
  stripped by DOMPurify before it is rendered.
- The pencil editor is plain text, so opening an imported script there and saving
  flattens its bold/italic.
- Google's picker and sign-in scripts load lazily, on the first tap of the Drive
  option. A build without Drive configured does not load those scripts. Google
  Fonts and the optional browser speech service are separate third-party requests.
- Scrolling is `requestAnimationFrame` + `translate3d`, never `scrollTop` — iOS
  momentum scrolling fights a prompter.
