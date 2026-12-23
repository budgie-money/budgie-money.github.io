# Budgie: how it fits together

One app, two people, one Google Sheet. Phones never talk to a bank. If you connect Monzo or Starling, the sheet's script reads them (read-only) and
adds what it finds. Everything else is worked out from **rules you set once** (pay, bills, budgets, splits) plus **what actually happened** (payments you log,
pot moves you tick off, balances you check now and then).

```
Phone app (PWA, works offline)            Google Sheet "Budgie data"            Your budget tabs
  engine.js  <-- sync (changes only) -->    one tab per table                     "Ethan budget", "Sophie budget"
  screens                                   Apps Script web app (Code.gs)  ---->   written by the same engine.js
  offline queue                             + engine.js (same file)               on a timer and after each change
```

The same `engine.js` runs in the app and in Apps Script, so the phone and the sheet can never disagree.

## Principles

1. **Rules, not diaries.** Nothing is typed out month by month. A bill is "£15, every month on the 5th, from the
   Bills pot". The engine works out every date, forever, including weekends and UK bank holidays.
2. **History is never rewritten.** Changing a price, a pay rise or a budget adds a dated row to `amounts`
   ("from 1 Dec it's £18"). Old months keep their old numbers.
3. **Exceptions, not edits.** "This one didn't happen", "it was £204 this time", "it moved to the 3rd" are rows in
   `exceptions`, tied to one occurrence. Actual pay on payday is the same thing.
4. **Every row has an id, and nothing is hard-deleted.** Rows get `deleted = TRUE`. Ids are made on the phone,
   so a payment logged offline and sent twice is still only saved once.
5. **Only predict what's certain.** Paydays, bills, transfers and loan repayments are predicted. Spending is
   only ever what you logged.
6. **One fallback pot.** Anything that can't come from where it should (over budget, an empty pot) comes from
   the fallback pot (Ethan: Emergency pot, Sophie: Savings Space) and the next pay tops it back up automatically.

## Tables (one tab each in "Budgie data")

Row 1 is the header. Every table also has `deleted`, `updated` (time) and `by` (who changed it).
People are `ethan` and `sophie`. Money is in pounds. Dates are real dates.

| Table | One row is | Key columns |
|---|---|---|
| `people` | a person | id, name, bank, potWord, partner |
| `accounts` | a bank account, pot, Space, ISA, LISA, card | id, owner, name, kind (main, pot, saving, isa, lisa, pension, credit), purpose, fallback, order |
| `income` | money that comes in on a schedule | id, person, name, amount, account, isPay, *schedule* |
| `bills` | money that goes out on a schedule | id, person (who pays), name, category, amount, account, split, variable, pool, *schedule* |
| `budgets` | a spending or saving line per pay period | id, person, name, amount, mode (daily, weekly, oneoff, saving, remainder), account, to, carry |
| `splits` | how two people share something | id, name, shares ("ethan:2, sophie:1" or "sophie=400") |
| `transfers` | one person paying the other on a schedule | id, from, to, amount, fromAccount, toAccount, purpose, *schedule* |
| `transactions` | a payment you logged | id, date, person, amount, budget, account, split, note, source |
| `moves` | a pot move you ticked off | id, date, person, from, to, amount, key |
| `settlements` | a one-off payment between you two | id, date, from, to, amount, fromAccount, toAccount, loan, note |
| `loans` | money one of you owes the other | id, lender, borrower, name, amount, date, account, repay, repayDay |
| `goals` | something you're saving for | id, owners, name, target, due, accounts, kind, extra |
| `valuations` | a balance you checked | id, account, date, amount |
| `amounts` | a price or pay change from a date, or a split's new shares | id, item, start, amount, shares |
| `exceptions` | a change to one occurrence | id, item, date, action (skip, move, amount, paid), newDate, amount |
| `settings` | a setting | id, person, key, value |
| `cooldown` | something parked before buying | id, person, name, price, source, link, why, hype, days, date, status, rehype, end |
| `meta` | schema version and other housekeeping | key, value |

*Schedule* columns (income, bills, transfers): `unit` (month, week, year, once, dates), `every` (1, 2, 4…),
`on` (15, last, last working day, last friday, 1st monday…), `shift` (next working day, previous working day),
`start`, `end`, `dates` (a list, for things like a membership renewed on 10 Feb, 10 May and 10 Aug).

## What the engine works out

- **Pay periods** from each person's paydays (`income.isPay`), so a pay date that moves for a weekend moves the period.
- **The plan for each pay period**: money in, bills, budgets, savings, fallback top-up, and whatever is left going
  to the remainder (Ethan: Cash ISA; Sophie: fun).
- **Spending so far** against each budget. Split payments count your share; the other share is owed to you.
  Weekly budgets (food) are paced week by week, so a big shop on payday isn't "over". Budgets marked carry keep
  what's unspent, up to one month's worth.
- **What should be in each account or pot today**, from the last checked balance plus everything since.
- **To do**: payday moves, moving money back when something was paid from the wrong pot, covering an overspend
  from the fallback pot, topping up a pot (or the main account itself) before a bill. A move is only suggested if the
  money is really there.
  A pot move already made in the bank is done: the bank feed saves it as a loose move (key `bank:…`), and if it is the
  same two accounts, the same amount to the penny, in the same pay period as an item, To do doesn't ask for it (each bank
  move is for one item only). If it was also ticked in the app afterwards, the tick is the move and the loose bank row is
  set aside as the same money, so the balance counts it once.
- **Between you two**: shared bills and split payments by their split rule (for example 2 parts to 1), minus what
  has been paid, so you always know who owes whom and by how much. Loans between you are kept separate. A split that
  changes from a date is a dated row in `amounts` (item: the split, shares), so earlier months keep theirs.
