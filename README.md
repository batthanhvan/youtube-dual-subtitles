<div align="center">

<img src="docs/images/logo.svg" alt="" width="88" height="88">

# Dual Subtitles for YouTube - Auto Translate

**Two subtitle lines on YouTube, in two languages you choose.**

[![Version](https://img.shields.io/badge/version-1.0.0-blue)](manifest.json)
[![Chrome](https://img.shields.io/badge/Chrome-111%2B-4285F4?logo=googlechrome&logoColor=white)](#install)
[![License](https://img.shields.io/badge/license-GPLv3%20%2B%20commercial-green)](#license)
[![No AI](https://img.shields.io/badge/AI-none-lightgrey)](#privacy)

[Install](#install) · [How it works](#how-it-works) · [Download subtitles](#download-subtitles) · [FAQ](#faq) · [Support](#support)

<img src="docs/images/overlay.svg" alt="Two subtitle lines on a video: English above, Vietnamese below" width="720">

</div>

## Why

| | |
|---|---|
| 🎯 **Any two languages** | English + Vietnamese by default; pick any pair |
| 🔗 **Always in step** | Both lines come from the same captions |
| ✂️ **Easy to read** | Short whole sentences, not rolling words |
| 🔒 **No AI, no account** | Free, no key, nothing sent to us |

## Install

1. On GitHub: **Code → Download ZIP**, then unzip.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. **Load unpacked** → choose the folder with `manifest.json`.

Open any YouTube video with captions (**CC**): the two lines appear.

## How it works

<img src="docs/images/how-it-works.svg" alt="Captions in line 1's language: line 1 as is, line 2 translated. In line 2's language: the opposite. In another language: both translated." width="720">

<img src="docs/images/sentences.svg" alt="Rolling automatic captions become short whole sentences" width="720">

## Everything on the player

<table>
<tr>
<td valign="top">

Click **▾** next to the extension's button on the player (on Shorts: top right, next to ⋮):

- switch subtitles on or off
- pick line 1 and line 2 — **⇄** swaps them
- size **− / +** and **Bold**
- **Drag subtitles** to move them
- **Download** the subtitles
- **Reset style**

More options: the toolbar icon (popup) or **Settings**.

</td>
<td width="320">

<img src="docs/images/menu.svg" alt="The ▾ menu: subtitles on/off, line 1 and line 2 languages with a swap button, size and bold, drag subtitles, download, reset style, settings" width="300">

</td>
</tr>
</table>

<img src="docs/images/menu-where.svg" alt="Where the button and its ▾ menu are: on a video at the bottom right, before CC, the menu opening above; on a Short at the top right, next to ⋮, the menu opening below" width="720">

Videos and Shorts keep their own size, so a size that fits a wide video does not crowd a phone-shaped Short:

<img src="docs/images/sizes.svg" alt="A video at 80% and a Short at 100%: two separate sliders in the popup, Size on videos and Size on Shorts; the ▾ menu's − / + changes the one you are watching" width="720">

## Download subtitles

<img src="docs/images/download.svg" alt="One .zip: .srt and .txt for each line, and one two-language .html page where each time opens the video" width="720">

The files hold exactly what you see on screen.

## What's new in this fork

Based on [`yt-dual-subs`](https://github.com/Gythiro/yt-dual-subs) v3.7.0. ✨ = new here.

<details>
<summary><b>Show the full list</b></summary>

| | Feature |
|:---:|---|
| ✨ | Choose the language of **both** lines; swap with ⇄ |
| ✨ | One caption track for both lines; the uploader's captions first |
| ✨ | Dubbed videos: follows the voice you hear |
| ✨ | YouTube's translation first, then Google or Microsoft |
| ✨ | The next 5 minutes translated ahead; last 30 videos kept |
| ✨ | Automatic captions cut into short sentences; uploader captions joined into sentences |
| ✨ | Size like YouTube's captions (80% by default), grows in fullscreen; Shorts have their own size |
| ✨ | About 42 characters a row; a longer line widens instead of taking a third row |
| ✨ | Both lines from the first sentence: while YouTube translates, the first sentences are translated at once; a video opened again has its translation right away |
| ✨ | Languages, size and bold in the ▾ menu |
| ✨ | Drag the text to move the subtitles; Reset style |
| ✨ | Download: `.srt` + `.txt` per line, one two-language `.html` page |
| ✨ | New logo and icons |
| | Follows seeking, speed, Shorts, embeds, live, fullscreen, ads |
| | Colours, fonts, outline, background per line; skins |
| | Keyboard shortcuts (`chrome://extensions/shortcuts`) |
| | Removed: AI translation, AI summary, reading aloud |

</details>

## FAQ

<details>
<summary><b>Nothing shows on a video</b></summary>

The video has no captions (no **CC** button). Try another video.
</details>

<details>
<summary><b>A line is translated by Google, not YouTube</b></summary>

YouTube sometimes refuses translations for a few minutes. Google or Microsoft take over, and both
lines switch together.
</details>

<details>
<summary><b>Subtitles too big or too small</b></summary>

**▾ → − / +** changes the size of what you are watching (videos and Shorts have their own).
On Shorts the button and its ▾ sit at the top right, next to ⋮.
**Reset style** puts both back to 80%.
</details>

<details>
<summary><b>Still not working</b></summary>

Popup or **Settings → About** → **Copy diagnostic info**, then paste it into a
[new issue](https://github.com/batthanhvan/youtube-dual-subtitles/issues).
It copies to your clipboard only: extension version, browser, settings, translation status,
video ids, and for each line its source, what it shows now (a few words) and a short timeline,
the same for the last 5 videos you left (kept until Chrome closes), how many translation requests
were sent (no text), plus the extension's own recent errors (so a broken Settings page can be
reported from the popup).
Its `dual:` line says what keeps the subtitles off the screen. Read it before posting.
</details>

## Privacy

Captions come from YouTube. Only sentences YouTube cannot translate go to Google Translate or
Microsoft Translator. Nothing goes to the developer. [Details](PRIVACY.md)

## Support

If this extension helps you, please **star ⭐ the repository**: it's free, takes one click, and helps others find it.

If you appreciate my work, a small gesture like buying me a coffee ☕ would mean a lot:

[![GitHub Sponsors](https://img.shields.io/badge/GitHub%20Sponsors-EA4AAA?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/batthanhvan)
[![PayPal](https://img.shields.io/badge/PayPal-Buy%20me%20a%20coffee-00457C?logo=paypal&logoColor=white)](https://paypal.me/anphungvan)

Found a bug or have an idea? [Open an issue](https://github.com/batthanhvan/youtube-dual-subtitles/issues).
Want to get in touch? Email [phunganpp@gmail.com](mailto:phunganpp@gmail.com).

## Contributing

Code: [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) · Terms: [`CONTRIBUTING.md`](CONTRIBUTING.md) ·
Changes: [`CHANGELOG.md`](CHANGELOG.md) · Security: [`SECURITY.md`](SECURITY.md)

## License

Dual-licensed: **GPLv3** ([`LICENSE`](LICENSE)) or a **commercial license**
([`LICENSE-COMMERCIAL.md`](LICENSE-COMMERCIAL.md); licensor batthanhvan, phunganpp@gmail.com).
Copyright (C) 2026 batthanhvan.

Fork of [`Gythiro/yt-dual-subs`](https://github.com/Gythiro/yt-dual-subs) (MIT, Copyright (c) 2026
Gythiro) — see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). Logo and pictures in
`docs/images/` were drawn for this project.

YouTube is a trademark of Google LLC. Not affiliated with or endorsed by Google, by the author of
`yt-dual-subs`, or by other extensions with a similar name.
