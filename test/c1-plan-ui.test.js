// A repayment that's been part-paid: both phones' Plan list only the rest still to come, so they agree with each other
// and with the pot check. Made-up household only (test/server.js).
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    const open = async (who) => {
      const ctx = await browser.newContext({viewport: {width: 390, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage();
      await p.clock.setFixedTime(new Date("2026-12-20T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      return {ctx, p};
    };
    // Sophie pays £50 of the £200 due on 28 December early
    const s = await open("sophie");
    await s.p.evaluate(() => BudgieApp.put("settlements", {id: "set-c1-part", date: "2026-12-20", from: "sophie", to: "ethan", amount: 50, loan: "sofa", note: "Sofa"}, true));
    await s.p.waitForFunction(() => !BudgieApp.S.syncing && !BudgieApp.S.data.queue.length, null, {timeout: 10000}).catch(() => {});
    await tap(s.p, "tab", "plan"); await s.p.waitForTimeout(200);
    const sPlan = await s.p.locator("#main").innerText();
    const sWeeks = sPlan.split("The next two weeks")[1] || "", sRow = (sWeeks.match(/Pay Ethan back: Sofa[^\n]*\n[^\n]*\n?[^\n]*/) || [""])[0];
    ok("Sophie's Plan: the rest of the repayment, £150.00, not the whole £200.00", /−£150\.00/.test(sRow) && !/−£200\.00/.test(sRow), sRow);
    // (the check-in's week ahead says the same, once the 28th is within the week)
    await s.p.clock.setFixedTime(new Date("2026-12-24T12:00:00Z")); await tap(s.p, "go", "checkin"); await s.p.waitForTimeout(200);
    const ci = await s.p.locator("#main").innerText();
    ok("Sophie's check-in: the week ahead has the rest, £150.00", /Pay Ethan back: Sofa\s+\S+\s+£150\.00/.test(ci) && !/Pay Ethan back: Sofa\s+\S+\s+£200\.00/.test(ci), ci.slice(0, 600));
    await s.ctx.close();
    const e = await open("ethan");
    await tap(e.p, "tab", "plan"); await e.p.waitForTimeout(200);
    const ePlan = await e.p.locator("#main").innerText();
    const eRow = ((ePlan.split("The next two weeks")[1] || "").match(/Sophie pays you back: Sofa[^\n]*\n[^\n]*\n?[^\n]*/) || [""])[0];
    ok("Ethan's Plan: the same £150.00 coming in", /\+£150\.00/.test(eRow), eRow);
    await e.ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
