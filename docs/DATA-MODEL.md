# Data model

All state is one JSON object, `S`. It is saved as a whole to `localStorage` under the key
`sharpminds_nkhonde_2026` and is also what Backup writes and Restore reads. `DEFAULT_STATE` at the
top of `app.js` is the starting value.

```json
{
  "v": 1,
  "settings": { "seed": 150000, "share": 40000, "rate": 20, "pen": 30, "dueMonths": 2 },
  "assume": true,
  "autoPen": true,
  "chargesToChifundo": true,
  "chargeMember": "Mary",
  "locked": false,
  "pin": "1234",
  "members": [["Mary", 1], ["John", 5]],
  "months": {
    "1": {
      "charges": 2500,
      "rows": {
        "Mary":  { "seed": 150000, "share": 40000, "loan": 500000, "rate": 20,
                     "repay": 100000, "late": true, "extra": 0 }
      }
    }
  }
}
```

- `members`: `[name, seats]` pairs. Seat ids are built from them: `John 1` ... `John 5`, or `Mary` for one seat.
- `months`: keys `"1"` to `"12"`. Only months that have entries exist. `rows` is keyed by seat id.
  A field that was never typed is simply missing (missing means "blank", not zero, for `touched()`).
- `rate` blank means use `settings.rate`. `late` is the manual penalty tick, absent when off.
- `assume`: treat a month with nothing entered as fully paid when working out year-end.
- `autoPen`: false switches off the automatic penalty (absent or true means on).
- `pin` and `locked` belong to the Admin tab. The PIN is plain text, so it is not security.
- `chargesToChifundo` and `chargeMember`: who bears the monthly bank charges at year-end.

## Code organisation (`app.js`)

Everything lives in one function scope. Data flows one way:

```
S (state)  ->  calc()  ->  render...() / buildReport()
   ^                           |
   +---- markDirty() <---------+   (inputs call markDirty(), which calls persist())
```

- `calc()` returns `{seats, months, income, seedT, baseT, owes, per, members, charges}`.
  `months[m]` holds `collected, loaned, charges, balance` plus per-seat `bf` (owed from before),
  `cur` (balance after repaid), `pens`, `bal` (final balance), `over` (overpaid) and `dueM` (next due month).
  `seats[id].tr` is the list of that seat's loans (`mo` month issued, `rem` left to pay, `dueM`, `pd` penalty charged).
- `render()` draws the tabs, then calls one `render<View>()` according to the URL hash
  (`#month-1`..`#month-12`, `#loans`, `#year-end`, `#members`, `#paste`, `#admin`, `#export`).
- The month table updates in place while typing (`updateMonthCalc`) so inputs keep focus.
- Exports build a neutral report object (`buildReport`: titles, headings, rows, totals) and then three
  writers turn it into .xlsx, .docx or a printable page.

`year` and `cur` are the open year and the currency label (missing means 2026 and MK). `books` holds the
other years, each with its own `months`, `members` and `settings`. See `changeYear()`.
