# Dual Subtitles for YouTube - Auto Translate

A Chrome extension (Manifest V3) that shows two subtitle lines on YouTube, whatever language
the video is in: **English on top and Vietnamese below by default**. You can choose the language
of each line.

- Uses YouTube's own captions when they exist (manual first, then auto-generated).
- Translates only the line that is missing: from the other target language if it exists,
  otherwise directly from the video's caption language (never through a third language as a relay).
- Translation order: YouTube's own auto-translate, then the free Google Translate endpoint.
  No API key, no AI service.
- Shows nothing when the video has no captions.

> **Status: early development (v0.1.0). The features listed above are not implemented yet.**
>
> So far only the name, the license files and the version number have changed. The extension
> still behaves exactly like upstream `yt-dual-subs` v3.7.0:
>
> - Line 1: the caption track the YouTube player has selected, in whatever language it is.
> - Line 2: a translation of line 1 into **one** language, chosen in the popup (on install it
>   is guessed from the browser's language).
>
> Example: on a Japanese video you currently get Japanese + your browser's language, not
> the two languages you chose (English + Vietnamese by default).

## Install (development)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder.

Requires Chrome 111 or later.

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
