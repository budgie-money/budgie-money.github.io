// Home's Needs you is the engine's list (Budgie.needsYou), the one the Sunday email lists, with Home's buttons beside each
// line; the sheet line still shows on the setup card, where syncing may have stopped for it. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2027-01-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    // (this phone's copy only: Sophie paid back £650 of the £600 Sofa, the bank read the bills pot after the phone bill
    // was due and it hadn't gone, and the sheet has two things to put right)
    await p.evaluate(() => { const T = BudgieApp.S.data.tables, d0 = BudgieApp.db(), bal = Budgie.balances(d0, "2027-01-04")["e-bills"];
      T.settlements.push({id: "c4-over", date: "2026-12-29", from: "sophie", to: "ethan", amount: 650, loan: "sofa", note: "Sofa"});
      T.valuations.push({id: "bk-c4bills", account: "e-bills", date: "2027-01-08", amount: bal});
      BudgieApp.S.data.sheetIssues = [{text: "Rows 4 and 9 of the transactions tab have the same id."}, {text: "Row 7 has a date Budgie can't read."}];
      BudgieApp.setDemo(false); BudgieApp.go("today"); });
    const got = async () => p.evaluate(() => { const c = [...document.querySelectorAll("#main .card")].find(x => /^Needs you/.test(x.innerText)); return c ? [...c.querySelectorAll(".li")].map(li => ({text: li.querySelector(".what").innerText.trim(), bold: [...li.querySelectorAll("b")].map(b => b.innerText), a: li.querySelector("button").dataset.a, v: li.querySelector("button").dataset.v, btn: li.querySelector("button").innerText.trim()})) : []; });
    const lines = await got();
    const want = await p.evaluate(() => { const d = BudgieApp.db(), pc = Budgie.potCheck(d, "ethan", "2027-01-10"); return Budgie.needsYou(d, "ethan", "2027-01-10", {sheet: 2, banked: Budgie.bankSees(pc), pc}).map(x => ({kind: x.kind, text: x.text, bold: x.bold})); });
    ok("Home lists the engine's Needs you, line for line", JSON.stringify(lines.map(x => x.text)) === JSON.stringify(want.map(x => x.text)), {home: lines.map(x => x.text), engine: want.map(x => x.text)});
    ok("the kinds are all there", ["update", "late", "sheet", "iouBack"].every(k => want.some(x => x.kind === k)), want.map(x => x.kind));
    ok("each line's bold is the engine's", lines.every((x, i) => want[i] && JSON.stringify(x.bold) === JSON.stringify(want[i].bold)), lines.map(x => x.bold));
    const by = re => lines.find(x => re.test(x.text)) || {};
    ok("a late bill opens the payments", by(/^Phone/).a === "go" && by(/^Phone/).v === "payments" && by(/^Phone/).btn === "See", by(/^Phone/));
    ok("the ISAs open the checks", by(/^Time to update/).a === "go" && by(/^Time to update/).v === "checks" && by(/^Time to update/).btn === "Update", by(/^Time to update/));
    ok("the sheet opens what to put right", by(/Google Sheet/).a === "nSheetFix" && by(/Google Sheet/).btn === "See", by(/Google Sheet/));
    ok("the IOU paid back over has Done", by(/^Give £50\.00 back to Sophie/).a === "nIouBack" && by(/^Give/).v === "sofa" && by(/^Give/).btn === "Done", by(/^Give/));
    // hidden amounts: hidden in Needs you too
    await p.evaluate(() => { BudgieApp.S.prefs.hide = true; BudgieApp.S.ui.reveal = false; BudgieApp.go("today"); });
    const hid = await got();
    ok("with amounts hidden, no amount shows in Needs you", hid.length === lines.length && !hid.some(x => /£\d/.test(x.text)), hid.map(x => x.text));
    await p.evaluate(() => { BudgieApp.S.prefs.hide = false; });
    // the setup card (no pay, budgets or balances on this phone yet) still has the sheet line, and only that
    await p.evaluate(() => { const T = BudgieApp.S.data.tables; T.income = T.income.filter(x => x.person !== "ethan"); T.budgets = T.budgets.filter(x => x.person !== "ethan"); T.valuations = T.valuations.filter(v => !/^e-/.test(v.account)); BudgieApp.setDemo(false); BudgieApp.go("today"); });
    const home = await p.innerText("main"), setup = await got();
    ok("setup card: it's the setup card", /Let's set up Budgie/.test(home), home.slice(0, 200));
    ok("setup card: with the sheet's line under it, and no other", setup.length === 1 && /Your Google Sheet has 2 things to put right/.test(setup[0].text), setup);
    await p.evaluate(() => { delete BudgieApp.S.data.sheetIssues; BudgieApp.go("today"); });
    ok("setup card: no Needs you once the sheet is right", (await got()).length === 0);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
