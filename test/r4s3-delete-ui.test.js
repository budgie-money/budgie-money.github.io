// Deleting something that's in use. A pot, account or split that a budget, bill or regular payment still uses can't be
// deleted (its money would quietly drop out of every figure); the sheet says what uses it. The pot that covers going
// over budget and the main account can't go either. A budget with payments says they'll show as not counted. Every
// delete has Undo, and only a row that has "Stop from today" (or "Stop at next payday") is told to use it.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-12T18:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => { BudgieApp.put("transactions", {id: "t-del-1", date: "2026-12-05", person: "ethan", amount: 60, budget: "e-food-b", account: "e-food", note: "Big shop"}, true); BudgieApp.put("transactions", {id: "t-del-2", date: "2026-12-08", person: "ethan", amount: 25, budget: "e-food-b", account: "e-food", note: "Top-up shop"}, true); });
    const openDelete = async (t, id) => {
      await p.evaluate(([t, id]) => { BudgieApp.go("more"); const b = document.createElement("button"); b.dataset.a = "edit"; b.dataset.v = t + ":" + id; document.getElementById("main").appendChild(b); b.click(); }, [t, id]);
      await p.waitForTimeout(80); await p.click('[data-a="editdelete"]'); await p.waitForTimeout(80);
      return {text: await p.innerText("#sheets"), canDelete: await p.$('#sheets [data-a="editdelete2"]') !== null};
    };
    const close = () => p.evaluate(() => { document.querySelectorAll('#sheets [data-a="sheetclose"]').forEach(b => b.click()); BudgieApp.go("today"); });
    // a pot a budget is kept in
    let s = await openDelete("accounts", "e-food");
    ok("a pot a budget uses can't be deleted", !s.canDelete, s);
    ok("the sheet names what uses it", /Food pot is still used/.test(s.text) && /Food\s+Budget/.test(s.text) && /Choose another pot or account/.test(s.text), s.text);
    await close();
    ok("(the pot is still there)", await p.evaluate(() => BudgieApp.db().accounts.some(a => a.id === "e-food")));
    s = await openDelete("accounts", "e-bills");
    ok("a pot bills come out of lists them", !s.canDelete && /Rent\s+Bill/.test(s.text) && /Phone\s+Bill/.test(s.text), s.text);
    await close();
    s = await openDelete("accounts", "e-emergency");
    ok("the pot that covers going over budget can't be deleted", !s.canDelete && /covers going over budget/.test(s.text) && /Tick that on another pot first/.test(s.text), s.text);
    await close();
    s = await openDelete("splits", "bills");
    ok("a split a bill uses can't be deleted", !s.canDelete && /Household bills\s+Bill/.test(s.text), s.text);
    await close();
    // a pot nothing uses: no "Stop from today" (it has no such button), and Undo
    await p.evaluate(() => BudgieApp.put("accounts", {id: "e-spare-pot", owner: "ethan", name: "Spare pot", kind: "pot", order: 20}, true));
    s = await openDelete("accounts", "e-spare-pot");
    ok("a pot nothing uses can be deleted", s.canDelete, s);
    ok("and isn't told to use a Stop button it hasn't got", !/Stop from today/.test(s.text) && /balance will stop counting/.test(s.text), s.text);
    await p.click('#sheets [data-a="editdelete2"]'); await p.waitForTimeout(80);
    ok("deleting it offers Undo", await p.$('#toast [data-a="undo"]') !== null, await p.innerText("#toast"));
    await p.click('#toast [data-a="undo"]'); await p.waitForTimeout(80);
    ok("Undo brings it back", await p.evaluate(() => BudgieApp.db().accounts.some(a => a.id === "e-spare-pot")));
    // a goal: no Stop hint either
    s = await openDelete("goals", "house");
    ok("a goal isn't told to use Stop from today", s.canDelete && !/Stop from today/.test(s.text), s.text);
    await close();
    // a budget with payments in it
    s = await openDelete("budgets", "e-food-b");
    ok("a budget with payments says they'll show as not counted", s.canDelete && /2 payments \(£85\.00\) are filed to it\. They will show as not counted/.test(s.text), s.text);
    ok("and still points to Stop at next payday", /Stop at next payday/.test(s.text), s.text);
    await p.click('#sheets [data-a="editdelete2"]'); await p.waitForTimeout(80);
    ok("(Food is gone from Home)", !(await p.evaluate(() => BudgieApp.db().budgets.some(b => b.id === "e-food-b"))));
    await p.click('#toast [data-a="undo"]'); await p.waitForTimeout(120);
    await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(80);
    const home = await p.innerText("main");
    ok("Undo puts the budget back, with its payments counted", /Food\s+£315\.00/.test(home) && /Big shop[\s\S]*Food £315\.00 left/.test(home), home.slice(0, 900));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
