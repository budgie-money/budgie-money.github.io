// A form with changes that haven't been saved isn't lost to a tap on a tab, the Back button at the top or the phone's
// Back: Budgie asks "Leave without saving?" first. A form nothing was typed into, or one just saved, leaves at once.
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
    const view = () => p.evaluate(() => BudgieApp.S.view.s), sheet = () => p.evaluate(() => document.querySelector("#sheets").innerText);
    // a new bill, from Bills (More, then Bills: two screens deep, so Back has somewhere to go)
    const openNew = async () => { await p.click('nav [data-v="more"]'); await p.click('main [data-v="bills"]'); await p.waitForTimeout(60); await p.click('main [data-a="new"][data-v="bills"]'); await p.waitForTimeout(60); };
    await openNew();
    ok("(the bill form is open)", (await view()) === "edit");
    await p.click('nav [data-v="today"]'); await p.waitForTimeout(60);
    ok("an untouched form leaves at once", (await view()) === "today" && !(await sheet()), await sheet());
    await openNew(); await p.fill('#main [data-f="name"]', "Window cleaner"); await p.fill('#main [data-f="amount"]', "12");
    await p.click('nav [data-v="today"]'); await p.waitForTimeout(60);
    ok("a tab tap on a form with changes asks first", (await view()) === "edit" && /Leave without saving\?/.test(await sheet()), await sheet());
    await p.click('#sheets [data-a="sheetclose"]'); await p.waitForTimeout(60);
    ok("Keep changing it keeps the form as it was", (await view()) === "edit" && (await p.inputValue('#main [data-f="name"]')) === "Window cleaner" && (await p.inputValue('#main [data-f="amount"]')) === "12");
    await p.click('#top [data-a="back"]'); await p.waitForTimeout(60);
    ok("the Back button at the top asks too", (await view()) === "edit" && /Leave without saving\?/.test(await sheet()), await sheet());
    await p.click('#sheets [data-a="sheetclose"]'); await p.waitForTimeout(60);
    await p.goBack(); await p.waitForTimeout(150);
    ok("the phone's Back asks too", (await view()) === "edit" && /Leave without saving\?/.test(await sheet()), {v: await view(), s: await sheet()});
    await p.click('#sheets [data-a="editleave"]'); await p.waitForTimeout(150);
    ok("Leave without saving goes back to Bills", (await view()) === "bills" && !(await sheet()), {v: await view(), s: await sheet()});
    ok("and nothing was saved", !(await p.evaluate(() => BudgieApp.S.data.tables.bills.some(b => b.name === "Window cleaner"))));
    await p.goBack(); await p.waitForTimeout(150);
    ok("the phone's Back carries on from there as usual (to More)", (await view()) === "more", await view());
    // saved: no question
    await openNew(); await p.fill('#main [data-f="name"]', "Window cleaner"); await p.fill('#main [data-f="amount"]', "12");
    await p.click('[data-a="editsave"]'); await p.waitForTimeout(100);
    ok("saving leaves without asking", (await view()) === "bills" && !(await sheet()), {v: await view(), s: await sheet()});
    ok("(it was saved)", await p.evaluate(() => BudgieApp.S.data.tables.bills.some(b => b.name === "Window cleaner" && b.amount === 12)));
    // changing a select counts as a change too, on an existing bill
    await p.click('main [data-a="edit"][data-v="bills:e-phone"]'); await p.waitForTimeout(60);
    await p.click('nav [data-v="pots"]'); await p.waitForTimeout(60);
    ok("an existing bill opened and left untouched leaves at once", (await view()) === "pots" && !(await sheet()));
    await p.click('nav [data-v="more"]'); await p.click('main [data-v="bills"]'); await p.click('main [data-a="edit"][data-v="bills:e-phone"]'); await p.waitForTimeout(60);
    await p.selectOption('#main [data-f="category"]', "subscription"); await p.waitForTimeout(60);
    await p.click('nav [data-v="pots"]'); await p.waitForTimeout(60);
    ok("a changed choice asks first", (await view()) === "edit" && /Leave without saving\?/.test(await sheet()));
    await p.click('#sheets [data-a="editleave"]'); await p.waitForTimeout(100);
    ok("and leaving goes where the tap was for", (await view()) === "pots" && !(await sheet()), await view());
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