- **Pooled bills** (a bill with a `pool` date, like the flat bills): the amount is an estimate, and the real bills
  (council tax, energy, water) are payments logged against it (their budget is the bill's id). Each bills month runs
  from the pool date's day (16th to 15th) and holds exactly one estimate: the one scheduled in it, whatever day a weekend
  moves it to, at its planned amount (a change you make to one month's estimate counts; the bank feed's own amount
  for a date doesn't, as the payments are the real money). The plan and payday count the estimate on its date, as for
  any bill; balances count the real payments, plus whatever of the estimate isn't paid yet until the month is over, so
  the two are never both counted. The day after a bills month ends it's settled up: your partner's share of what it
  really came to, less their share of the estimate, goes into Between you two (money back, or theirs of going over).
  What's left stays in the pot, and the next payday counts it as already there, so less goes in and more to whatever
  is left (your savings); going over is caught up the same way. A month with real bills and no estimate settles
  against nothing.
  - The sheet records how each month settled (settings `pool:<bill>:<start>`, with its payments), once, every hour with
    the budget tabs: two days after the month, or later while a payment from the pot in it is still to be checked or
    the bank hasn't been read since the day after it (up to 10 days). Phones can't write these; your partner sees them
    only for a bill they can see. From then on the record is used, so a change never settles that month again.
  - A real bill counted in (or taken off, or changed) for a recorded month goes into the first month not recorded yet,
    shown there as late from its own month, and is shared at that month's settling up.
  - The `pool` column lists when pooling started and any change since ("2026-10-16, 2027-01-01" for a new day from
    January, "2026-10-16, off 2027-01-16" to stop then). The app turns it on from the bills month going now, and adds a
    change only from the next bills month that hasn't started, so no month that's going, or waiting to be recorded,
    changes.
- **Payments out** (Money tab): every bill, regular payment to your partner, loan repayment and payment made in a pay period
  as one list (`outgoings`), each Paid (you ticked it, or the bank saw it go out: the bank feed writes a `paid` exception
  for a planned bill or pay it matched), Due, Late (Not seen when there's a bank feed) or Skipped. A pooled bill's estimate
  is one row with its real bills inside it. Sort by date, amount or pot; tapping a row opens the usual sheet to change it.
  While a bank feed hasn't seen the pay on payday (or a late pay), it's counted as on its way, so no top-up is asked for.
- **Goals, LISA, house, net worth, insights, calendar.**

## Privacy between partners

The Apps Script only sends your partner's **summary** (worked out on the server by the same engine), filtered by
what they chose to share. Their individual payments (and their pay, bills, budgets and balances) are only sent if they
turn "Each payment" on. Things you share (split payments, shared bills, loans, joint goals) you both see. A regular
payment between you is the payer's to change. A payment you log, or a pot move you tick, only ever uses your own accounts; a bill, pay or budget uses its person's, a
payment between you goes from the payer's account to the other's, a loan is paid from the lender's, and only the person whose
account money comes out of can say which one it was.

## Sync

Each person has their own key (stored in Apps Script properties, never in the sheet). The app keeps a full copy
on the phone, sends changes in batches (queued when offline) and asks only for rows changed since its last sync.

## Linked apps

Peckish and Caledonite never get a person's Budgie key. Each person makes a separate, limited link for each app
(Settings, Linked apps); making a new link switches the old one off, and a new Budgie key for a person unlinks all
of that person's apps.

- **Peckish** sees names, its person's own budgets and accounts (cut down), the splits, and food shops. Because
  Peckish's shop list is shared by both of you, a payment only goes there if your partner could see it in Budgie
  anyway: split ones, ones Peckish logged, or all of them if you share each payment. It always gets the whole small
  picture, never "what changed", so it never hears about rows it can't see. It can only add or change its own food
  shops (ids `t-pk-…`): into its person's own food budget, from their own account or none, split half each or not
  at all, between £0 and £2,000, with no review flags or bank link.
- **Caledonite** can't sync at all. It only asks for its person's own paydays, bills and what's left for fun, which
  it shows on that person's phone only.
- Keys are looked up through one cached list of key hashes, so made-up keys cost nothing.

## Everyday experience and reconciliation (1.5)

- `experience.js` installs the everyday screens through explicit helpers from `app.js`. It shares the existing forms, navigation, queue and engine; there is no second data store.
- The headline daily allowance rebases at a money event (payment, relevant move or changed balance), not just at midnight. Cash limits exclude future income, and unobserved overdue bank-fed bills stay reserved. Each budget still shows what remains. Both phones use the same engine for the number.
- Temporary write rejections remain queued until acknowledged. IndexedDB failures fall back to versioned local storage; a newer fallback wins over an older database copy after a restart. If neither can save, the app tells the user to keep it open and sync. The sync screen can export an unsent-changes recovery copy without credentials.
- Bank-generated occurrence exceptions carry their source `bankId`. Reversals unwind that source's generated effects, including linked manual payments and grouped moves, and a different active match takes precedence. Old unambiguous matches can be unwound without a reference. Explicit user dismissals stay dismissed; bank-reversed rows can return if the bank reinstates them.
- A bill may have `creditAccount` as well as its paying `account`. Its cash outflow also reduces the credit liability. Spending on that credit account does not ask for another payoff when its statement is already funded; otherwise it reserves the budget's share in the repayment pot. Mapping a credit account remains a user choice. This does not enable a Flex API feed.
- Transactions can have `refundOf`, `loanItem`, `purchaseTotal`, `iouShare`, `planId`, `billId` and `billDate`. A bill receipt creates source-linked paid, amount and date exceptions; it debits the actual paying account once and can request reimbursement from the planned bill pot. Unlinking or reversing the receipt clears only its own generated effects. A linked refund keeps its real cash date while reversing its purchase's budget allocation and the appropriate fraction of a linked IOU. A payment plan stores the remaining explicit dates as a normal bill. Creating a shared item removes a direct split so the same obligation is not counted twice. The original item share remains editable; the credit is derived.
- Each sync sends the visible IOU items with a server-derived `refundCredit`, including on incremental syncs. This lets both phones agree even when purchases and refunds are private. Clients cannot write this derived field. Overpayments become an amount to return, with the reverse cash flow, a To do and protection against two people confirming the same return.
- Per-person `spare.rules` contains version, effective date, `replaceFrom`, Main buffer, emergency account and target, final savings account, timing and source toggles. Bills (including daily challenges), budgets, sinking funds, money owed and unconfirmed receipts are protected before a suggestion. Future income is not available cash. Essential funding actions take precedence. The old savings remainder is replaced from the next pay period; old rows remain for history. Existing goal routing is superseded for new receipts from the effective date. These rules only suggest bank moves. The server checks each saved sweep against the current suggestion, so another phone cannot confirm the same cash twice.
- The Money timeline includes income, payments, bills, transfers in both directions and IOU receipts/due repayments. Paid facts appear above Today, outstanding items below it. Filters do not change the underlying data. The separate budget view explains and edits allocations rather than presenting every tool as an equal daily task.

## Later

- Google Calendar: a shared "Budgie" calendar with paydays, bills and who-pays-whom, kept up to date by Apps Script.
- More themes, receipt photos, mortgage tracking once there is a mortgage.

## Category budget and daily saving (1.5.1)

- `clarity.js` installs the category budget, activity, actual pot balances, category-aware daily guide, credit-balance input and compact saving settings. It reuses existing records and forms. Activity and scheduled items are separate; recorded incoming money opens a receipt before any rule editor. More retains the original icon tiles. The tour is optional.
- Feasible pot actions respect both actual source cash and the engine's reserved funding. Partial reimbursement saves only the amount moved. Each confirmation has a `moves.batch`, so multiple partial moves on the same day reconcile individually against the bank without duplicating cash.
- `transactions.creditAccount` classifies credit funding separately from immutable bank fields. The engine retains `observedAccount` and uses the owned credit account for balances and budget reimbursements. The UI accepts a positive amount owed and stores a negative credit valuation.
- A saving-transfer bill can have an owned `toAccount`, daily frequency and `dailyIncrease`. Its first amount grows by the daily increment from `start`; dated amount changes begin a new base. Saving transfers debit and credit the two owned accounts. Actual moves match scheduled transfers one for one, and matched schedules do not generate another cash flow. The bank feed excludes these transfers from external bill matching.
- Private live-data cleanup remains in the app UI. Neither live amounts nor browser state belong in this repository.
- Partner summaries include each category's actual `left` value (1.5.2). The category table also derives it from amount and spending for older cached summaries.

- Credit repayment flows are forecasts while future-dated. On or before today, a paid/matched occurrence is required before the liability is reduced (1.5.3); an elapsed due date alone does not clear the debt.

## Polish and cash clarity (1.5.4)

- Overspending does not by itself ask for emergency cash in Main. The cash-shortfall check still funds an actual deficit. Next payday restores only observed or confirmed fallback moves; an unperformed reimbursement never creates a top-up.
- Partner category remainders are explicitly allowances. A separate dated Main balance is included only with the existing full payment/balance-sharing permission. Planned bill and saving totals use the existing totals permission. Shared pooled bills display the partner's share of the estimate.
- Saving and payment actions have shared spacing rules. Budget figures align on the first numeric line; over captions have a reserved line. The daily guide uses each theme's hero text colour. The tour targets actual cards and keeps its history transition together.
- Saving a row acknowledges the data before rebuilding formatted budget sheets. One coalesced time trigger refreshes those views in the background; the hourly refresh remains the fallback. Read snapshots and write validation still use the script lock, and both bank feeds keep their existing read-only polling schedule.
- Theme tests cover foreground/hero/action/status contrast for all 20 light, dark and special looks. Browser polish checks cover four phone/tablet widths, larger text, the tour and separate payment actions. Private live data never goes into fixtures or the source repository.

## Daily guide card (UI 1.5.5)

The guide uses compact category tiles with icons, daily contributions, remaining/over/used states and a remaining-budget meter. A payday countdown and a contextual line connect the headline to its contributing categories. The breakdown retains negative category remainders as overspending. The headline calculation and bank/backend code remain engine 1.5.4; this is a client-only release. Theme contrast checks include the inset tile surface, and browser checks cover exhausted, over-budget and cash-capped cases.


## Accuracy and maintenance (1.5.6)

- `trust.js` installs after `clarity.js`. Its secondary screens expose Budget health, receipt lookup, saved subscription decisions, dated goals and lower-pay configuration. It does not move money. `share.balance` and `share.bills` default to false and add sanitized partner-summary fields only; raw-row permissions are unchanged and revocation forces a full snapshot.
- `saving.flexHistory` is a JSON array of `{from, on}` events. The engine evaluates it at each period start. New saving contributions reduce before emergency cover; observed allocations and daily challenge transfers are protected. Turning adaptation off later retains earlier events. `saving.flexFrom` is a compatibility fallback.
- `recordedSaving` measures net confirmed movements across the savings boundary (including configured/goal pots and daily saving). It excludes transfers between savings accounts and provider bonuses/fees. Unperformed allocations remain a plan, rather than reported saving. Saving-rate denominators remain planned income, so they are a period comparison rather than an audited earnings statement.
- `goalForecast` is a dated scenario for up to two years, separate from actual balances. It reserves full-period bills/spending, recognizes existing earmarked bill money once, includes funded contributions and the configured surplus destination, delays repayment-funded saving, and fills the Main buffer/emergency target once. It excludes interest, possible asset sales, unrecorded family loans and future underspends. Future estimates cannot guarantee bank timing, market values or provider data completeness. Actual saving remains separate. The dated scenario includes the unperformed part of a funded current-payday goal allocation once; recording it moves that part into the actual balance without changing the projected total.
- The same account can contribute to more than one goal; goal amounts must not be added together as independent assets. Net worth counts each account once.
- `bank.receipts` is an on-demand read-only 35-day lookup, authenticated as the caller. Results contain merchant/date/amount, mapped account and reconciliation labels. It exposes no token, external bank ID or partner-only ledger. It does not write or match receipts, and an empty result is not proof that a payment did not happen.
- Backups capture all tab values under the script lock, then release it before Drive work. Successful copies record `BACKUP_LAST_OK`. Bank status exposes only backup/scheduler booleans and this timestamp, never folder IDs. Existing private-folder checks and recoverable retention remain. A configured trigger is not proof a backup succeeded; check the success timestamp.
- No AI service runs any of this. Google services, bank reapproval, API changes, extraordinary holidays and private backup/recovery still need occasional human attention. Keep deployment access and a private data backup; retain the source and tests. Do not describe this as maintenance-free or certified by passing tests.

Validation: `node test/accuracy.test.js` adds independent penny-ledger and dated-scenario checks; `node test/trust-ui.test.js` checks persistent choices and privacy defaults through the fake backend. Existing engine/backend/bank/extras/experience, scale, theme and browser suites remain required for releases. Restart the fake server between mutating browser suites.


## Receipt recovery (1.5.7)

The live audit found a bank receipt with no visible receipt/bill match. Receipt lookup now also distinguishes a removed receipt from a bank-linked move. Settings / Budget health / Removed payments lets the owner recover an accidentally removed row through the ordinary row-permission path, preserving immutable bank facts and sending it for checking. Lookup never restores anything automatically; intentional deletions stay deleted. A recovered receipt can be matched to the dated bill with the existing one-payment/one-occurrence workflow.

## Payday funding and transfer returns (1.5.8–1.5.9)

Payday exposes each allocation’s positive commitments, expected contributions and existing earmarked money before confirmation. It shows the current Main balance less remaining transfers separately from category spending allowances. Bank-imported full exact returns on the allocation’s date reopen completion without deleting either ledger movement; a subsequent matching re-funding completes it again. Matching is person scoped and ignores normal reimbursement keys. Partial, differently dated or ambiguous returns still need review; this is not a claim that every transfer can be inferred automatically.

The daily guide protects pending non-spending allocations and Main payments while recognizing spending money still held in Main. Funding the corresponding pots does not create or remove affordability. Old reimbursements remain reserved across payday even when the purchase was made on the opening snapshot date. A bank snapshot on the payday itself is not proof an unrecorded saving allocation happened; later explicit manual balance checks retain their existing meaning.

Saving rules expose their effective payday. Backup status distinguishes an unloaded status from an unconfigured service, and exposes a generic failure plus last attempt/success timestamps without folder IDs or email details. A successful recovery clears the failure. Early matched payments display the receipt date in the sorted list. Goal editing shows actual saved balances by linked account rather than presenting unperformed plan allocations as money received.

## Planning workflows (1.6.0)

`planning.js` installs after Trust. It provides the complete Payday, purchase preview, monthly reconciliation and private car-scenario screens. The financial functions live in `engine.js` and run identically on the client and in Apps Script. No schema columns or bank permissions were added.

`payday.netFrom.history` and `lisa.guardFrom.history` are effective-dated `{from,on}` events; legacy single-date keys remain compatible. Enable these through Saving rules / Payday protection. Older periods keep their prior rule. The income-adaptation history remains independent.

A combined transfer is **one actual moves row**, carrying a `net:` JSON key with version, period, target account, previous allocation offset and signed allocation parts. `netParts` validates account ownership, key shape, integer pennies and exact signed conservation against the actual transfer. Loading derives completion evidence in `moveKeysBy` and `moveTicks`; it does not create fictional cash flows. Two £60 transfers can fulfil a £200 allocation less an £80 reimbursement. Each partial has a distinct offset. A zero-net allocation has a zero-cash record. One manual net row matches one bank receipt; full exact same-day returns reopen completion and have distinct re-funding evidence. Original gross funding plus a separate reimbursement is also recognised. Partial or ambiguous returns still require review.

The 1.6.1 live check exposed an older pot/carry mismatch. Spending pots now also have a minimum cash target: remaining category allowances plus upcoming net commitments and the plan's protected reserves. Any funding gap is an explicit positive `fill:budget:<period>:<account>` allocation part. It can share the same real net bank transfer with an allocation and reimbursement, including a reverse-direction or partial transfer. This also covers a pot with no original payday allocation that later becomes underfunded. Saving stays blocked until funding is resolved; a checkpoint never invents a balancing entry or silently cuts the category allowance. Additional Main funding needs are shown before final saving.

## Comprehensive review (1.6.2)

- A newer bank valuation does not prove an outstanding payday transfer happened. Future plans still simulate the unperformed allocation unless a matching movement is recorded. The day before payday remains an upcoming period, so the current allowance is not released as hypothetical underspending.
- The Main buffer protects both the daily guide and purchase checks, including opening periods with no salary rule. Car scenarios use only the owner's accessible linked balances and contributions; LISA, pension, credit and partner-owned assets are excluded and the excluded amount is shown. General house/goal forecasts retain their full goal balances.
- Monthly checkpoints flag a closing valuation that stops before the review-through date. Their fingerprint includes the underlying period receipts, moves and settlements, so cancelling net-zero edits still require another review. No balancing rows are invented.
- Planning form labels explicitly name their controls. Editing purchase/scenario inputs hides the old result and retains the current draft through a render; the user must recalculate. Shared goal account rows name their owner. Dialogs keep Tab/Shift+Tab inside, close with Escape and return focus to the trigger when it still exists.
- A payment due today remains reserved but does not become a missing-receipt health warning until its date has passed. This avoids overnight false alarms for a daily challenge that may post later in the day.
- `node test/review.test.js` adds independent penny expectations and date/valuation invariance cases alongside the existing suites. Private live facts remain outside the repository.

Client 1.6.3 also recomputes the purchase/scenario result basis on render. A changed date or synced financial fact that changes the result hides the old advice and requires a fresh comparison. Identical financial results remain usable. This client-only correction retains engine 1.6.2 and deployment version 32.

## Accumulated category allowances (1.7.0)

Client 1.7.1 retains engine 1.7.0 and the existing backend. Money's remaining-payments total includes bills, outgoing shared transfers and the unpaid part of loan repayments; an open pooled bill contributes only its unused estimate. Due Activity uses the same remaining amounts. With bank-fed evidence present, scheduled income stays pending until an occurrence is confirmed; the receipt distinguishes bank matching from manual confirmation. Unconnected calendar budgets retain their existing behaviour.

Release 1.7.2 also corrects bank-import evidence for scheduled non-salary income. Previously an amount-sized receipt was suppressed as already planned without a paid marker. Exact amount/account/date candidates are now compared across the read; each receipt and occurrence can match once. Equal candidates remain unmatched and are retained as actual incoming transactions. Known own-account moves, Space withdrawals, loads, card refunds, Moneybox, declined/reversed receipts and other people's rules cannot confirm the income. A matched non-salary receipt records its actual date within the same pay period without moving salary periods. Repeated reads and reversals use existing bank-reference markers. No new columns or permissions are required. Twenty bank regression checks cover this path; the version bump invalidates the import fingerprint so the next completed read can recover earlier suppressed evidence.

Check now remains visibly busy across navigation until the bank request, a subsequent ledger sync and a fresh bank-status read finish. A sheet request begun before the import cannot stand in for the subsequent ledger refresh. Repeated taps are guarded and the bank request times out after 90 seconds with an uncertain-completion message. These client changes neither move money nor classify receipts. `test/income-ui.test.js` covers invented pre-salary support, shared commitments, partial repayments, receipt evidence, slow checks, an overlapping sheet sync and failure recovery.

`dailyAllowances` derives an envelope for each paced spending category: its existing carry-in plus the fraction of this period's allocation earned through today, minus actual category spending through today. The first day receives one day's allowance. Weekly spending categories also build daily in this view. One-off and saving categories are excluded. Purchases, refunds and own-account transfers use the existing ledger; no daily records, bank movements or budget edits are created.

Each daily rate comes from that category's original period allocation and does not rebase when another category is spent. Accrual rounds the cumulative fraction, so final pennies settle to the exact period allocation. Early spending reduces only that envelope: spendable allowance is zero until it catches up, with the future allowance used shown separately. Existing per-category rollover settings and carry caps are retained, as requested.

The Today guide shows accumulated amounts, daily rates and the next payday. Its combined spendable headline is capped by available cash after commitments; category balances remain visible when cash limits the total. The drilldown shows carry, earned amount, spending and full-period remainder. Purchase previews distinguish an in-budget purchase that uses future days from one covered by accumulated allowance. Partner totals include a sanitized accumulated summary only under the existing totals-sharing permission; no bank balance permission is added.

`test/allowance.test.js` independently checks the £15/day → £105/week example, category isolation, early use, refunds, carry, pennies, partial periods, future dates, cash limits and privacy. `test/allowance-ui.test.js` exercises the same example and the next day's original rates through the UI across responsive themes.

The LISA guard aggregates confirmed contributions across that person's LISAs, excludes bonuses, fees and transfers between LISAs, and never restores contribution room for a withdrawal. It reserves earlier planned and known future direct contributions before capping a new saving line. Recorded allocations stay intact, including an actual overpayment. A provider statement representing multiple partial transfers is reconciled once. The guard's accuracy depends on complete provider history and the paid-before-tracking figure; it does not connect Moneybox or change provider instructions.

`purchaseCheck` distinguishes an existing spending allowance from taking money directly from a goal. An in-budget purchase does not reduce a forecast that already reserves the full budget again. Cash belonging to another category is protected. A purchase over allowance shows the conditional impact of funding the excess from the chosen goal. Goal cash excludes LISA, pension and credit balances.

`goalScenario` adds dated hypothetical purchase, deposit, finance, additional running costs, extra future-payday saving, sale and family-loan events to the existing forecast. It shows upfront and intermediate cash gaps, remaining finance and family debt. Effective-APR annuity payments are illustrations, not lender quotes. `scenario.car` stores a private draft, not transactions, loans or a changed target.

`reconcile` compares earlier opening and closing valuations with **confirmed** recorded cash movements, not unreceived planned salary or unpaid bills. Investment and credit balances require provider confirmation rather than a false cash-ledger comparison. It retains discrepancies, missing anchors and unreviewed payments. A private `reconcile.<period>` setting stores a fingerprint, through-date, unresolved count and optional note. Later data invalidates the checkpoint. Saving a review with open items does not mark it reconciled or write a balancing entry.

Additional checks: `node test/planning.test.js` and, on a fresh fake server, `node test/planning-ui.test.js`. All data is invented. Bank tests include net transfers, returns, re-funding, loose-move reconciliation, manual partial deduplication, old gross-transfer compatibility and private scenario/review settings.

## Monzo Flex and settling up from the bank (1.7.3)

The Monzo feed now reads Monzo Flex (`uk_monzo_flex`) as well as the current account. Flex is a `credit` account in Budgie: it is never the main account, it waits until it is mapped (Bank screen; only a credit account fits it), and it is only read from the person's tracking start. Flex card payments, refunds, holds and declines follow the current account's rules, on the credit account. A repayment appears in both feeds and is one move (current account to credit account), whichever side is read first, or the payment of a Flex statement planned as a bill with `creditAccount`. The Flex balance is the credit account's daily valuation (negative is owed). A shop logged by hand or by Peckish against a pot that the bank shows was paid on Flex is linked and marked with `creditAccount`, so the pot keeps its cash and the liability rises.

To do's credit payoff uses the existing rule: each budget's pot pays off its share of credit spending, into the statement's pot when a statement bill exists (now capped once across budgets and periods by what the next statement still needs, with ticks counted once) or straight to the credit account otherwise. A refund on credit lowers what's owed and never asks to move money out of credit. A credit account below zero is no longer treated as a pot running short.

An unplanned payment between the two partners (one whose bank name has the partner's Budgie id, not a card payment, not a planned transfer) becomes one `settlements` row instead of spending or nothing. Either side's bank read makes it or reuses the one already there (amount, people, two days either way), recording its own bank payment in the new `settlements.bankId` column (`person:bankId`, comma-separated; schema 5, added automatically; phones can't write it). A due loan repayment becomes that repayment. Older unbudgeted bank rows for such payments become the settlement on the next read that sees them; budgeted or split ones are left as payments. Bank-made settlements are bank rows: phones can only take them off. See BANK-NOTES.md.

Tests: `test/bank.test.js` (Flex end to end through the fake Monzo with the observed shapes, and settling up from either side) and `test/engine.test.js` (credit payoff To do). All data is invented.

## Pots that keep their money elsewhere (1.7.4)

- A pot can keep its money in another of the same person's pots until it's needed: setting `hold.<pot>` = the holding pot, `hold.<pot>.days` = how many days ahead (3 if not set). Set on the pot's edit screen ("Keep its money in", "Move it across"). One step only: a holding pot can't keep its own money elsewhere.
- Payday moves that pot's money to the holding pot instead. The plan counts the two as one pot of money (what's already in either counts towards its bills).
- To do asks for a move from the holding pot (`hold:<pot>:<date>`, a fill-style item) once a payment from the pot is within those days and the pot alone can't cover it. A pot isn't called short while the holding pot covers it.
- A daily email (`sendPotReminders`, installed by `installExtras`) says how much to move and by when, once per move, to anyone with `email.to` set unless `email.pots` = off.
- Payday's move counts as done when the money went in during payday's first week in parts, or into the holding pot (net of money moved back out). A move To do asked for something else isn't counted.

## Cooldown (1.7.5)

A waiting room for impulse buys (More / Cooldown, or Cooldown beside Can I buy this? on Today). Each thing parked is one
`cooldown` row (schema 6, added to the sheet by itself): name, price, `source` (a spending budget's id, one of your
savings accounts (kind saving or isa), or `next` for after payday), optional `link` and `why`, `hype` (1 to 5), `days`
and `date` (when it was parked), and `status` (cooling, bought or letgo; `rehype` and `end` when decided). Rows are
private like gift lists: only their person sees or changes them, and they sync through the usual `applyOps_`/`readTable_`
path, so both phones agree.

- How long it cools is set from the price when it's parked (under £15 a day, under £50 three, under £150 a week, under
  £400 two weeks, otherwise 30 days; `Budgie.coolDays`), and can be changed or extended by 3 days while it cools.
- Whether it's green is never stored. `Budgie.cooldown(db, p, date)` works it out from today's numbers each time
  (`coolState`): the days must be up and the money there now. A budget uses `purchaseCheck` (its allowance left and the cash
  behind it, so spending logged or brought in by the bank feed counts straight away); a savings account its balance; `next`
  the first payday after it was parked. Time up without the money is "Cooled, waiting for money", with what the budget has.
  A source that's gone (or isn't yours) never turns green.
- Still want it? asks for excitement again. Below the lower of the first score and 4 it's let go (`Budgie.coolKeep`);
  otherwise it's bought, and Budgie offers the usual Log it screen filled in with the price, budget and name (nothing is
  logged until you tap Log it, so a different real price can be typed).
- Not spent is the total of everything let go. A savings item shows what it does to each goal its account counts towards,
  and to the car goal (id `g-car` or kind car) as a share of its target when the account isn't part of it.

Tests: `node test/cooldown.test.js` (rules, live numbers, privacy and the sheet) and, on a fresh fake server,
`node test/cooldown-ui.test.js`. All data is invented.

## Accuracy review (1.7.6)

A blind review in four areas (spending, balances and bank feed, money between partners, screens) led to these changes:

- **Spending is capped at money really there.** `today()` takes off, before anything counts as spare: moves To do needs from a spending account into a bills pot before payday; any pot (or a Main without spending budgets) that will be short with nothing to cover it; loan repayments you owe before payday; and what you owe your partner. Budgets never show more left than that. A "whatever is left" budget gives way first, then the others in proportion (`tile.notThere`, `tile.planLeft`). The shortfall is `today().short` and the status says `Short`. Home and Money show it. The Daily guide keeps its built-up figure, and each category shows its share of what cash allows (`part.cash`), so the categories add up to the total.
- **Bank-read balances are the truth for their day.** A To do move ticked after the bank's read, between two accounts the bank read that day, isn't added on top. `hold:` keys are matched like other To do keys (engine, bank feed, server). A pot-to-pot item done through Main (out to Main, then on to the pot, the same amount within 3 days) is recognised.
- **Bills due today.** A bill due today, or up to 2 days late, that the bank hasn't taken yet is still in To do and the pots' "should" figures. A pot with more than one payment before payday is warned about the later, bigger one even when only the first can be covered. Holding pots look ahead past payday, and a pot the bank reads below nothing today gets its move.
- **Partners.** A share paid up to two weeks early counts as that share. Shares and bills moved across a month end by a weekend count in their scheduled month. A refund on a fixed-amount split comes back the way it went out.
- **One "whatever is left" budget.** Only the remainder budget the plan picks gets what's left.
- **Cooldown** goes green on what's built up and free, the same as the Daily guide, and after payday a "Next month" item still has to fit.

## Accuracy review, part two (1.7.7)

The rest of the first review's findings:

- **Bank.** Two bank pots (or a Space and the main account) brought into one Budgie account: that day's bank checks add together. A payment you logged that was linked to a hold the bank then dropped lets go of it (it's marked to check) and links to the real charge. A To do move made in the bank just after its own pay period ended is recognised.
- **Partners.** A regular payment to the partner counts as made once the payer's bank saw it (`shareMade`; before the payer's bank was connected, on its day). A share paid in parts or early comes in as settling up, so it isn't counted twice. Repayments in parts (up to what's left of an instalment due within two weeks before, or five weeks after) link to the loan. Regular payments have `towards` (a new column, schema 7): blank counts towards that month's shared bills; a bill's id counts it in the month of that bill's next payment (a share sent on the 28th for the 1st); `none` is not for shared bills at all. A "came in after payday" move waits, when the bank is read, until the money it's for is seen.
- **Spending.** Any To do move out of a spending account into one that isn't (a bills pot, a card pay-off, money put back) is held back, as well as the fills. A spending pot that keeps its money in another pot counts that pot's money when it only holds for spending pots. In a first part-period, or one without a payday, spending pots still to be filled are paid from what Main has spare after its own payments. Pay put in as dates with none after: the period rolls on from the last one to take in today, with `noPayday`, and Home says "Not set". A pay that came in short with nothing to cover the gap paces the budgets in proportion (`dailyAllowances().pace`).
- **Screens.** Without a bank feed, "Payments still due" leaves out payments whose day has passed (the balances already have them). Pots says what each should be once To do is done, and calls a figure below nothing Budgie's count. Budgets show money carried in ("£150 + £16.07 carried"; in a month ahead, "if unspent"). Money uses one minus sign (−£). Payday has less standing text. The old Today screen code that clarity.js replaced is gone; only its first-run card is left.

