// Run with: node test/c4-needs.test.js
// Needs you is one list, the engine's (Budgie.needsYou), shared by Home and the Sunday email, so the email says every line
// Home's Needs you has, and "a bit fast" as Home's headline does. Before, the email listed only the moves and an unmatched
// bank pot: a bill that was due and hasn't gone, an ISA's value to update, an IOU paid back over and the sheet to put right
// were on Home only, and the email never said an area was going fast (round 4 sweep 5). Made-up household only.
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js"), B = require("../engine.js");
const vm = require("vm"), fs = require("fs"), path = require("path");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 700) : ""); };
const day = "2027-01-10";   // a Sunday
const fx = fixture(), db0 = (B.byBalance(true), B.load(fixture(), day));
// the bank read Ethan's bills pot on Friday 8 January and the flat bills (1 January) and phone (5 January) hadn't gone
fx.valuations.push({id: "bk-bills", account: "e-bills", date: "2027-01-08", amount: B.balances(db0, "2027-01-04")["e-bills"]});
// Sophie paid back £650 of the £600 Sofa
fx.settlements.push({id: "over1", date: "2026-12-29", from: "sophie", to: "ethan", amount: 650, loan: "sofa", note: "Sofa"});
// Fun going fast: £15 every day since payday
for (let i = 0; i < 15; i++) fx.transactions.push({id: "fz" + i, date: B.addDays("2026-12-25", i), person: "ethan", amount: 15, budget: "e-fun", account: "e-main", note: "Shop " + i});

