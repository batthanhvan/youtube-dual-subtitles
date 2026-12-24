# Changelog

What changes for users in each version. Developer details are in the git history.

## 1.0.0 (2026-12-24)

First public version, based on
[`yt-dual-subs`](https://github.com/Gythiro/yt-dual-subs) v3.7.0.

- Two subtitle lines in any two languages you choose (English + Vietnamese by default);
  swap them with ⇄.
- Both lines come from one caption track, so they change together; the uploader's captions
  are used first, and on dubbed videos the captions of the voice you hear.
- YouTube's own translation first, then Google Translate or Microsoft Translator; the next
  5 minutes are translated ahead, and the translations of the last 30 subtitle lines are kept.
- Automatic captions cut into short whole sentences; uploader captions joined into sentences.
- Size like YouTube's captions (80% by default), with a separate size for Shorts.
- On the player: the ▾ menu with languages, size, bold, drag to move, download and reset;
  on Shorts too.
- Download: `.srt` and `.txt` for each line, plus one two-language `.html` page.
- **Copy diagnostic info** to report a problem in one paste.
- Removed: AI translation, AI summary, reading aloud.
