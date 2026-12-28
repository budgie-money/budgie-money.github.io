// Two phones: Ethan shares his bills one by one with Sophie, and owes Dad for the car (a loan from someone outside
// Budgie). The repayment to Dad is never one of the bills Sophie's phone gets or shows; his other bills still are.
// Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const idle = p => p.waitForFunction(() => !BudgieApp.S.syncing && !(BudgieApp.S.data.queue || []).length, null, {timeout: 15000}).catch(() => {});
(async () => {
  const browser = await chromium.launch();
  try {
    const open = async (who, easy) => {
      const ctx = await browser.newContext({viewport: {width: 390, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate((on) => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, easy);
      return {ctx, p, errors};
    };
    const E = await open("ethan", false), S = await open("sophie", true), e = E.p, s = S.p;
    // Ethan: share his bills one by one, then the car loan from Dad
    await e.evaluate(() => BudgieApp.go("sharing")); await e.waitForTimeout(200);
    const box = e.locator('[data-c="share"][data-v="bills"]'); if (!(await box.isChecked())) await box.click(); await e.waitForTimeout(200);
    await e.evaluate(() => BudgieApp.go("debts")); await e.waitForTimeout(200); await e.click('[data-a="new"][data-v="loans"]'); await e.waitForTimeout(200);
    await e.fill('[data-f="name"]', "Car"); await e.fill('[data-f="amount"]', "3600"); await e.selectOption('[data-f="direction"]', "else"); await e.waitForTimeout(200);
    await e.fill('[data-f="lenderName"]', "Dad"); await e.fill('[data-f="repay"]', "300"); await e.fill('[data-f="repayFrom"]', "2027-01-15"); await e.fill('[data-f="repayDay"]', "15"); await e.fill('[data-f="date"]', "2026-12-20");
    await e.click('[data-a="editsave"]'); await e.waitForTimeout(400); await idle(e);
    const mine = await e.evaluate(() => Budgie.summary(BudgieApp.db(), "ethan", "2026-12-28").billDetails.map(l => l.name));
    ok("Ethan's own plan has the repayment this pay month (so the test means something)", await e.evaluate(() => Budgie.today(BudgieApp.db(), "ethan", "2026-12-28").plan.lines.some(l => l.loan && /Dad/.test(l.name))));
    // Sophie: a fresh sync brings Ethan's summary
    await s.evaluate(() => BudgieApp.sync(true)); await idle(s); await s.evaluate(() => BudgieApp.go("partner")); await s.waitForTimeout(300);
    const sm = await s.evaluate(() => BudgieApp.S.data.summary || {});
    ok("Sophie's phone gets Ethan's bills one by one", Array.isArray(sm.billDetails) && sm.billDetails.some(l => l.name === "Rent") && sm.billDetails.some(l => l.name === "Phone"), sm.billDetails);
    ok("...but never the repayment to Dad", !JSON.stringify(sm).includes("Dad"), (sm.billDetails || []).map(l => l.name));
    await s.evaluate(() => document.querySelectorAll("#main details").forEach(d => d.open = true)); await s.waitForTimeout(100);
    const tab = await s.locator("#main").innerText();
    ok("the Ethan tab's bill breakdown lists his bills", /Bill breakdown/.test(tab) && /Rent/.test(tab), tab.slice(0, 600));
    ok("the Ethan tab never says Dad or the car loan", !/Dad|Car\b|3,600/.test(tab), tab.match(/.{0,80}(Dad|Car\b|3,600).{0,80}/s));
    ok("Ethan's own summary of himself leaves it out too (it's what the partner gets)", !mine.some(n => /Dad/.test(n)) && mine.includes("Rent"), mine);
    ok("no errors", E.errors.length + S.errors.length === 0, E.errors.concat(S.errors));
    await E.ctx.close(); await S.ctx.close();
  } finally { await browser.close(); }
  console.log("r4s4-outbills-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
