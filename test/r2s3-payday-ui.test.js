// Budgie 2's Payday, once the pay is in, is Home's moves, bank or no bank (D2): the same moves and amounts as Home and the
// check-in, with "I've done these" and Undo when no bank reads Main. The old step list stays in the old layout. When the
// moves can't cover payday, Payday points to the person's own tab ("Spaces" for Sophie). Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const open = async (browser, who, classic) => {
  const ctx = await browser.newContext({viewport: {width: 295, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
  p.on("pageerror", e => errors.push(e.message));
  if (classic) await ctx.addInitScript(() => localStorage.setItem("budgie.classic", "true"));
  await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
  await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
  await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
  return {ctx, p, errors};
};
const moves = (p, sel) => p.evaluate((sel) => [...document.querySelectorAll(sel + " .n-moves li")].map(li => li.querySelector(".ft").innerText.replace(/\s+/g, " ").trim() + " " + li.querySelector(".am").innerText.trim()), sel);
(async () => {
  const browser = await chromium.launch();
  try {
    {
      const {ctx, p, errors} = await open(browser, "ethan");
      const bank = await p.evaluate(() => Budgie.potCheck(BudgieApp.db(), "ethan", "2026-12-28").accounts.some(r => r.role === "main" && r.bank));
      ok("(the made-up household has no bank reading Main)", !bank);
      await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(100);
      await p.evaluate(() => document.querySelector("#main [data-a=nMoves]").click()); await p.waitForTimeout(150);
      const home = await moves(p, "#sheets");
      await p.evaluate(() => document.querySelector("#sheets [data-a=sheetclose]").click()); await p.waitForTimeout(300);
      await p.evaluate(() => BudgieApp.go("payday")); await p.waitForTimeout(150);
      const t = await p.locator("#main").innerText(), pay = await moves(p, "#main");
      ok("Payday without a bank: the pay that landed", /Your pay: £2,400\.00/.test(t) && /Landed/.test(t), t.slice(0, 200));
      ok("Payday without a bank: the same moves and amounts as Home", home.length > 0 && JSON.stringify(home) === JSON.stringify(pay), {home, pay});
      ok("Payday without a bank: no step list, no allocation figures of its own", !/Fund your|funded|This payday.s allocation|I.ve made this transfer|Main account after transfers/i.test(t), t.slice(0, 600));
      ok("Payday without a bank: doesn't claim to see moves made at the bank", !/count anything you've moved already/.test(t));
      // "I've done these" saves the moves, with Undo, and Payday then has none left
      await p.locator('#main [data-a=nMovesDone]').click(); await p.waitForTimeout(200);
      const after = await p.locator("#main").innerText(), toast = await p.locator("#toast").innerText();
      ok("I've done these: the moves are saved, with Undo", /moves saved/.test(toast) && /Undo/.test(toast), toast);
      ok("I've done these: Payday has no moves left", /No moves to make/.test(after), after.slice(0, 400));
      await p.locator('#toast [data-a=undo]').click(); await p.waitForTimeout(300);
      ok("Undo puts the moves back", (await moves(p, "#main")).length === home.length, await p.locator("#main").innerText());
      ok("Ethan: no errors", errors.length === 0, errors);
      await ctx.close();
    }
    {
      const {ctx, p, errors} = await open(browser, "sophie");
      await p.evaluate(() => BudgieApp.go("payday")); await p.waitForTimeout(150);
      const t = await p.locator("#main").innerText();
      ok("Sophie's Payday: Home's moves, with her words", /The move/.test(t) && !/\bpots?\b/i.test(t), t.slice(0, 500));
      ok("Sophie's Payday, short: it points to her Spaces tab", !/short before payday/.test(t) || /The Spaces tab shows where/.test(t), t.slice(0, 500));
      ok("Sophie: no errors", errors.length === 0, errors);
      await ctx.close();
    }
    {
      // the old layout keeps its step list
      const {ctx, p, errors} = await open(browser, "ethan", true);
      await p.evaluate(() => BudgieApp.go("payday")); await p.waitForTimeout(150);
      const t = await p.locator("#main").innerText();
      ok("the old layout: Payday is still the step list", /Fund your pots|funded/i.test(t), t.slice(0, 300));
      ok("old layout: no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
