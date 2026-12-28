// Two phones, settling up: the sheet says what it settles (shared bills and payments) and that the IOU stays as it is;
// and the amount saved is the one the sheet asked about, even when a sync brings Ethan's newer split shop while the
// sheet is open, so both phones then agree on what's still owed. Made-up household only.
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
    const logSplit = async (p, amount, note) => {
      await p.evaluate(() => { BudgieApp.S.ui.add = {mode: "spend"}; BudgieApp.go("add"); }); await p.waitForTimeout(200);
      await p.fill("#addAmt", String(amount)); await p.click('.budtile:has-text("Food")'); await p.waitForTimeout(150);
      if (!(await p.evaluate(() => !!BudgieApp.S.ui.add.split))) { await p.click('[data-a="addsplit2"]'); await p.waitForTimeout(150); if (await p.locator('#sheets [data-a="addsplit3"]').count()) await p.click('#sheets [data-a="addsplit3"][data-v="half"]'); await p.waitForTimeout(150); }
      await p.click('[data-a="addnotepick"]'); await p.waitForTimeout(150); await p.fill("#addNoteIn", note); await p.click('[data-a="addnote2"]'); await p.waitForTimeout(150);
      await p.click('[data-a="addsave"]'); await p.waitForTimeout(300); await idle(p);
    };
    const E = await open("ethan", false), S = await open("sophie", true), e = E.p, s = S.p;
    await logSplit(e, 80, "Big shop");
    await s.evaluate(() => BudgieApp.sync(false)); await idle(s); await s.evaluate(() => BudgieApp.go("partner")); await s.waitForTimeout(250);
    await s.click('#main [data-a="settle"]'); await s.waitForTimeout(250);
    const sheet = await s.locator("#sheets").innerText();
    ok("the sheet asks about the £40.00", /You've paid Ethan £40\.00\?/.test(sheet), sheet);
    ok("the sheet says it's shared bills and payments it settles, and the Sofa IOU doesn't change", /It sets what you owe each other for shared bills and payments back to nothing\. What’s left to pay back for Sofa doesn’t change\./.test(sheet), sheet);
    // Ethan logs another £10 shop meanwhile; Sophie's phone syncs with the sheet still open
    await logSplit(e, 10, "Milk");
    await s.evaluate(() => BudgieApp.sync(false)); await idle(s);
    ok("Sophie's phone now has both shops (£45 owed)", await s.evaluate(() => Budgie.between(BudgieApp.db(), "sophie", "2026-12-28").iOwe) === 45);
    await s.click('#sheets [data-a="settle2"]'); await s.waitForTimeout(300); await idle(s);
    const saved = await s.evaluate(() => BudgieApp.db().settlements.filter(x => /^split:/.test(x.key || "")).map(x => x.amount));
    ok("the settling up saved is the £40.00 she was asked about", saved.length === 1 && +saved[0] === 40, saved);
    await e.evaluate(() => BudgieApp.sync(false)); await idle(e);
    const be = await e.evaluate(() => Budgie.between(BudgieApp.db(), "ethan", "2026-12-28")), bs = await s.evaluate(() => Budgie.between(BudgieApp.db(), "sophie", "2026-12-28"));
    ok("both phones: Sophie still owes the £5.00 for the milk", be.owedToMe === 5 && bs.iOwe === 5, [be.owedToMe, bs.iOwe]);
    await s.evaluate(() => BudgieApp.go("partner")); await s.waitForTimeout(250);
    ok("Sophie's Ethan tab says £5.00", /You owe Ethan £5\.00/.test(await s.locator("#main").innerText()));
    // with no IOU open, the plain wording
    await s.evaluate(() => { const l = Budgie.loans(BudgieApp.db(), "sophie", "2026-12-28").find(x => x.id === "sofa"), r = l.plan.filter(x => !x.paid); r.forEach((x, i) => BudgieApp.put("settlements", {id: "set-p" + i, date: "2026-12-28", from: "sophie", to: "ethan", amount: x.left !== undefined ? x.left : x.amount, loan: "sofa", key: x.key, note: "Sofa"}, true)); });
    await idle(s); await s.evaluate(() => BudgieApp.go("partner")); await s.waitForTimeout(250); await s.click('#main [data-a="settle"]'); await s.waitForTimeout(250);
    ok("no IOU open: it resets what you owe each other to nothing", /It resets what you owe each other to nothing\./.test(await s.locator("#sheets").innerText()));
    ok("no errors", E.errors.length + S.errors.length === 0, E.errors.concat(S.errors));
    await E.ctx.close(); await S.ctx.close();
  } finally { await browser.close(); }
  console.log("r4s4-settle-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
