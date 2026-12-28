// A loan from someone outside Budgie (round 3): Ethan enters the car loan from his dad in Money owed ("I owe someone
// else", their name only, no account), and it's on Home as "Paying Dad back", in Pots and Plan as a repayment like a
// bill, in Money owed as "You owe Dad", and not on the Sophie tab or Sophie's phone. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json"), PORT = +process.env.PORT || 8790;
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const idle = p => p.waitForFunction(() => !BudgieApp.S.syncing && !(BudgieApp.S.data.queue || []).length, null, {timeout: 15000}).catch(() => {});
(async () => {
  const browser = await chromium.launch();
  try {
    const open = async who => {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      return {ctx, p, errors};
    };
    const e = await open("ethan"), p = e.p;
    await p.evaluate(() => BudgieApp.go("debts")); await p.waitForTimeout(200);
    await p.click('[data-a="new"][data-v="loans"]'); await p.waitForTimeout(200);
    const opts = await p.$$eval('[data-f="direction"] option', os => os.map(o => o.textContent));
    ok("the form offers someone outside Budgie", opts.includes("I owe someone else"), opts);
    ok("no name box until it's someone else", await p.locator('[data-f="lenderName"]').count() === 0);
    await p.fill('[data-f="name"]', "Car"); await p.fill('[data-f="amount"]', "3600");
    await p.selectOption('[data-f="direction"]', "else"); await p.waitForTimeout(200);
    ok("their name is asked for, and no account of theirs", await p.locator('[data-f="lenderName"]').count() === 1 && await p.locator('[data-f="account"]').count() === 0);
    // (a name is needed: saving without one says so)
    await p.fill('[data-f="repay"]', "300"); await p.fill('[data-f="repayFrom"]', "2027-01-15"); await p.fill('[data-f="repayDay"]', "15"); await p.fill('[data-f="date"]', "2026-12-20");
    await p.click('[data-a="editsave"]'); await p.waitForTimeout(200);
    ok("saving without their name asks for it", /Say who you owe it to/.test(await p.locator("body").innerText()));
    await p.fill('[data-f="lenderName"]', "Dad"); await p.click('[data-a="editsave"]'); await p.waitForTimeout(400); await idle(p);
    const saved = await (await fetch("http://localhost:" + PORT + "/dump?loans")).json(), car = saved.find(l => l.name === "Car");
    ok("saved as owed to Dad, by Ethan, with no account", car && car.lender === "out:Dad" && car.borrower === "ethan" && !car.account && +car.repay === 300, car);
    await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(300);
    const home = await p.locator("#main").innerText();
    ok("Home: Paying Dad back, with what's left and the next payment", /Paying Dad back/.test(home) && /£3,600\.00/.test(home) && /Next: £300\.00/.test(home), home.slice(0, 900));
    const pots = await p.evaluate(() => { const pc = Budgie.potCheck(BudgieApp.db(), "ethan", "2026-12-28"), m = pc.accounts.find(r => r.role === "main"); return m.needs.filter(n => /Dad/.test(n.what) && n.kind !== "lent").map(n => [n.what, n.amount, n.kind]); });
    ok("Pots: Main keeps the repayment due before payday, as a bill", pots.length === 1 && pots[0][1] === 300 && pots[0][2] === "bill" && /Pay Dad back/.test(pots[0][0]), pots);
    // (combine 3: what Dad lent is kept in Main for the car until the first repayment, as far as Main has it spare, so no
    // spare-money rule sweeps it to savings; Pots says so in Main's list)
    const lent = await p.evaluate(() => { const pc = Budgie.potCheck(BudgieApp.db(), "ethan", "2026-12-28"); return {lent: pc.lent, line: pc.accounts.find(r => r.role === "main").needs.filter(n => n.kind === "lent").map(n => n.what)}; });
    ok("Pots: Main keeps what Dad lent, for the car", lent.lent > 0 && lent.line.length === 1 && /Lent by Dad for Car/.test(lent.line[0]), lent);
    await p.evaluate(() => BudgieApp.go("pots")); await p.waitForTimeout(300);
    ok("Pots says it in Main's list", await p.evaluate(() => /Lent by Dad for Car, kept for it/.test(document.querySelector("#main").textContent)));
    await p.evaluate(() => BudgieApp.go("plan")); await p.waitForTimeout(300);
    ok("Plan: the next two weeks have the repayment", /Pay Dad back/.test(await p.locator("#main").innerText()));
    await p.evaluate(() => BudgieApp.go("debts")); await p.waitForTimeout(300);
    const debts = await p.locator("#main").innerText();
    ok("Money owed: You owe Dad", /You owe Dad/.test(debts) && !/out:/.test(debts), debts.slice(0, 600));
    await p.evaluate(() => BudgieApp.go("partner")); await p.waitForTimeout(300);
    const tab = await p.locator("#main").innerText();
    ok("the Sophie tab doesn't list it", !/Dad/.test(tab) && !/Car/.test(tab), tab.slice(0, 900));
    await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(200);
    await p.click('.n-iou:has-text("Paying Dad back")'); await p.waitForTimeout(300);
    const sheet = await p.locator("#sheets").innerText();
    ok("its sheet: no partner tab for Dad, a way to change it", /Change it/.test(sheet) && !/Everything with Dad/.test(sheet), sheet.slice(0, 600));
    ok("buttons fit", await p.evaluate(() => [...document.querySelectorAll("#sheets .btn, #main .btn")].every(b => b.scrollWidth <= b.clientWidth + 1)));
    await p.click('#sheets [data-a="edit"]'); await p.waitForTimeout(300);
    ok("changing it: someone else, Dad", await p.locator('[data-f="direction"]').inputValue() === "else" && await p.locator('[data-f="lenderName"]').inputValue() === "Dad");
    ok("ethan: no errors", e.errors.length === 0, e.errors); await e.ctx.close();
    const s = await open("sophie");
    await s.p.evaluate(() => BudgieApp.go("today")); await s.p.waitForTimeout(300);
    const sh = await s.p.locator("#main").innerText(), seen = await s.p.evaluate(() => (BudgieApp.db().loans || []).some(l => /Dad/.test(l.lender)));
    ok("Sophie's phone doesn't have it", !seen && !/Dad/.test(sh));
    ok("sophie: no errors", s.errors.length === 0, s.errors); await s.ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
