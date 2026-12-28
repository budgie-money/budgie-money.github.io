// The Bank screen's "Which is which": a pot at the bank is never suggested as a Lifetime ISA, ISA or pension that's
// kept with its own provider (its value typed in from the provider's app). A pot called "Lifetime ISA" at the bank is
// money on its way there; matched as suggested, the pot's balance would replace the ISA's real value (and net worth and
// the house goal with it). Other suggestions are unchanged. Made-up household only (test/server.js).
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    const show = async () => {
      await p.evaluate(() => {
        const S = BudgieApp.S; S.bankAsked = true;
        S.bank = {provider: "monzo", connected: true, at: Date.now(), lastSync: Date.now(), accounts: [
          {extId: "acc_1", name: "Current account", kind: "main", balance: 50, mappedTo: "e-main"},
          {extId: "pot_isa", name: "Lifetime ISA", kind: "pot", balance: 300.06, mappedTo: null},
          {extId: "pot_food", name: "Food", kind: "pot", balance: 40, mappedTo: null}
        ]};
        BudgieApp.go("bank"); BudgieApp.S.bank = S.bank; BudgieApp.render();
      });
      await p.waitForTimeout(400);
      return p.evaluate(() => ({text: document.querySelector("#main").innerText, guess: Object.assign({}, BudgieApp.S.ui.bankGuess || {})}));
    };
    let r = await show();
    ok("the bank pot isn't suggested as the Lifetime ISA, whose value is typed in", r.guess.pot_isa === undefined && !/looks like Lifetime ISA/.test(r.text), r);
    ok("it says it isn't matched yet", /Lifetime ISA[\s\S]{0,40}not matched yet/.test(r.text), r.text.slice(0, 900));
    ok("a pot with a Budgie pot of the same name is still suggested", r.guess.pot_food === "e-food" && /looks like Food pot/.test(r.text), r);
    ok("one-tap matching only matches that one", /Match it as suggested/.test(r.text), r.text.slice(0, 900));
    // (it can still be chosen by hand)
    const opts = await p.evaluate(() => [...document.querySelectorAll('select[data-c="bankmap"][data-v="pot_isa"] option')].map(o => o.textContent));
    ok("the Lifetime ISA can still be chosen by hand", opts.includes("Lifetime ISA") && opts.includes("Ignore it"), opts);
    // (a Lifetime ISA with no value typed in, nothing but the bank's own readings, can be suggested as before)
    await p.evaluate(() => { const T = BudgieApp.S.data.tables; T.valuations.forEach(v => { if (v.account === "e-lisa") v.deleted = true; }); });
    await p.clock.setFixedTime(new Date("2026-12-11T12:00:00Z"));   // (a new day: the app works its figures out again)
    r = await show();
    ok("with no value typed in, the name match still suggests it", r.guess.pot_isa === "e-lisa", r.guess);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
