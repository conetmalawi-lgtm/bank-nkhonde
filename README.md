# Bank Nkhonde App

Savings, loans and year-end payouts for village savings groups, even offline.

Developed by **Computer and Networking Solution (CONET), Malawi**, to help village savings groups
across Africa manage their funds. Contact: conetmalawi@gmail.com

The app keeps records only. It does not hold, send or lend money.

## Run it

```
python3 -m http.server 8080        # from this folder, then open http://localhost:8080
```

Any static host works (GitHub Pages, Netlify, Cloudflare Pages, your own web server).
The service worker and "Add to Home screen" need **https** (or localhost). Opening `index.html`
straight from disk also works, but without offline install.

Smoke test (about 10 seconds): `pip install playwright && playwright install chromium && python3 tests/smoke.py`

## Files

| File | What it is |
|---|---|
| `index.html` | Page shell, loads the CSS and JS, registers the service worker |
| `config.js` | Your Firebase apiKey and projectId |
| `cloud.js` | Login, groups and sync with Firebase |
| `firestore.rules` | Who may read and change records. Publish this in Firebase |
| `auth.js` | Welcome, sign up, log in, password reset. Loads `app.js` after login |
| `app.js` | All logic (one IIFE). Section map is in the comment at the top |
| `lake.webp` | Lake Malawi picture behind the login screens |
| `styles.css` | Theme, tables, cards and the phone layout (`@media (max-width:700px)`) |
| `sw.js` | Service worker: caches the shell. **Bump `CACHE` on every release** |
| `manifest.webmanifest`, `icons/` | PWA install data and icons |
| `tests/smoke.py` | Browser test of the main rules and offline start |
| `docs/RULES.md` | The group's money rules, with a worked example |
| `docs/DATA-MODEL.md` | Saved JSON format and how the code is organised |

## Things you will most likely change

| Change | Where |
|---|---|
| Seed, share, interest, penalty, months to repay | Blank for new groups. The admin types them on the Admin tab |
| The money rules (penalty, due date, repayment order) | `calc()` in `app.js` |
| Where data is saved | `persist()` (save) and the load block next to `var KEY=` (load) |
| Default members and seat counts | `MEMBERS_DEFAULT` |
| Look and feel | `styles.css` (colours are CSS variables in `:root`) |
| Reports (Excel, Word, PDF) | `buildReport()` and the `sec...` functions build the tables; `xlsxFromReport`, `docxFromReport`, `printPdf` write the files |

## Android

- **Quickest:** host it on https, open in Chrome on the phone, menu, Add to Home screen.
- **Play Store or APK, no code changes:** [PWABuilder](https://www.pwabuilder.com) (paste the
  hosted URL) or Google's Bubblewrap (`npm i -g @bubblewrap/cli`, `bubblewrap init --manifest <url>`,
  `bubblewrap build`). Both wrap the PWA as a Trusted Web Activity.
- **Native shell:** Capacitor. `npm i @capacitor/core @capacitor/cli @capacitor/android`,
  `npx cap init`, put this folder in `www`, `npx cap add android`, `npx cap open android`.
  Note: downloads (Excel, Word, Backup) use an `<a download>` link. In a Capacitor WebView
  replace `dl()` and `backup()` with the Capacitor Filesystem and Share plugins.

## Known limitations (worth knowing before you build on it)

- One admin per group edits; approved members view. If the admin edits on two phones while offline, the app asks which copy to keep. No audit trail.
- The "Left in account (running)" figure does not subtract bank charges, because a member pays them personally until year-end.
- An overpayment (more repaid than owed) is shown but not carried forward as a credit.
- The automatic late penalty is only applied in months that have at least one entry
  (`touched(m)`), so months nobody has typed into yet do not generate penalties.
- Due dates are whole months, not calendar days.
- Each year is a separate book. Unpaid loans are not carried into the next year.
- Paste from WhatsApp (`parsePaste`) is rule based and only understands lines like
  `Mary repaid 100000`, `John 1 loan 500k`, `Grace late`, `charges 2500`.
- Excel and Word files are written by hand (no libraries): minimal styling, numbers only, no formulas.
