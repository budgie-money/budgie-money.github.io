// The payment editor's "What for": a way back to "Not for a budget" for money out and in, and a bank payment filed as money
// moved between your own accounts ("Moved to my Rent & bills Space"), remembered for its name, with Undo. Only your own
// accounts are offered. It fits at 360px, and with text at 200%. Made-up household only (test/moved-fixture.js).
// Run with the server on that household: FIX=./moved-fixture.js PORT=<port> node test/server.js
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json"), PORT = +process.env.PORT || 8790;
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
const editor = async (p, id) => { await p.evaluate(() => document.querySelector("#sheets").innerHTML = ""); await tap(p, "payedit1", id); await p.waitForTimeout(80); await tap(p, "exdetails", id); await p.waitForTimeout(120); };
const select = p => p.evaluate(() => { const s = document.querySelector("#peBud"); return {value: s.value, plain: [...s.children].filter(c => c.tagName === "OPTION").map(o => o.text), groups: [...s.querySelectorAll("optgroup")].map(g => ({label: g.label, opts: [...g.children].map(o => o.value + "=" + o.text)}))}; });
const pick = (p, v) => p.evaluate(v => { const s = document.querySelector("#peBud"); s.value = v; s.dispatchEvent(new Event("change", {bubbles: true})); }, v);
const food = p => p.evaluate(() => { const d = BudgieApp.db(); return Budgie.budgetState(d, "sophie", Budgie.periodAt(d, "sophie", "2026-12-29"))["s-food"].spent; });
const txRow = (p, id) => p.evaluate(id => (BudgieApp.S.data.tables.transactions || []).find(r => r.id === id), id);
const rule = p => p.evaluate(() => Budgie.setting(BudgieApp.db(), "sophie", "bank.rule.rent and bills", ""));
const toast = p => p.evaluate(() => (document.querySelector("#toast") || {}).innerText || "");
const fits = p => p.evaluate(() => { const vw = innerWidth, out = []; document.querySelectorAll("#sheets select, #sheets button, #sheets label").forEach(e => { if (!e.getClientRects().length) return; const r = e.getBoundingClientRect(); if (r.right > vw + 1 || r.left < -1 || (e.tagName === "BUTTON" && e.scrollWidth > e.clientWidth + 1)) out.push(e.tagName + " " + (e.id || e.innerText.slice(0, 20))); }); return out; });
(async () => {
  await fetch("http://localhost:" + PORT + "/clock?d=2026-12-29");
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-29T12:00:00Z"));
    await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    const foodWrong = await food(p);

    // money out, filed as food by mistake
    await editor(p, "bk-starling-ui1");
    let s = await select(p);
    ok("out: Not for a budget is always there", s.plain[0] === "Not for a budget" && s.value === "s-food", s);
    ok("out: grouped as Spending and Moved between my accounts", s.groups.map(g => g.label).join("|") === "Spending|Moved between my accounts", s.groups);
    const mv = (s.groups[1] || {opts: []}).opts;
    ok("out: her own accounts, in plain words", mv.includes("move:s-rent=Moved to my Rent & bills Space") && mv.includes("move:s-od=Moved to my Overdraft at the other bank") && mv.includes("move:s-savings=Moved to my Savings Space"), mv);
    ok("out: never the account it came from, or Ethan's", !mv.some(o => /^move:(s-main|e-)/.test(o)), mv);
    ok("out: fits at 360px", (await fits(p)).length === 0, await fits(p));
    await pick(p, "move:s-rent");
    ok("out: a move hides the spending questions (split)", await p.evaluate(() => [...document.querySelectorAll("#sheets .pe-spend")].every(e => !e.getClientRects().length) && !document.querySelector("#peSplit").getClientRects().length));
    await tap(p, "pesave"); await p.waitForTimeout(150);
    ok("out: saved as the move, nothing to check", (await txRow(p, "bk-starling-ui1")).budget === "move:s-rent" && String((await txRow(p, "bk-starling-ui1")).review) === "false", await txRow(p, "bk-starling-ui1"));
    ok("out: Food no longer counts it", Math.abs(foodWrong - (await food(p)) - 77.5) < 0.011, [foodWrong, await food(p)]);
    ok("out: it's remembered for its name", (await rule(p)) === "move:s-rent", await rule(p));
    const t1 = await toast(p);
    ok("out: the toast says so, in plain words, with Undo", /^Moved to your Rent & bills Space\. The next payment called rent and bills will be too/.test(t1) && /Undo/.test(t1), t1);
    // Activity lists it, as a move, so it can be changed back
    await p.evaluate(() => { BudgieApp.S.ui.cMoney = "activity"; BudgieApp.S.ui.cWhen = "recent"; BudgieApp.go("money"); }); await p.waitForTimeout(200);
    const listed = await p.evaluate(() => [...document.querySelectorAll('#main [data-a="cActivity"]')].map(e => e.innerText.replace(/\s+/g, " ")).filter(t => /rent and bills/.test(t)));
    ok("Activity lists it as a move, to change back", listed.some(t => /Moved to my Rent & bills Space/.test(t)), listed);
    // Undo puts it all back
    await p.evaluate(() => document.querySelector('#toast [data-a="undo"]') && document.querySelector('#toast [data-a="undo"]').click()); await p.waitForTimeout(150);
    ok("Undo: back to food, and nothing remembered", (await txRow(p, "bk-starling-ui1")).budget === "s-food" && (await rule(p)) === "" && Math.abs((await food(p)) - foodWrong) < 0.011, [await txRow(p, "bk-starling-ui1"), await rule(p)]);
    // filed again, then changed back in the editor to Not for a budget: the remembered move goes too
    await editor(p, "bk-starling-ui1"); await pick(p, "move:s-rent"); await tap(p, "pesave"); await p.waitForTimeout(120);
    await editor(p, "bk-starling-ui1");
    ok("the editor shows it as the move it is", (await select(p)).value === "move:s-rent");
    await pick(p, ""); await tap(p, "pesave"); await p.waitForTimeout(120);
    ok("changed back to Not for a budget: no budget, nothing remembered", (await txRow(p, "bk-starling-ui1")).budget === "" && (await rule(p)) === "", [await txRow(p, "bk-starling-ui1"), await rule(p)]);

    // money back in from the Space
    await editor(p, "bk-starling-ui2");
    s = await select(p);
    ok("in: Not for a budget, and Moved from my Rent & bills Space", s.plain[0] === "Not for a budget" && (s.groups.find(g => g.label === "Moved between my accounts") || {opts: []}).opts.includes("move:s-rent=Moved from my Rent & bills Space"), s);
    await pick(p, "move:s-rent"); await tap(p, "pesave"); await p.waitForTimeout(120);
    ok("in: saved as the move back", (await txRow(p, "bk-starling-ui2")).budget === "move:s-rent" && /^Moved from your Rent & bills Space/.test(await toast(p)), await toast(p));

    // the overdraft repayment
    await editor(p, "bk-starling-ui3"); await pick(p, "move:s-od"); await tap(p, "pesave"); await p.waitForTimeout(120);
    const od = await p.evaluate(() => { const d = BudgieApp.db(), a = Budgie.potCheck(d, "sophie", "2026-12-29").accounts.find(x => x.id === "s-main"); return a.needs.filter(n => n.kind === "save" && n.to === "s-od").length; });
    ok("overdraft: filed as a move to it, the repayment is done", od === 0, od);

    // text at 200%, Easy read
    await p.evaluate(() => { BudgieApp.S.prefs.easy = true; });
    await editor(p, "bk-starling-ui1");
    await p.evaluate(() => { const all = [...document.querySelectorAll("#sheets, #sheets *")]; const fs = all.map(e => parseFloat(getComputedStyle(e).fontSize)); all.forEach((e, i) => e.style.setProperty("font-size", (fs[i] * 2) + "px", "important")); });
    ok("big text: the editor still fits at 360px", (await fits(p)).length === 0, await fits(p));

    // it reaches the sheet: synced, the server keeps it as filed
    await p.evaluate(() => BudgieApp.sync && BudgieApp.sync()); await p.waitForTimeout(800);
    const rows = await (await fetch("http://localhost:" + PORT + "/dump?transactions")).json();
    const r3 = rows.find(r => r.id === "bk-starling-ui3");
    ok("synced: the sheet has the overdraft repayment filed as the move", r3 && r3.budget === "move:s-od", r3);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
