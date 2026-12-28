// Money spent from Main that its pot can give back, when Main has everything it needs without it, is only tidying up:
// Home doesn't ask for it ("1 move to make in your bank" after every food shop, most days of the month), Pots says
// it can go back when you like, and the weekly check-in lists it with the rest. When Main does need it, or another
// move is needed, Home asks only for what's needed, and "I've done it" saves only what it showed.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const D = "2026-12-04";
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date(D + "T09:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    // balances checked today (by hand: no bank), the food pot £20 more than Food has left, Main with plenty
    const set = (extra) => p.evaluate(([D, extra]) => {
      const a = BudgieApp, d = a.db(), per = Budgie.periodAt(d, "ethan", D), st = Budgie.budgetState(d, "ethan", per);
      const food = st["e-food-b"].left, fuel = st["e-fuel"].left, v = {"e-main": extra.main !== undefined ? extra.main : 5000, "e-bills": 2000, "e-food": food + 20, "e-car": fuel + (extra.car || 0), "e-emergency": 400};
      Object.keys(v).forEach((acc, i) => a.put("valuations", {id: "v-tidy-" + acc, account: acc, date: D, amount: Math.round(v[acc] * 100) / 100}, true));
      // (this month's Lifetime ISA money has gone already)
      a.put("moves", {id: "mv-tidy-lisa", date: per.start, person: "ethan", from: "e-main", to: "e-lisa", amount: 300, key: "pay:" + per.start + ":e-lisa"}, true);
      a.go("today"); return Budgie.potCheck(a.db(), "ethan", D);
    }, [D, extra || {}]);
    let pc = await set();
    ok("(the engine: one tidy give-back, nothing else)", pc.moves.length === 1 && pc.moves[0].tidy && pc.moves[0].from === "e-food", pc.moves);
    let home = await p.evaluate(() => document.querySelector("#main").innerText);
    ok("Home doesn't ask for a move", !/move to make|moves to make/.test(home) && !(await p.$(".n-jobs")), home.slice(0, 400));
    ok("Home says every bill is covered, with no move to make first", /Every bill until payday is covered\./.test(home) && !/once you make/.test(home), home.slice(0, 300));
    await p.evaluate(() => BudgieApp.go("pots"));
    const pots = await p.evaluate(() => document.querySelector("#main").innerText);
    ok("Pots: it can go back to Main, with no 'Moves to make'", /Can go back to Main\s*£20\.00/.test(pots) && !/Moves to make/.test(pots), pots.slice(0, 400));
    await p.click("[data-a=nMoves][data-v=all]"); await p.waitForTimeout(300);
    const sheet = await p.evaluate(() => document.querySelector("#sheets").innerText);
    ok("its sheet: Food to Main, back when you like", /Food\s*to\s*Main\s*£20\.00/.test(sheet) && /It can go back when you like/.test(sheet), sheet);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click())); await p.waitForTimeout(300);
    await p.evaluate(() => BudgieApp.go("checkin"));
    const ci = await p.evaluate(() => document.querySelector("#main").innerText);
    ok("the weekly check-in lists it", /Make one move/.test(ci) && /Food to Main\s*£20\.00/.test(ci), ci.slice(0, 400));
    // two tidy ones: the order they're made in doesn't matter, so it isn't said
    pc = await set({car: 15});
    ok("(two tidy give-backs)", pc.moves.length === 2 && pc.moves.every(m => m.tidy), pc.moves);
    await p.evaluate(() => BudgieApp.go("pots")); await p.click("[data-a=nMoves][data-v=all]"); await p.waitForTimeout(300);
    const two = await p.evaluate(() => document.querySelector("#sheets").innerText);
    ok("two tidy ones: both listed, and the order isn't said to matter", /Food\s*to\s*Main/.test(two) && /Car\s*to\s*Main/.test(two) && !/In this order/.test(two), two);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click())); await p.waitForTimeout(300);
    // Main needs it: then it's a move to make
    pc = await set({main: 0});
    home = await p.evaluate(() => document.querySelector("#main").innerText);
    ok("(Main can't cover everything without it)", pc.moves.some(m => m.from === "e-food" && !m.tidy), pc.moves);
    ok("Home asks for it when Main needs it", /1 move to make in your bank/.test(home) || /moves to make in your bank/.test(home), home.slice(0, 500));
    // a move that's needed (the car pot £30 short) and the tidy one: Home asks for the one, and saves only that one
    pc = await set({car: -30});
    ok("(a needed move and a tidy one)", pc.moves.filter(m => !m.tidy).length === 1 && pc.moves.filter(m => m.tidy).length === 1, pc.moves);
    home = await p.evaluate(() => document.querySelector("#main").innerText);
    ok("Home: one move, the one that's needed", /1 move to make in your bank/.test(home) && /once you make the move\./.test(home), home.slice(0, 500));
    await p.click(".n-jobs"); await p.waitForTimeout(300);
    const s2 = await p.evaluate(() => document.querySelector("#sheets").innerText);
    ok("its sheet has only the car move", /Main\s*to\s*Car\s*£30\.00/.test(s2) && !/Food\s*to\s*Main/.test(s2), s2);
    const before = await p.evaluate(() => BudgieApp.db().moves.length);
    await p.click("#sheets [data-a=nMovesDone]"); await p.waitForTimeout(400);
    const saved = await p.evaluate((n) => BudgieApp.db().moves.slice(n).map(m => [m.from, m.to, m.amount]), before);
    ok("I've done it saves the move it showed, not the tidy one", saved.length === 1 && saved[0][0] === "e-main" && saved[0][1] === "e-car" && Math.abs(saved[0][2] - 30) < 0.01, saved);
    ok("buttons fit", await p.evaluate(() => [...document.querySelectorAll("#main .btn, #sheets .btn")].every(b => b.scrollWidth <= b.clientWidth)));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