## Second blind review (1.7.8)

Five reviewers (spending, bank feed, partners, screens, payday and data safety), told nothing of the first review:

- **Partners.** A payment to the partner that fits a regular payment but isn't it exactly (in parts, or more than two weeks early: at least a quarter of it, no more than what's left, from five weeks before to five weeks after) is settling up keyed `share:<transfer>@<day>`, counted in that payment's month (`settleMonthDay`); when the parts add up the payer's feed marks it paid, and the payment itself isn't counted as well (`shareKeyed`). A loan repaid ahead or paid off links to the loan. Each planned payment in is matched by one payment. When that much is owed between you for something else (an IOU), a payment settles that before it's guessed to be a share or a loan. A payer's bank is known from their own tags only. "Came in later" moves wait only on the payer's own bank. The goal forecast counts payday moves made in the bank once.
- **Spending.** `today()`: payday moves made in the bank, in parts too, aren't reserved again; in a first part-period Main's spare is after To do moves out of it, loans due and what's owed; a holding pot counts only what its spending pots are still to get, never the fallback pot's own money; one-off budgets are in the pool and the cap; what's owed to a partner comes off when Main can't pay it; a spending pot's own shortfall isn't counted twice, and a fill into it is cash on its way; "No spare cash" when nothing left is there. The guide's category shares honour the cut. A period that starts on a real payday prorates against its own length.
- **Bank feed.** Settlements are the bank's on each side whose feed saw them. A payday move ticked in the app and made at the bank is that tick (journey mode too) and takes the bank's amount. A matched bill hold that settles at another amount stays that bill. A refund you logged is linked to the bank's refund. A bill the bank took before its planned day isn't taken again on it. Today's balance from a pot no longer brought in is taken off.
- **Data safety.** The phone sends, with each edit, what it last had (`_base`, the row's `updated`) and which fields it changed (`_changed`). When the row changed elsewhere since, the server writes only those fields. A payday top-up after the move grew is a `net:` move. A second same-day settle-up for more than is still owed is a copy. The server refuses amounts that aren't finite or are over £10m, planned amounts below £0, and dates that don't exist; the editor never saves a typo as £0. Cooldown: a savings source is net of payday's cover, To do moves and its payments before payday.
- **Screens.** To do moves money from Main's spare into a spending pot that has less than its budgets still have left (`fund:` keys). The breakdown sheet and Can I buy this? use the same "left" as Money; the partner's budget table shows what isn't there; the purchase check says "saved now" with no forecast and only this purchase's use of future days; Home shows one shortfall figure; Payday and planning button rows fit evenly; Cooldown names wrap by word; Pots shows both "below £0" and the after-To-do figure; the partner's figures say "As of" when from another day; "longest run since you started"; both "Apply from payday" dates start at the next payday.

## Third blind review (1.7.9)

Five reviewers (money, a week as each of you, partner bank feeds, screens against the user guide):

- **Money.** `today()` never reserves a payday move twice: a ticked payday move is done (as To do says); payday items (`pay:`/`net:`) aren't in the To do reserve; the part of payday's spending money Main can't pay isn't taken off again as Main's shortfall (`payGap`); a fill from a holding pot isn't cash on its way (its money is counted through `heldIn`); a payday move into a holding pot counts as spending money up to what the spending pots still need (`heldGap`). Shortfalls dismissed with "Got it" stay counted (`todo().gotIt`). What's owed to the partner comes out of Main after payday's moves too (`payOut`).
- **Pay not yet seen.** Income the bank hasn't shown is left out of a bank-read account's balance until it does (`fl0` marks it `unseen`). While pay is pending, a shortfall it covers reads "Pay on its way"; after the first week Payday says "Pay not seen yet" (`payUnseen`). The Daily guide's context line says when the bank was last read more than a day ago or needs reconnecting.
- **Partners.** One rule for a share paid within 3 days of its day: it's the share on both sides, IOU or not. Reading an early or late share again keeps it that share. A part paid on the share's own day is part of the share (`shareSettle`, by key). The last part seen first by the partner's feed marks the share paid. `shareFor` never picks a share from before either start or the payer's bank, and takes the one closest to the payment. Share parts carry the money in `fl0` (the occurrence is only what's still to come). The money lent itself, lender to borrower within 3 days of the loan, is the loan (`loan:<id>:out`), not settling up.
- **To do.** Payday's cover is asked for first, as a payday move. Moves that undo each other between the same two accounts are one move of the difference (each key ticked its own way round; not for the bank feed). A put-back made in parts at the bank is done. A fill or hold ticked since the bank last read both accounts is done until the next read. Pots filling from Main's spare first, then the fallback pot; within a week, what can go in now does and the warning is for the rest (past-due ones say "is short"). The fallback pot's top-up counts bank moves out of it, and Main just under at payday only assumes the cover that puts it back to nothing.
- **Cooldown.** "Next month" is green only on money free beyond the budgets; a savings pot's money for spending pots isn't free. Waiting items count as cooling; the hint says when it's waited and what it's waiting for.
- **Screens.** Can I buy this? always gives its verdict, with a caveat when payments need sorting. "Isn't there" comes first from budgets whose own pot doesn't hold their money. A payment Budgie can't guess offers its spending budgets as one tap each. "Show all (N)" on To do. Guide text scales with the text size.

## Pooled bills: what's left stays (1.7.10)

A shared pooled bill can be set so what's left of each bills month stays in its pot instead of going back between you (`bills.leftover = "keep"`, schema 8; the bill form's "What's left each month"). `poolMonth` then moves `back` into `keep`, recorded months included, so `between()` owes nothing for it. Going over is still shared.

## To do emails, the Sunday list, and money on its way (1.7.11, 1.7.12)
- **Money that comes in after payday** (`todo` 1b): the part of what's left it pays for is asked for less anything
  already moved to the same place that payday week beyond what payday itself asked for (`payMadeFor` minus the payday
  move). A plan that changed after payday no longer asks for that money twice.
- **Ticked after the bank's read** (`ticksIntoUnread`): a move ticked into a pot after the bank's latest read of it,
  but dated on or before that read (a payday move ticked the next morning), isn't in the balance yet. Fills and
  hold moves into that very pot take it off (not money ticked into the savings pot that holds it), so the pot isn't
  asked to be filled again for money that's on its way.
- **To do emails** (`Extras.gs`, `sendPotReminders`, daily 8 to 9am): everything new in To do (moves, money to pay
  your partner, warnings), once per item and again only if its amount changes. Keys that carry a date (fills,
  shortfalls) are compared without it, so a shortfall that rolls on a day isn't sent daily. Hold-pot heads-ups sent
  before 1.7.11 count as sent. Off with `email.pots = off` ("To do reminders" in Settings, Emails).
- **Sunday email**: the To do section lists each item, and "Moves coming up this week" lists the payday and hold moves
  To do will ask for in the next 7 days.

## One purchase split across budgets, and payments you've already logged (1.7.13)
- **Parts** (`transactions.parts`, schema 9): a JSON list of `{budget, amount}` set from a payment's details ("Split
  across budgets"). `load` keeps the purchase as one payment of the full amount for the account (`fullAmount`), counts
  each part in its own budget as a made row `<id>~<n>` with `partOf`, and leaves the purchase's own budget what's
  left. Never stored as rows. Only for a payment out that isn't shared, matched to a bill, part of an IOU, a payment
  plan or a refund (`partsOf`), and only when the parts add up to no more than the payment; the server checks the
  same. Tapping a part opens the purchase.
- **A payment between you already logged** ("I've paid" on a phone, or a loan repayment ticked in To do): a bank
  payment for exactly that amount within 2 days is that one, before the guesses about a regular payment paid
  differently or late (`settleUp`, `logged0`), so it isn't left to check as spending.

## How a To do move was worked out, and reading the bank when Budgie opens (1.7.14)
- **`working(db, p, today, item)`**: the rows behind a To do item, adding up to it: the payments a money-back move
  is made of (and what's already been moved back, ticked or seen by the bank, and any part over budget), a budget's
  overspend, the bills a pot pays by a date (including one due but not taken yet, and regular payments to your
  partner) less what's in it, payday's lines for a pot less what's moved, a loan repayment. Shown so it adds up to the
  move; anything that doesn't is listed as "Other adjustments" rather than hidden. In the app it's the folded
  "How it's worked out" in a move's sheet (`clarity.js`, `workingHtml`).
- **Quiet bank check** (`app.js`, `quietBankCheck`): opening Budgie, or bringing it back to the front, reads your bank
  first when this phone hasn't in 10 minutes, so a move made in the bank app shows as done instead of waiting for the
  15-minute read. The server's own lock and 30-second guard still apply.

## Challenging a To do breakdown (1.7.15)
- **`challenges` table** (schema 10): `id, person, date, key, amount, from, to, working, note, status, reply`. Only its
  person sees and changes it. `working` is a JSON copy of `working()` as it was when flagged (rows, notes, total), so a
  later review sees what was shown even after the numbers move on.
- In a move's "How it's worked out", **This doesn't look right** asks what looks wrong and saves a row with status
  `open`. While one is open for that To do key the fold-out says so instead of offering the button again; once it's
  been looked at (status `done`, with `reply`) the reply shows and it can be flagged again.
- **Settings → Flagged breakdowns** lists them (waiting first), each opening the saved working, what was said and the
  reply. Status and reply are written in review sessions, straight into the sheet.

## A card's statement pot when the statement is £0 (1.7.16)
- A budget's share of a credit-card buy goes to the pot of the card's statement bill (`creditAccount`), as far as
  that statement needs. A statement left at £0 because its amount isn't known yet (Monzo Flex, paid as you go) used to
  have no next occurrence, so the move went to the card itself, which no bank move can ever match. Now such a statement
  still names its pot, and what the pot needs is what's owed on the card now, less what's in the pot. A bank move from
  the budget's pot into the statement pot ticks it off by itself.

## The card's pot without changing the keys (1.7.17, replaces 1.7.16's approach)
- 1.7.16 treated a £0 statement as a statement owed in full, which moved card buys onto the statement path: new
  keys (so moves ticked against the card stopped counting), shares capped by what the pot lacked, and no cover for
  an overspend. December then planned catch-ups for pots that were fine.
- Now a £0 statement keeps the ordinary path (each budget's whole share, the overspend covered from its fallback)
  and only changes where the move goes: `payTo` is the statement's pot. Keys still name the card, so earlier ticks
  count, and a bank move from the budget's pot into the statement pot ticks it off.

## One card move, two names (1.7.18)
- A budget's share of a card buy is keyed by the card when no statement is due, and by the statement's pot when one
  is. Which applies depends on the day a pay period is worked out for, so an old period could be keyed by the pot in
  the plan but by the card in To do. Moves ticked under the other name didn't count, and the plan asked for them again
  as a catch-up for a pot that was already square.
- Each such move now carries `alt`, its other name. To do, the plan's still-to-come moves and the bank's loose-move
  matching count what's ticked under either name (`tickedG`, `tickedBeforeG`).


## Home: what you two keep asking about (1.8.0)
`home.js` installs last and draws the top of Today from the engine, around the questions asked most often:
- **Moves to make**: every To do move, added up per account. Pots can't pay each other directly (Monzo and Starling go
  through the main account), so each pot that changes settles with Main once: the fewest moves there can be. Money into
  Main is listed first. "I've done these" ticks off every To do item they cover (one batch, with Undo), so combined moves
  never leave Budgie asking for the separate ones. "Each item" shows the one-by-one list with its explanations.
- **Has your pay come early?**: pay-sized money into the pay account up to 12 days before payday. Yes moves that pay to
  the day it came (`-early-` exception), keeps the amount that came, marks it paid and takes the money-in row off, so
  the pay month starts that day. No is remembered for that payment.
- **You and your partner**: owed on shared bills, each IOU's next repayment, each regular payment's last and next.
  **Fix a payment** lists the last 75 days of payments between you; picking one asks what it was for and calls
  `settle.retag` on the sheet (Code.gs): regular payments (one, or two or three that add up), an IOU repayment, their part
  of a shop the other paid (the shop gets a fixed split for that part), or just settling up. A bank row's key is the
  bank's, so the sheet makes the change itself, for either of you, and only for payments between the two of you.
- **Savings**: what's in savings accounts now, the LISA, what's left to save this pay month and over the next 12.
  **Year ahead** lists 13 pay months from `planFor`: money in, bills, budgets, planned saving and what's left to save.
- **Ask Claude**: questions and requests saved in `challenges` (key `ask`, status `open`/`done`, `reply`), answered in
  review sessions and shown under the question.
- **Easy read** also writes days and months in full ("Thursday 24 December").

## Bank feed (1.8.0)
- Paying Flex off from the Monzo app can come with a merchant ("Flex") on both sides and no Flex scheme. A transfer with
  a Flex plan id that isn't the card scheme or Flex's virtual card is a repayment (one move), never spending.
- One payment of two or three regular payments between you at once (the rent and bills shares together) is those
  payments, each marked paid, rather than an IOU paid ahead or settling up. A later read finds them by the payment's id.

## Home additions and refunds (1.8.1)
- **Food**: what's left for food, yours and your partner's (from the partner summary, when they share their budgets), and
  what that is a week until each payday (all of it with under a week to go), with the two added together.
- **Ask Claude** shows the newest answer on Home until "Got it" (`ask.seen` setting), for questions and flagged breakdowns.
- **Easy read** shortens the moves note to "Do these in order".
- Home works out the year ahead just after it first draws, then draws again, so it never waits for 13 pay months.
- **Bank feed**: a card refund of the whole of a payment at the same shop in the last 60 days (an order that failed) is
  that payment's refund (`refundOf`), with its budget and split, and needs no check.
- A refund matches a payment whose note starts with the refund's shop name ("LEGO (failed order)" is still LEGO).
- The Food card says "Payday tomorrow" or "To last until …" with a week or less to go, shows an overspend as "over", and
  leaves out a partner's line once their pay month has ended (their summary is then from before their payday).
- Home waits for the first sync after opening before offering "I've done these" (what's kept on the phone may be hours
  old); once a sync has run, or failed, the moves show as usual.
- Fix a payment lists only IOUs with something left (or the one the payment is already on) and only payments that
  were spending or a bill, not money moves like paying a card off.

## Budgie 2 (2.0.0): balance first
Why: To do worked out moves as items, each ticked off by a key. Moves made a different way in the bank (combined through
the main account, in parts) didn't match the keys, so a tick and the bank's own move could both be counted, and To do,
the balances and the bank stopped agreeing. Budgie 2 starts from the bank instead.

- **The pot check** (`Budgie.potCheck(db, person, date)`, engine): for each account, what it has (the bank's latest read,
  plus anything since) against what it needs to hold until payday:
  - budgets: what's left to spend, in the pot they spend from;
  - bills, regular payments and repayments still to go before payday. One due by today is already in the balance (the
    bank shows it, or the plan counts it), unless the bank read the account since and didn't see it go: then it's still
    to pay and said to be late;
  - yearly costs being saved up for (the plan's set-asides);
  - a credit card: what's owed waits in the pot that pays it off (the Flex pot always matches the Flex balance);
  - saving this pay period that hasn't gone yet waits in the main account; the buffer and anything owed to your partner too;
  - pay-sized money in, days before payday, that hasn't been said to be the pay (Home asks): next month's, not spare.
  Money due in before payday that isn't pay (a partner's share, regular money from family) covers what goes out after it
  lands, never before: an account needs the most it has to have paid out by any one day, less what's come in by then.
  A pot whose money is kept in another until a few days before each bill (`hold.<pot>`) needs that few days' bills; the
  pot keeping the money needs the rest, and the two are judged together.
- **The moves**: one per account, through the main account (pots can't pay each other), money into it first. A spending
  pot (or a card's pot) holding more than it needs gives the rest back; a short one is filled; if the main account can't
  cover everything, the fallback pot does (from £5 short), and anything still missing is said (`short`). Whatever the
  main account has after all that is `spare`; with spare-money rules set to "as soon as it's spare", it's moved to
  savings (from £5). Differences under £1 aren't moves.
- Nothing is ticked. With a bank feed, "Done in my bank" asks the bank for a read and the moves go when it shows them;
  without one, the moves are saved as moves (key `check:<date>:<from>:<to>`), so the balances follow.
- The To do email lists the pot check's moves (and money to pay back or settle up), so the email and Home agree.
- **Screens** (`now.js`): Home (where you stand, the pots as a shelf of jars filled to what's in them with a line at what
  they need, the moves, what needs you, left to spend, can I afford it, you and your partner, the weekly check-in), Pots
  (each pot against what it needs, with the reasons), Plan (next payday, goals, bills in the next two weeks, the year
  ahead), Shops (which budget each shop's payments go to). The old layout is one switch away in More (`budgie.classic` on
  the phone); the UI suites written for it run against it (`test/classic.js`).
- **Look**: night royal blue, lime for enough, magenta for short (the app icons' colours); Atkinson Hyperlegible Next for
  reading and Bricolage Grotesque for figures and headings; easy read keeps Lexend and full dates.

## Budgie 2.1: a shorter Home, More in groups, any colour

- Home answers three things and stops: where you stand (a tinted card, with payday and spare side by side), the moves,
  what's left to spend (with "Can I afford something?" as a sheet) and the pots. The next two weeks moved to Plan
  (money in and out, partner shares and repayments too); what's owed between you is on the partner tab.
- More is five groups of plain rows (Day to day, Saving and goals, Before you buy, Check-ups, Budgie), each with a
  coloured icon, plus the older screens. now.js builds it whole; nothing else appends to it.
- Themes: 14 looks (8 new: Cherries, Arc reactor, Brick by brick, Night studio, Cherry blossom, Pine forest, Seaside,
  Paper and ink). Colours: 16 ready-made plus any colour picked by hand, stored as #RRGGBB in theme.colour.
  `fromColour` in themes.js builds the whole palette from one colour (backgrounds and lines take a hint of its hue),
  nudges every text colour to 4.6:1, and swaps "short" or "enough" to a different hue when the theme colour is close.
  test/polish.test.js checks contrast for every theme, every named colour and 92 picked colours, light and dark.
