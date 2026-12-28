// Two phones: the last repayment of an IOU comes in more than what was left (made-up: £250 for the last £200). Both
// partner tabs say there's money to give back, as Needs you does, never "Nothing owed either way", and Money owed says
// what happened without blaming a refund. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const idle = p => p.waitForFunction(() => !BudgieApp.S.syncing && !(BudgieApp.S.data.queue || []).length, null, {timeout: 15000}).catch(() => {});
(async () => {
  const browser = await chromium.launch();
  try {
    const open = async (who, easy) => {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate((on) => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, easy);
      return {ctx, p, errors};
    };
    const E = await open("ethan", false), S = await open("sophie", true), e = E.p, s = S.p;
    // Sophie pays the £600 Sofa IOU off with £650 (two repayments, the second £50 over what's left)
    await s.evaluate(() => {
      const l = Budgie.loans(BudgieApp.db(), "sophie", "2026-12-28").find(x => x.id === "sofa"), r = l.plan.filter(x => !x.paid);
      BudgieApp.put("settlements", {id: "set-t1", date: "2026-12-28", from: "sophie", to: "ethan", amount: 400, loan: "sofa", key: r[0].key, note: "Sofa"}, true);
      BudgieApp.put("settlements", {id: "set-t2", date: "2026-12-28", from: "sophie", to: "ethan", amount: 250, loan: "sofa", key: r[1].key, note: "Sofa"}, true);
    });
    await idle(s); await e.evaluate(() => BudgieApp.sync(false)); await idle(e);
    for (const [p, who] of [[e, "ethan"], [s, "sophie"]]) {
      const left = await p.evaluate(() => Budgie.loans(BudgieApp.db(), BudgieApp.S.data.me, "2026-12-28").find(x => x.id === "sofa").left);
      ok(who + ": the IOU is £50 overpaid (so the test means something)", Math.abs(left + 50) < 0.005, left);
      await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(250);
      const home = await p.locator("#main").innerText();
      await p.evaluate(() => BudgieApp.go("partner")); await p.waitForTimeout(250);
      const tab = await p.locator("#main").innerText(), between = (tab.split("Between you two")[1] || "").slice(0, 300);
      ok(who + ": Between you two doesn't say nothing is owed either way", !/Nothing owed either way/.test(between), between);
      if (who === "ethan") {
        ok("ethan: Needs you asks him to give it back", /Give £50\.00 back to Sophie/.test(home), home.slice(-300));
        ok("ethan: the Sophie tab says the same", /Nothing owed on shared bills and payments\nGive £50\.00 back to Sophie\nSofa was paid back £50\.00 over\./.test(between), between);
      } else {
        ok("sophie: Needs you says Ethan gives it back", /Ethan gives you £50\.00 back/.test(home), home.slice(-300));
        ok("sophie: the Ethan tab says the same", /Nothing owed on shared bills and payments\nEthan gives you £50\.00 back\nSofa was paid back £50\.00 over\./.test(between), between);
      }
      await p.evaluate(() => BudgieApp.go("debts")); await p.waitForTimeout(250);
      const debts = await p.locator("#main").innerText();
      ok(who + ": Money owed says it was paid back over, not that a refund did it", /It was paid back £50\.00 more than it was for\./.test(debts) && !/refund or correction/.test(debts), debts.slice(0, 300));
    }
    ok("no errors", E.errors.length + S.errors.length === 0, E.errors.concat(S.errors));
    await E.ctx.close(); await S.ctx.close();
  } finally { await browser.close(); }
  console.log("r4s4-overpaid-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
