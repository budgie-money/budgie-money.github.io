// An IOU paid back each month needs its first repayment: saving one without it says so, instead of planning nothing and
// showing "On track" for ever. With it, the plan ends with the smaller last payment. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 320, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    await tap(p, "go", "debts"); await tap(p, "new", "loans"); await p.waitForTimeout(150);
    await p.fill("#main [data-f=name]", "Made-up laptop");
    await tap(p, "itemnew"); await p.fill("#liName", "Laptop"); await p.locator("#sheets button", {hasText: "Custom"}).click(); await p.fill("#liShare", "250"); await p.locator("#sheets button", {hasText: "Save item"}).click();
    await p.fill("#main [data-f=repay]", "60");
    await p.locator("#main button", {hasText: /^Save$/}).click(); await p.waitForTimeout(200);
    const saved = await p.evaluate(() => BudgieApp.db().loans.filter(l => l.name === "Made-up laptop").length);
    ok("without a first repayment it isn't saved", saved === 0, saved);
    ok("and Budgie says what's missing", /first repayment/i.test(await p.locator("#toast").innerText()), await p.locator("#toast").innerText());
    await p.evaluate(() => { const el = document.querySelector("#main [data-f=repayFrom]"); el.value = "2026-12-28"; el.dispatchEvent(new Event("change", {bubbles: true})); });
    await p.locator("#main button", {hasText: /^Save$/}).click(); await p.waitForTimeout(250);
    const plan = await p.evaluate(() => { const d = BudgieApp.db(), l = window.Budgie.loans(d, "ethan", "2026-12-10").filter(x => x.name === "Made-up laptop")[0]; return l ? l.plan.map(r => r.date + ":" + r.amount) : null; });
    ok("with it, the plan is four of £60 and a last £10", JSON.stringify(plan) === JSON.stringify(["2026-12-28:60", "2027-01-28:60", "2027-02-28:60", "2027-03-28:60", "2027-04-28:10"]), plan);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
