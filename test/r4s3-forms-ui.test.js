// The editors (bills, pay, budgets, pots, goals, IOUs, regular payments) never save something that can't be right:
// a minus typed by mistake (a bill that brings money in), a name of only spaces, no amount, an end before the start,
// "every 0 weeks", a list of dates with something that isn't a date, or a second "whatever is left" budget. Each says
// what's wrong. Ticking "covers going over budget" on a second pot moves it there, and says so.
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
    const save = async (t, vals) => {
      // (the "new" action each list's add button uses)
      await p.evaluate(t => { BudgieApp.go("more"); const b = document.createElement("button"); b.dataset.a = "new"; b.dataset.v = t; document.getElementById("main").appendChild(b); b.click(); }, t); await p.waitForTimeout(80);
      for (const [k, v] of Object.entries(vals)) {
        const el = p.locator('#main [data-f="' + k + '"]'); const tag = await el.evaluate(e => e.tagName + ":" + e.type);
        if (/SELECT/.test(tag)) await el.selectOption(v); else if (/checkbox/.test(tag)) await el.check(); else await el.fill(String(v));
      }
      await p.click('[data-a="editsave"]'); await p.waitForTimeout(120);
      const r = await p.evaluate(nm => ({toast: document.querySelector("#toast").innerText, view: BudgieApp.S.view.s, row: Object.values(BudgieApp.S.data.tables).flat().filter(x => x && x.name === nm && !x.deleted).pop() || null, focus: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.f || "" : ""}), String(vals.name || "").trim());
      // (a refused form is left without saving: it asks first, since its changes weren't saved)
      if (r.view === "edit") await p.evaluate(() => { BudgieApp.go("today"); const b = document.querySelector('#sheets [data-a="editleave"]'); if (b) b.click(); });
      return r;
    };
    const refused = (label, r, re, field) => { ok(label + ": not saved", !r.row && r.view === "edit", r); ok(label + ": says why", re.test(r.toast), r.toast); if (field) ok(label + ": the box gets the focus", r.focus === field, r.focus); };
    refused("a bill of -£50", await save("bills", {name: "Minus bill", amount: "-50"}), /can't be below £0/, "amount");
    refused("pay of -£2,400", await save("income", {name: "Minus pay", amount: "-2,400"}), /can't be below £0/, "amount");
    refused("a budget of -£40", await save("budgets", {name: "Minus budget", amount: "-40"}), /can't be below £0/, "amount");
    refused("a regular payment of -£5", await save("transfers", {name: "Minus share", amount: "-5"}), /can't be below £0/, "amount");
    refused("an IOU repaid at -£5 a month", await save("loans", {name: "Minus IOU", amount: "100", repay: "-5", repayFrom: "2027-01-01"}), /can't be below £0/, "repay");
    refused("a goal of -£5", await save("goals", {name: "Minus goal", target: "-5"}), /can't be below £0/, "target");
    refused("a goal with no target", await save("goals", {name: "No target goal", target: "0"}), /target/, "target");
    refused("a bill with no amount", await save("bills", {name: "No amount bill"}), /Type the amount/, "amount");
    refused("pay with no amount", await save("income", {name: "No amount pay"}), /Type the amount/, "amount");
    refused("a day-to-day budget with no amount", await save("budgets", {name: "No amount budget", mode: "daily"}), /Whatever is left/, "amount");
    refused("a bill named only spaces", await save("bills", {name: "   ", amount: "10"}), /name/, "name");
    refused("a bill that ends before it starts", await save("bills", {name: "Backwards bill", amount: "12", start: "2026-12-20", end: "2026-12-01"}), /ends before it starts/, "end");
    refused("a bill every 0 weeks", await save("bills", {name: "Zero weeks bill", amount: "12", how: "week", every: "0"}), /whole number/, "every");
    refused("a bill on dates that aren't dates", await save("bills", {name: "Odd dates bill", amount: "12", how: "dates", dates: "next tuesday\n30/02/2027"}), /Check the dates/, "dates");
    refused("a second whatever-is-left budget", await save("budgets", {name: "Second remainder", mode: "remainder"}), /Cash ISA already gets whatever is left/, "mode");
    // (round 4 combining: a second main account; the engine only ever uses the first)
    refused("a second main account", await save("accounts", {name: "Second main", kind: "main"}), /Main account is already your main account\. Choose another kind/, "kind");
    // still saved: what's right
    let r = await save("bills", {name: "  Streaming  ", amount: "£1,200.50"});
    ok("a name is saved without its spaces, and £1,200.50 as 1200.5", r.view !== "edit" && (await p.evaluate(() => BudgieApp.S.data.tables.bills.some(b => b.name === "Streaming" && b.amount === 1200.5))), r);
    r = await save("bills", {name: "Free trial", amount: "0"});
    ok("a £0 bill is still fine", r.row && r.row.amount === 0, r);
    r = await save("bills", {name: "Two dates bill", amount: "9", how: "dates", dates: "11 January 2027\n12/04/2027"});
    ok("dates typed in either way are saved as dates", r.row && r.row.dates === "2027-01-11, 2027-04-12", r.row);
    r = await save("budgets", {name: "Whatever left two", mode: "remainder"});
    ok("(the second remainder was refused)", !r.row);
    // a second pot that covers going over budget: it moves there, and says so
    r = await save("accounts", {name: "Rainy day pot", kind: "saving", fallback: true});
    const fb = await p.evaluate(() => BudgieApp.S.data.tables.accounts.filter(a => a.owner === "ethan" && (a.fallback === true || /^true$/i.test(String(a.fallback)))).map(a => a.name));
    ok("only the new pot covers going over budget", fb.length === 1 && fb[0] === "Rainy day pot", fb);
    ok("and saving says it moved", /instead of Emergency pot/.test(r.toast), r.toast);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
