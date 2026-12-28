// Going over in one area with no Unplanned budget, while "whatever is left" (Fun) has plenty: Fun covers it, as Unplanned
// would, and Home says so ("Food went £100.00 over, and Fun covered it."). Before, Home said "£100.00 short before payday",
// in red, with "There's nothing in Savings Space to cover it", while Fun still had £2,185 to spend (round 5 sweep 4: in a
// made-up year, Sophie's Home said that whenever Christmas gifts or a big shop went over). Made-up household only (the
// fixture's Sophie, her balances checked on 27 December, and a £400 shop against her £300 Food).
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  await fetch(new URL(links.sophie).origin + "/clock?d=2026-12-30");
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
    await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => {
      [["s-main", 2650], ["s-rent", 640], ["s-savings", 0]].forEach((x, i) => BudgieApp.put("valuations", {id: "r5cv" + i, account: x[0], date: "2026-12-27", amount: x[1]}, true));
      BudgieApp.put("transactions", {id: "r5-bigshop", date: "2026-12-29", person: "sophie", amount: 400, budget: "s-food", account: "s-main", note: "Big shop"}, true);
      document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today");
    });
    await p.evaluate(() => BudgieApp.sync()); await p.waitForFunction(() => !BudgieApp.S.syncing); await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(250);
    const st = await p.evaluate(() => {
      const txt = el => el ? el.innerText.trim() : "", pc = Budgie.potCheck(BudgieApp.db(), "sophie", "2026-12-30");
      return {short: pc.short, head: txt(document.querySelector(".n-status h2")), sub: txt(document.querySelector(".n-status p")),
        areas: [...document.querySelectorAll(".n-ar")].map(x => txt(x.querySelector(".k")) + ": " + txt(x.querySelector(".v")) + " (" + txt(x.querySelector(".s")) + ")"),
        left: txt([...document.querySelectorAll(".n-status .n-fact")].find(f => /Left to spend/.test(f.innerText)).querySelector("b"))};
    });
    ok("not short", !(st.short > 0.004) && !/short/.test(st.head), st);
    ok("Home says Food went over and Fun covered it", st.head === "You're OK" && /^Food went £100\.00 over, and Fun covered it\./.test(st.sub), st);
    ok("Food's line says Fun covered it", st.areas.some(a => /^Food: £0\.00 \(£100\.00 over, Fun covered it\)$/.test(a)), st.areas);
    ok("Fun's line says it covered another area", st.areas.some(a => /^Fun: £2,185\.00 \(£100\.00 used to cover other areas/.test(a)), st.areas);
    ok("Left to spend is Fun's", st.left === "£2,185.00", st);
    // (the partner tab on Ethan's phone says the same)
    const e = await (await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"})).newPage();
    await e.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
    await e.goto(links.ethan); await e.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    const sm = await e.evaluate(() => BudgieApp.S.data.summary || {});
    ok("Ethan's Sophie tab: the same Left to spend", Math.abs((sm.leftToSpend || 0) - 2185) < 0.006, {left: sm.leftToSpend});
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log("r5s4-cover-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
