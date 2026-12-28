# Budgie

One money app for two people, backed by your own Google Sheet. Lives at **https://budgie-money.github.io/**.

- **App**: `index.html`, `app.js`, `experience.js`, `clarity.js`, `cooldown.js`, `home.js` (year ahead, Ask Claude, fix a payment), `now.js` (Budgie 2: Home, Pots, Plan, the weekly check-in, Shops; see ARCHITECTURE "Budgie 2"), `themes.js`, `demo.js` (Show and tell), `sw.js` (offline). Installs from Chrome. Today shows category balances and feasible pot actions. Money separates Budget, Activity (newest first) and Pots. More keeps the icon tiles for supporting tools.
- **Engine**: `engine.js` works everything out from rules (pay, bills, budgets, splits). The same file runs in Apps Script.
- **Backend** (Apps Script in the "Budgie data" Google Sheet), built into one file by `node scripts/build-backend.js`:
  - `apps-script/Code.gs`: sync, privacy between partners, linked-app keys, budget tabs.
  - `apps-script/BankFeeds.gs`: read-only bank feeds (Monzo, Starling), polled every 15 minutes. See [BANK-NOTES.md](BANK-NOTES.md).
  - `apps-script/Prices.gs`: the LISA's fund prices from Fidelity's public factsheets, once a day.
  - `apps-script/Extras.gs`: the Sunday email, the weekly backup and the tax-year round-up.
- **Linked apps**: Peckish and Caledonite each get their own limited link (Budgie: Settings, Linked apps). Neither ever holds Budgie's full key.
- **How it fits together**: see [ARCHITECTURE.md](ARCHITECTURE.md).

Tests: `node test/review.test.js`, `node test/planning.test.js`, `node test/accuracy.test.js`, `node test/engine.test.js`, `node test/backend.test.js`, `node test/scale.test.js`, `node test/bank.test.js`, `node test/extras.test.js`, `node test/experience.test.js`, `node test/cooldown.test.js`; browser tests with `node test/server.js` then `node test/planning-ui.test.js`, `node test/ui.test.js`, `node test/cooldown-ui.test.js` and `node test/addresses.test.js` (Budgie at its real web addresses: the security policy, connect-link checks, Linked apps and the move from the old address). Set `SHOTS` to a local folder for screenshots. Playwright is needed for the browser suites. The earlier screen-specific checks are retained in `test/legacy-ui.test.js`; the default UI suite exercises the current flows, responsive screens and nine-step tour.

Nothing secret lives in this repo: bank keys stay inside the sheet owner's Apps Script, and the test data is made up.

Planning tools: Today / Your budget / **Can I buy this?** previews spending and goal impact, and **Cooldown** (also in More) parks a purchase until it has cooled and the money is there. More / **Monthly check** records a reconciliation checkpoint. Goals / **Car scenarios** compares hypothetical purchases, finance and conditional proceeds without changing the live plan. In Saving rules / **Payday protection**, enable combined pot transfers and the LISA allowance guard from a chosen payday. Complete Payday then keeps pot funding, Main reserves and final accessible saving on one screen. See `test/planning.test.js`, `test/planning-ui.test.js` and the planning section of `ARCHITECTURE.md`.


Budget health is in Settings. It surfaces unresolved receipts, stale manually checked balances, funding gaps, sync queue and backup verification. In Bank connection, Find a bank receipt reads the last 35 days directly for a merchant and shows how a receipt was reconciled. It never marks a bill paid.

For recovery, keep the existing private backup folder. A backup contains table values, not bank tokens, app keys or the deployed script. To put one back, run `restoreBackup("Budgie data backup YYYY-MM-DD")` in the editor (with no name it lists the backups). It first keeps a copy of the sheet as it is now ("Budgie data before restore …", never binned by the weekly clean-up), then writes each of Budgie's tabs back from the backup by column name under the lock, makes both phones fetch everything once, and has the bank feed read its last 89 days again. Payments typed in by hand, and filing of bank payments, since the backup are only in the "before restore" copy. For a small mistake, File > Version history in the sheet is quicker. Reconnect the bank if its authorization is unavailable; never paste old secrets into table cells.