// the engine's list
{
  const db = B.load(fx, day), list = B.needsYou(db, "ethan", day, {banked: true, sheet: 2, unplaced: 1, loose: [{name: "Holiday", balance: 120.5}]});
  const kinds = list.map(x => x.kind);
  ok("engine: every kind, in Home's order", JSON.stringify(kinds) === JSON.stringify(["unplaced", "update", "late", "late", "loose", "sheet", "iouBack"]), kinds);
  ok("engine: a late bill says when it was due and what the bank shows", list.some(x => x.kind === "late" && x.text === "Phone (£20.00) was due Tue 5 Jan and your bank hasn't shown it. Still to pay?" && x.short === "Phone was due Tue 5 Jan and your bank hasn't shown it. Still to pay?" && x.amount === 20), list.filter(x => x.kind === "late"));
  ok("engine: without a bank, it isn't marked as paid", B.needsYou(db, "ethan", day, {banked: false}).some(x => /Phone \(£20\.00\) was due .* and it isn't marked as paid\./.test(x.text)));
  ok("engine: the IOU paid back over", list.some(x => x.kind === "iouBack" && x.text === "Give £50.00 back to Sophie: Sofa was paid back £50.00 over" && x.item === "sofa"), list.filter(x => x.kind === "iouBack"));
  ok("engine: Sophie's side of it", B.needsYou(db, "sophie", day, {}).some(x => x.kind === "iouBack" && x.text === "Ethan gives you £50.00 back: Sofa was paid back £50.00 over"));
  ok("engine: Show and tell has no guesses, bank or sheet lines", !B.needsYou(db, "ethan", day, {demo: true, sheet: 1, loose: [{name: "Holiday", balance: 5}]}).some(x => /^(guessed|update|loose|sheet)$/.test(x.kind)));
  ok("engine: dates and amounts are written as asked (Easy read, hidden amounts)", B.needsYou(db, "ethan", day, {banked: true, money: () => "£••••", day: d => "DAY " + d}).some(x => x.text === "Phone (£••••) was due DAY 2027-01-05 and your bank hasn't shown it. Still to pay?"));
}

// the Sunday email lists every line
const env = makeEnv(), c = env.ctx;
vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/BankFeeds.gs"), "utf8"), c, {filename: "BankFeeds.gs"});
c.setup();
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
// (a payment's row pasted in twice, with the same id: the sheet has one thing to put right)
{ const sh = env.sheets.transactions, head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], r = fx.transactions.find(x => x.id === "fz0"); sh.appendRow(head.map(h => h === "amount" ? 99 : r[h] === undefined ? "" : r[h])); }
c.CACHE_ = {}; c.setup();
vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/Extras.gs"), "utf8"), c, {filename: "Extras.gs"});
c.exTodayIso_ = () => day;
const sunday = (who, easy) => { c.CACHE_ = {}; return c.exSundayModel_(c.exViewOf_(who, day), who, day, !!easy); };
for (const easy of [false, true]) {
  const m = sunday("ethan", easy), sec = m.sections.find(x => x.title === "Things to do"), labels = sec.rows.map(r => r.label), tag = easy ? " (Easy read)" : "";
  c.CACHE_ = {}; const v = c.exViewOf_("ethan", day), pc = B.potCheck(v, "ethan", day);
  const want = B.needsYou(v, "ethan", day, {money: B.money, day: d => c.exDate_(d, easy), banked: c.exBanked_(pc), sheet: c.sheetIssues_("ethan").length, pc}).filter(x => x.kind !== "unplaced");
  ok("email" + tag + ": the sheet has one thing to put right", c.sheetIssues_("ethan").length === 1, c.sheetIssues_("ethan"));
  ok("email" + tag + ": Needs you has the late bills, the ISAs, the sheet and the IOU", ["update", "late", "sheet", "iouBack"].every(k => want.some(x => x.kind === k)), want.map(x => x.kind));
  want.forEach(x => ok("email" + tag + ": lists \"" + x.short + "\"", labels.indexOf(x.short) >= 0, labels));
  const late = sec.rows.find(r => /^Phone was due/.test(r.label));
  ok("email" + tag + ": a late bill has its amount beside it", !!late && late.value === "£20.00", late);
  ok("email" + tag + ": a late bill's day is written as Home writes it" + (easy ? " (in full)" : ""), !!late && (easy ? /due Tuesday 5 January and/ : /due Tue 5 Jan and/).test(late.label), late);
  ok("email" + tag + ": the count is what's listed", m.preheader.includes(sec.rows.length + " things to do"), [m.preheader, sec.rows.length]);
  ok("email" + tag + ": says where they are on Home", /under Needs you on Home\./.test(sec.note), sec.note);
  ok("email" + tag + ": says Fun is going a bit fast, and what keeps it on track", /Fun is going a bit fast\. About £[\d.,]+ a day from now keeps it on track\./.test(m.hero.note), m.hero.note);
  const T = B.today(v, "ethan", day), fun = T.tiles.find(x => x.id === "e-fun"), rate = B.money(Math.max(0, fun.planLeft !== undefined && pc && !pc.waiting && !(pc.short > 0.004) ? fun.planLeft : fun.left) / Math.max(1, B.diff(day, T.nextPay)));
  ok("email" + tag + ": the rate is Home's (what's left over the days to payday)", m.hero.note.indexOf("About " + rate + " a day") >= 0, [m.hero.note, rate]);
}
// (Sophie's email: her side of the IOU, and nothing of Ethan's)
{ const m = sunday("sophie", true), labels = m.sections.find(x => x.title === "Things to do").rows.map(r => r.label);
  ok("Sophie's email: Ethan gives her the £50 back", labels.indexOf("Ethan gives you £50.00 back: Sofa was paid back £50.00 over") >= 0, labels);
  ok("Sophie's email: none of Ethan's lines", !labels.some(l => /Phone|Household bills|Lifetime ISA|Google Sheet/.test(l)), labels); }

// Short because your partner owes you: the email says so, as Home's short line does (round 4 sweep 4's line was Home's
// only), from the same figure (Budgie.owedBack)
{
  const fx2 = fixture(), day2 = "2027-01-03";
  fx2.transactions.push({id: "owe24", date: "2027-01-02", person: "sophie", amount: 24, note: "Shop", budget: "s-food", account: "s-main", split: "half"});
  const env2 = makeEnv(), c2 = env2.ctx; c2.setup();
  Object.keys(fx2).forEach(t => { const sh = env2.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx2[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
  c2.CACHE_ = {}; c2.setup();
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/Extras.gs"), "utf8"), c2, {filename: "Extras.gs"}); c2.exTodayIso_ = () => day2;
  c2.CACHE_ = {}; const v = c2.exViewOf_("sophie", day2), pc = B.potCheck(v, "sophie", day2), back = B.owedBack(v, "sophie", day2);
  ok("owed back: the made-up day is short, and Ethan owes Sophie £12", pc.short > 0.004 && back === 12, [pc.short, back]);
  for (const easy of [false, true]) {
    c2.CACHE_ = {}; const m = c2.exSundayModel_(c2.exViewOf_("sophie", day2), "sophie", day2, easy);
    ok("owed back" + (easy ? " (Easy read)" : "") + ": the email says Ethan owes her £12.00 and that paying it back covers " + (back >= pc.short - 0.004 ? "it" : "part of it"),
      m.hero.note.indexOf(B.money(pc.short) + " short before payday. Ethan owes you £12.00. When Ethan pays it back, that covers " + (back >= pc.short - 0.004 ? "it." : "£12.00 of it.")) >= 0, m.hero.note);
  }
  // (and not when nothing's owed)
  c2.CACHE_ = {}; const none = c2.exSundayModel_(c2.exViewOf_("ethan", day2), "ethan", day2, false);
  ok("owed back: Ethan's email never says Sophie owes him for this", !/owes you/.test(none.hero.note), none.hero.note);
}

console.log(fails ? "c4-needs: " + fails + " failed, " + passes + " passed" : "c4-needs: All " + passes + " passed");
process.exit(fails ? 1 : 0);
