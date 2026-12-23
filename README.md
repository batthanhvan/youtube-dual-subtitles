# Dual Subtitles for YouTube - Auto Translate

A Chrome extension that shows **two subtitle lines on YouTube**, each in a language you choose:
**English on top and Vietnamese below by default**, whatever language the video is in.

- Uses YouTube's own captions, and translates only what is missing.
- Both lines come from **one** caption track, so they always change together.
- Translation: YouTube's own auto-translate first, then the free Google Translate endpoint, with Microsoft Translator (the one Edge uses) as a second translator; it can be turned off in the settings.
  **No AI service, no API key, no account.**
- Shows nothing when the video has no captions.

## Use

- **Popup** (the extension's toolbar icon): pick the language of line 1 and line 2; the ⇄ button
  swaps them. Changes apply to the video at once. Style, size, colours and position are there too.
  By default the lines look like YouTube's own captions (same font), each at 80% of YouTube's
  caption size because two lines stand where YouTube shows one; the size grows with theater
  mode and fullscreen.
- **Select or move the text**: subtitle text can be selected and copied. To move the subtitles,
  turn on **Drag subtitles** (▾ menu or popup) and drag the text; **Reset style** puts it back.
- **Player button** (next to YouTube's settings): turns the subtitles on or off; its ▾ menu has
  "Drag subtitles", "Download subtitles (.zip)", "Reset style" and "Settings". The download and
  "Reset style" are in the popup too. "Reset style" puts the position, font, size and colours of
  both lines back to the defaults.
- **Download subtitles (.zip)**: saves one `.zip` with two files for each line, each in its
  own language and timing: `.srt` (with timing) and `.txt` (text only); and one `.html` page
  with both lines, where each time opens the video at that moment; the page shows the lines
  stacked, side by side, with line 2 blurred until pointed at, or line 1 only. The files are what the screen shows: each line
  keeps its source and the way it is cut into sentences; sentences not yet translated go to
  Google or Microsoft first, up to 50 per request.
- **Keyboard shortcuts**: "Subtitles on or off" and "Show or hide line 2". They have no keys by
  default; set them at `chrome://extensions/shortcuts`.

## Something not working?

1. Check that the subtitles are on (popup switch or player button).
2. Check that the video has captions: YouTube's **CC** button. Without captions nothing is shown.
3. Try another popular video. If only one video fails, its caption track is the likely cause.

Still not working? Press **Copy diagnostic info** and paste the result into a new issue at
[github.com/batthanhvan/youtube-dual-subtitles/issues](https://github.com/batthanhvan/youtube-dual-subtitles/issues),
with what you expected and what happened. The button is in
**Settings → About → Something not working**, and in the popup next to the status line when that
line shows a warning.

It copies a short technical report to your **clipboard only**; nothing is sent:

- extension version, your browser's user-agent string (browser and operating system, with their
  versions) and interface language;
- your settings and keyboard shortcuts;
- translation status (for example, whether YouTube or Google is limiting requests);
- the number of speech voices installed and the time;
- for each open YouTube tab: only the video id (not the full address) and the caption track in use.

Read it before you paste it anywhere public.

## Install

Requires Chrome 111 or later. Not on the Chrome Web Store yet.

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder (or a folder unpacked from the release zip).

## Privacy

Caption requests go to YouTube; sentences go to Google Translate and Microsoft Translator only when
YouTube cannot translate them. Nothing goes to the developer. Details: [`PRIVACY.md`](PRIVACY.md).

## Development

Requires Node.js 22 or later (tests and packaging only; no dependencies, no build step).

```powershell
npm test
```

```powershell
npm run pack
```

`npm run pack` writes `dist/dual-subtitles-for-youtube-auto-translate-<version>.zip` with the
committed files the extension needs (no tests, docs or notes). How the code works and the rules
for changing it: [`CLAUDE.md`](CLAUDE.md).

## License

Dual Subtitles for YouTube - Auto Translate is dual-licensed under **GPLv3** and a **commercial license**.

- GPLv3: see [`LICENSE`](LICENSE).
- Commercial license: see [`LICENSE-COMMERCIAL.md`](LICENSE-COMMERCIAL.md). Licensor: batthanhvan
  (phunganpp@gmail.com).
- Contributions: see [`CONTRIBUTING.md`](CONTRIBUTING.md).

Copyright (C) 2026 batthanhvan.

This project is a fork of [`Gythiro/yt-dual-subs`](https://github.com/Gythiro/yt-dual-subs)
(MIT, Copyright (c) 2026 Gythiro). See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

YouTube is a trademark of Google LLC. This project is not affiliated with or endorsed by Google,
by the author of `yt-dual-subs`, or by other extensions with a similar name.
