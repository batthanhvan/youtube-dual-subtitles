# Security policy

## Supported versions

Only the latest version gets fixes. Chrome updates an extension installed from the
Chrome Web Store by itself; a copy loaded with **Load unpacked** must be replaced by hand.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Report it privately on GitHub: the repository's **Security** tab → **Report a vulnerability**.
Include what an attacker could do, the steps to reproduce it, and the extension version
(Settings → About).

You can expect a first answer within 7 days. A confirmed problem is fixed in a new version,
and the report is published once that version is available.

## Scope

The extension has no server of its own. It runs in your browser on YouTube pages and talks only
to YouTube, Google Translate (`translate.googleapis.com`) and Microsoft Translator
(`edge.microsoft.com`); see [`PRIVACY.md`](PRIVACY.md). Problems in those services themselves
should be reported to Google or Microsoft.
