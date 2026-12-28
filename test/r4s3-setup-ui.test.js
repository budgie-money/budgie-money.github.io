// Starting from nothing (a new sheet, or a third person): Budget 2's Home says what to set up (accounts and pots, pay,
// bills, budgets, what's in them now), each step saying when it's done, until there's pay, a budget and a balance to
// work from, rather than "You're on track" and £0.00 from figures it hasn't got. "Your pay" opens already marked as pay.
// Pots lets you say what's in any account the bank doesn't read. Short with no savings pot to cover it never says
// "If not, it's short."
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
    // (this phone's copy only: Ethan with his accounts and bills, but no pay, budgets or balances yet)
    const keep = await p.evaluate(() => { const T = BudgieApp.S.data.tables, k = {income: T.income, budgets: T.budgets, valuations: T.valuations};
      T.income = T.income.filter(x => x.person !== "ethan"); T.budgets = T.budgets.filter(x => x.person !== "ethan"); T.valuations = T.valuations.filter(v => !/^e-/.test(v.account)); BudgieApp.setDemo(false); BudgieApp.go("today"); return k; });
    let home = await p.innerText("main");
    ok("Home says what to set up", /Let's set up Budgie/.test(home) && !/You're on track/.test(home) && !/Left to spend/.test(home), home.slice(0, 300));
    ok("five steps, in order", /1\. Your account and pots[\s\S]*2\. Your pay[\s\S]*3\. Your bills[\s\S]*4\. Your budgets[\s\S]*5\. What's in them now/.test(home), home);
    ok("the ones already done say so", /Done: 7 accounts and pots/.test(home) && /Done: 3 bills/.test(home) && /How much and when it lands/.test(home), home);
    await p.click('main [data-a="nSetupPay"]'); await p.waitForTimeout(80);
    ok("Your pay opens already marked as your pay", (await p.inputValue('#main [data-f="name"]')) === "Pay" && (await p.isChecked('#main [data-f="isPay"]')), await p.innerText("main"));
    await p.fill('#main [data-f="amount"]', "2400"); await p.click('[data-a="editsave"]'); await p.waitForTimeout(100);
    await p.evaluate(() => BudgieApp.go("today")); home = await p.innerText("main");
    ok("with pay but no budgets or balances yet, it's still the setup card", /Let's set up Budgie/.test(home) && /Done: Budgie knows your payday/.test(home), home.slice(0, 500));
    // the budgets and balances back: Home proper
    await p.evaluate(k => { const T = BudgieApp.S.data.tables; T.income = k.income; T.budgets = k.budgets; T.valuations = k.valuations; BudgieApp.setDemo(false); BudgieApp.go("today"); }, keep);
    home = await p.innerText("main");
    ok("once there's pay, a budget and a balance, Home is Home", !/Let's set up Budgie/.test(home) && /Left to spend/.test(home), home.slice(0, 200));
    // Pots: an account the bank doesn't read can be updated there
    await p.click('nav [data-v="pots"]'); await p.waitForTimeout(80);
    const ups = await p.evaluate(() => [...document.querySelectorAll('main [data-a="potcheck"]')].map(b => b.dataset.v));
    ok("each account the bank doesn't read has Update it on Pots", ups.includes("e-main") && ups.includes("e-food") && ups.includes("e-emergency"), ups);
    await p.click('main [data-a="potcheck"][data-v="e-food"]'); await p.fill("#potBal", "55"); await p.click('#sheets [data-a="potsave"]'); await p.waitForTimeout(100);
    ok("and saving it sets what's in it", /Food pot\s+£55\.00/.test(await p.innerText("main")), (await p.innerText("main")).slice(0, 400));
    // short, with no savings pot set to cover it
    await p.evaluate(() => { const T = BudgieApp.S.data.tables; T.accounts = T.accounts.map(a => Object.assign({}, a, {fallback: false})); T.valuations.push({id: "v-short", account: "e-main", date: "2026-12-12", amount: -900}); BudgieApp.setDemo(false); BudgieApp.go("today"); });
    home = await p.innerText("main");
    ok("(it's short)", /short before payday/.test(home), home.slice(0, 300));
    ok("with no savings pot to cover it, it says so, never 'If not, it's short.'", !/If not, it's short/.test(home) && /No savings pot is set to cover it\./.test(home), home.slice(0, 400));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
