// Two phones: Sophie (whose fun is "whatever is left") pays for a shared shop, half each, so Ethan owes her half. Until
// he pays it back her Main is that much short, and Home says so: the short line says Ethan owes her the money and that
// paying it back covers it, not only that there's nothing in savings. The same after an IOU repayment paid over.
// Ethan's tab and her Home agree on what's left to spend. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const idle = p => p.waitForFunction(() => !BudgieApp.S.syncing && !(BudgieApp.S.data.queue || []).length, null, {timeout: 15000}).catch(() => {});
(async () => {
  const browser = await chromium.launch();
  try {
    const open = async (who, day, easy) => {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date(day + "T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate((on) => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, easy);
      return {ctx, p, errors};
    };
    const home = async (p) => { await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(250); return p.locator("#main").innerText(); };
    // 2 January (her pay month's money all planned, so a payment for Ethan leaves Main short until he pays it back)
    const S = await open("sophie", "2027-01-02", true), s = S.p;
    ok("not short to start with (so the test means something)", !/short before payday/.test(await home(s)));
    // she logs a £24 shop, half each, in the app
    await s.evaluate(() => { BudgieApp.S.ui.add = {mode: "spend"}; BudgieApp.go("add"); }); await s.waitForTimeout(200);
    await s.fill("#addAmt", "24"); await s.click('.budtile:has-text("Food")'); await s.waitForTimeout(150);
    if (!(await s.evaluate(() => !!BudgieApp.S.ui.add.split))) { await s.click('[data-a="addsplit2"]'); await s.waitForTimeout(150); if (await s.locator('#sheets [data-a="addsplit3"]').count()) await s.click('#sheets [data-a="addsplit3"][data-v="half"]'); await s.waitForTimeout(150); }
    await s.click('[data-a="addsave"]'); await s.waitForTimeout(300); await idle(s);
    let h = await home(s);
    ok("Sophie: £12.00 short before payday", /^£12\.00 short before payday/.test(h), h.slice(0, 200));
    ok("Sophie: the short line says Ethan owes her £12.00 and paying it back covers it", /Ethan owes you £12\.00\. When Ethan pays it back, that covers it\./.test(h), h.slice(0, 300));
    ok("Sophie: it doesn't also say savings can't cover it", !/nothing in Savings Space/.test(h.split("Payday")[0]), h.slice(0, 300));
    const her = (h.match(/Left to spend\n(£[\d,.]+)/) || [])[1];
    // Ethan's phone agrees: Sophie's left to spend, and what he owes
    const E = await open("ethan", "2027-01-02", false), e = E.p;
    await e.evaluate(() => BudgieApp.go("partner")); await e.waitForTimeout(250);
    const tab = await e.locator("#main").innerText();
    // (what Ethan's tab is sent for her is the engine's summary of her, for the server's day: worked out here for this day)
    const sum = await s.evaluate(() => Budgie.money(Budgie.summary(BudgieApp.db(), "sophie", "2027-01-02").leftToSpend));
    ok("what Ethan's Sophie tab is sent is her Home's left to spend", her && sum === her, [her, sum]);
    ok("Ethan's Sophie tab: he owes her £12.00", /You owe Sophie £12\.00/.test(tab), tab.slice(tab.indexOf("Between"), tab.indexOf("Between") + 120));
    // he pays her back: she's not short any more
    await e.click('#main [data-a="settle"]'); await e.waitForTimeout(200); await e.click('#sheets [data-a="settle2"]'); await e.waitForTimeout(300); await idle(e);
    await s.evaluate(() => BudgieApp.sync(false)); await idle(s);
    h = await home(s);
    ok("Sophie, once Ethan has paid her back: not short", !/short before payday/.test(h), h.slice(0, 200));
    // an IOU repayment paid £30 over: short by that, and Ethan gives it back
    await s.evaluate(() => { const l = Budgie.loans(BudgieApp.db(), "sophie", "2027-01-02").find(x => x.id === "sofa"), r = l.plan.filter(x => !x.paid); BudgieApp.put("settlements", {id: "set-o1", date: "2027-01-02", from: "sophie", to: "ethan", amount: 630, loan: "sofa", key: r[0].key, note: "Sofa"}, true); });
    await idle(s); h = await home(s);
    ok("Sophie, IOU paid £30 over: the short line says Ethan owes her £30.00", /Ethan owes you £30\.00\. When Ethan pays it back, that covers (it|£30\.00 of it)\./.test(h), h.slice(0, 300));
    ok("no errors", E.errors.length + S.errors.length === 0, E.errors.concat(S.errors));
    await E.ctx.close(); await S.ctx.close();
  } finally { await browser.close(); }
  console.log("r4s4-shortowed-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
