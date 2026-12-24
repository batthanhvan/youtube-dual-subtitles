# Privacy Policy — Dual Subtitles for YouTube - Auto Translate

**Effective date:** 24 December 2026

The extension has no server of its own. The developer receives no data from it.

## Data sent, and to whom

| What | Sent to | When |
|---|---|---|
| Requests for the captions of the video you are watching, and for YouTube's translation of them | **YouTube** (`www.youtube.com/api/timedtext`). The requests are made from the YouTube page, like the player's own | While a video with captions plays and the extension is on |
| Sentences of those captions, with the language to translate into and, when known, the captions' language | **Google Translate** (`translate.googleapis.com`), under Google's policy: https://policies.google.com/privacy | Only when YouTube cannot translate a line itself, or the other line (for example it answers "too many requests"): the sentence being shown when it has no translation yet, and, in packs of up to 50 sentences (5,000 characters), the next 5 minutes of that line (the rest when you download the subtitles) |
| The same sentences, languages and packs | **Microsoft Translator** (`edge.microsoft.com/translate`, the service Microsoft Edge uses), under Microsoft's privacy statement: https://privacy.microsoft.com/privacystatement | Only for a line YouTube cannot translate, while **Also translate with Microsoft** is on in the popup (on by default): the next 5 minutes of the line in packs of up to 25,000 characters (the rest when you download the subtitles), and the sentence being shown while Google Translate is limiting requests |

Nothing else leaves your browser.

## How the data is used

Caption text is used only to show the two subtitle lines and to make the subtitle files when you press **Download subtitles**. It is not saved, except in the files you download and in the kept translations below.

## Data stored in your browser

- **Settings** (for example the two languages, on/off, position, fonts, colours, sizes) in `chrome.storage.sync`. Chrome may sync them between your own devices through your Chrome account.
- **Local notes** in `chrome.storage.local`, on this computer only: how many more times each first-use hint will show, which popup sections you left open, the last extension version you were told about, your list of chosen fonts, which fonts can draw which language, and the language codes of the captions of the last five videos (no video ids).
- **A font file you import** is kept in the extension's IndexedDB on this computer and deleted when you remove it in the settings page.
- **Translations of a subtitle line** — YouTube's own, and those made by Google Translate or Microsoft Translator — are kept in `chrome.storage.local` on this computer, for at most 30 subtitle lines in all (the oldest is removed first), so a video opened again or downloaded is not translated again. They are filed under a code made from the subtitles' text and languages, with no video id. Other translations are kept only in memory (in the extension's background and in the YouTube tab), and are gone when Chrome stops the extension's background or the tab is closed. A rate-limit timer is kept in `chrome.storage.session` and is gone when Chrome closes.
- **"Copy diagnostic info"** copies a report to your clipboard only: extension version, your browser's user-agent string (browser and operating system with their versions), interface language, settings, keyboard shortcuts, translation status, the number of speech voices installed, the time, and for each open YouTube tab only the video id (or the page path), the caption tracks in use, the state of the two subtitle lines with at most 40 characters of the sentence on screen, and a timeline of the extension's own events on that page (no page addresses, no other videos); the same for the last 5 videos you left or reloaded in any tab (video id, the state of the two lines with at most 40 characters of the sentence on screen, and the timeline; kept in the browser's session storage, gone when the browser closes), plus the last errors of the extension's own pages (the error text and the extension file it came from; kept on your computer, at most 12), and the translation requests sent to Google and Microsoft since the browser started (time, service, kind, number of sentences and characters, answered or refused; no text; kept in the browser's session storage, at most 2,000, gone when the browser closes).

## Limited Use

Use of information received through this extension follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements. Caption text is used only for the purposes above, and is never sold, transferred to the developer or used for anything else.
