# Sharp Minds Nkhonde (developer package)

Record-keeping app for a rotating savings and loans group (nkhonde) for the 2026 cycle:
monthly shares, seed money, loans, repayments, due dates, automatic late penalty, bank charges,
and the year-end take-home for every member. Plain HTML, CSS and JavaScript. **No framework, no
build step, no dependencies.** Works offline and installs on Android as a PWA.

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
| `app.js` | All logic (one IIFE). Section map is in the comment at the top |
| `styles.css` | Theme, tables, cards and the phone layout (`@media (max-width:700px)`) |
| `sw.js` | Service worker: caches the shell. **Bump `CACHE` on every release** |
| `manifest.webmanifest`, `icons/` | PWA install data and icons |
| `tests/smoke.py` | Browser test of the main rules and offline start |
| `docs/RULES.md` | The group's money rules, with a worked example |
| `docs/DATA-MODEL.md` | Saved JSON format and how the code is organised |

## Things you will most likely change

| Change | Where |
|---|---|
| Default seed, share, interest, penalty, months to repay | `DEFAULT_STATE.settings` at the top of `app.js` (users can also change them on the Admin tab) |
| The money rules (penalty, due date, repayment order) | `calc()` in `app.js` |
| Where data is saved | `persist()` (save) and the load block next to `var KEY=` (load) |
| Default members and seat counts | `MEMBERS_DEFAULT` |
| Look and feel | `styles.css` (colours are CSS variables in `:root`) |
| Reports (Excel, Word, PDF) | `buildReport()` and the `sec...` functions build the tables; `xlsxFromReport`, `docxFromReport`, `printPdf` write the files |

## Replacing local storage with a real backend

Today everything is saved in the browser (`localStorage`, key `sharpminds_nkhonde_2026`) on each
device, and users move data between devices with Backup and Restore (JSON file). The whole state
is one object, `S`, so a backend is a small change:

1. On start, fetch `S` from your API (replace the `localStorage.getItem(KEY)` load block).
2. In `persist()`, send `S` to your API (debounce it; it is called on every keystroke).
3. Keep `ensureMembers()` after loading, it fills defaults for older saved data.
4. Add sign-in and per-user permissions on the server. The Admin PIN in the app is only a
   convenience lock. It is not security (it is stored in plain text in `S.pin`).

Suitable choices: Supabase or Firebase (fastest), or your own REST API over SQL. For many
people entering data at once, move from "one JSON blob" to tables (members, entries by month,
settings) so edits do not overwrite each other.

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

- Single user per device. No login, no shared data, no audit trail.
- The "Left in account (running)" figure does not subtract bank charges. Charges are taken from
  one member's payout at year-end (`S.chargeMember`, default Chifundo). See `calc()`.
- An overpayment (more repaid than owed) is shown but not carried forward as a credit.
- The automatic late penalty is only applied in months that have at least one entry
  (`touched(m)`), so months nobody has typed into yet do not generate penalties.
- Due dates are whole months, not calendar days.
- Dates and the year are fixed to 2026 in a few places (`dueLabel`, headings).
- Paste from WhatsApp (`parsePaste`) is rule based and only understands lines like
  `Bertha repaid 100000`, `Chiku 1 loan 500k`, `Gladys late`, `charges 2500`.
- Excel and Word files are written by hand (no libraries): minimal styling, numbers only, no formulas.
