// Saving rules, Payday protection and the Monthly check in Easy read: the same choices in plain words, with the extra
// ones folded away under their own names, and no ledger words. The Lifetime ISA limit is only offered to someone who
// has a Lifetime ISA. With Easy read off, the screens are as they were. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const fit = (p) => p.evaluate(() => [...document.querySelectorAll("#main button, #nav button, #sheets button")].filter(b => b.offsetParent && b.innerText.trim()).map(b => {
  const r = b.getBoundingClientRect(); return {t: b.innerText.trim(), over: b.scrollWidth > b.clientWidth + 1, off: r.right > innerWidth + 1};
}).filter(x => x.over || x.off));
const easy = (p, on) => p.evaluate(on => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, on);
const open = async (p, v) => { await p.evaluate(v => BudgieApp.go(v), v); await p.waitForTimeout(200); };
// every word on the screen, folded parts too
const all = (p) => p.evaluate(() => document.querySelector("#main").textContent.replace(/\s+/g, " "));
const small = (p) => p.evaluate(() => [...document.querySelectorAll("#main *")].filter(e => e.offsetParent && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13.9).map(e => e.className + ": " + e.innerText.slice(0, 30)));

(async () => {
  const browser = await chromium.launch();
  try {
    {
      const ctx = await browser.newContext({viewport: {width: 320, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await easy(p, true); await open(p, "spare");
      const words = await all(p), jargon = /\bLISA|contributions|opposing|Advanced|intact|allocation|Payday protection|Recorded transfers|\bIOU|Unspent budgets/;
      ok("Saving rules, Easy read: no jargon anywhere on it, folded parts too", !jargon.test(words), (words.match(new RegExp(".{0,40}(" + jargon.source + ").{0,30}")) || [""])[0]);
      const folds = await p.evaluate(() => [...document.querySelectorAll("#main details")].map(d => ({s: d.querySelector("summary").innerText, open: d.open})));
      ok("Saving rules, Easy read: the extra choices are folded away, under plain names", folds.length === 3 && folds.every(f => !f.open) && folds.map(f => f.s).join("|") === "More options|If your pay is lower|Fewer moves", folds);
      ok("Saving rules, Easy read: what's left showing is two plain questions", /How much to keep in Main/.test(await p.locator("#main").innerText()) && /Save spare money in/.test(await p.locator("#main").innerText()));
      // the folded choices still work
      await p.waitForFunction(() => !BudgieApp.S.syncing); await p.waitForTimeout(300);
      await p.locator("#main details summary", {hasText: "Fewer moves"}).click(); await p.waitForTimeout(100);
      // (a refresh in the background keeps a fold that's open, open)
      await p.evaluate(() => BudgieApp.render(true)); await p.waitForTimeout(100);
      ok("a background refresh keeps an open fold open", await p.evaluate(() => [...document.querySelectorAll("#main details")].filter(d => d.open).map(d => d.querySelector("summary").innerText).join() === "Fewer moves"));
      ok("Saving rules, Easy read: Sophie has no Lifetime ISA, so its limit isn't offered", await p.evaluate(() => { const g = document.querySelector("#flowGuard"); return !!g && !g.closest("label").offsetParent; }));
      ok("Saving rules, Easy read: a fold opens to its choice in plain words", /Make it one move when money would go both ways between two Spaces/.test(await p.locator("#main").innerText()));
      await p.locator("#flowNet").check(); await p.locator("#main button", {hasText: "Save this choice"}).last().click(); await p.waitForTimeout(300);
      ok("Saving rules, Easy read: saving a folded choice saves it", await p.evaluate(() => { const d = BudgieApp.db(); return !!(d.set && d.set.sophie && d.set.sophie["payday.netFrom"]); }));
      await open(p, "spare");
      ok("Saving rules, Easy read: nothing in small print", (await small(p)).length === 0, await small(p));
      ok("Saving rules, Easy read: buttons fit at 320", (await fit(p)).length === 0, await fit(p));
      // the monthly check
      await open(p, "reconcile");
      const rec = await all(p), recJargon = /period|checkpoint|discrepanc|balancing|Net recorded|evidence|Reviewed|Not reviewed| – |cash-ledger|Provider valuation/;
      ok("Monthly check, Easy read: no ledger words", !recJargon.test(rec), (rec.match(new RegExp(".{0,40}(" + recJargon.source + ").{0,30}")) || [""])[0]);
      const head = await p.evaluate(() => document.querySelector("#main .card h2").innerText);
      ok("Monthly check, Easy read: the pay month is named by its dates, in full", /^Thursday 24 December to Wednesday 27 January$/.test(head), head);
      ok("Monthly check, Easy read: things to check, and how to mark it checked", /\d+ things? to check/.test(rec) && /Mark as checked/.test(rec) && /It doesn’t change any money/.test(rec), rec.slice(0, 400));
      ok("Monthly check, Easy read: nothing in small print", (await small(p)).length === 0, await small(p));
      ok("Monthly check, Easy read: buttons fit at 320", (await fit(p)).length === 0, await fit(p));
      ok("Monthly check, Easy read: the page is no wider than the screen", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      // Easy read off: as it was
      await easy(p, false); await open(p, "spare");
      const plain = await all(p);
      ok("Saving rules, Easy read off: the usual headings", /When pay is lower/.test(plain) && /Payday protection/.test(plain) && /Advanced/.test(plain), plain.slice(0, 300));
      ok("Saving rules, Easy read off: still no Lifetime ISA limit for someone without one", !/LISA/.test(await p.locator("#main").innerText()), await p.locator("#main").innerText());
      await open(p, "reconcile");
      ok("Monthly check, Easy read off: as it was", /items to check/.test(await all(p)) && /Save this checkpoint/.test(await all(p)));
      ok("Sophie: no errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Ethan has a Lifetime ISA, so the limit is there for him
    {
      const ctx = await browser.newContext({viewport: {width: 390, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      await open(p, "spare");
      ok("Ethan: the Lifetime ISA limit is offered", await p.evaluate(() => { const g = document.querySelector("#flowGuard"); return !!g && !!g.closest("label").offsetParent; }) && /LISA contributions within the annual limit/.test(await all(p)));
      await easy(p, true); await open(p, "spare");
      ok("Ethan, Easy read: its fold names the limit, in plain words", /Fewer moves, and the Lifetime ISA limit/.test(await all(p)) && /Keep Lifetime ISA payments under the yearly limit/.test(await all(p)));
      await easy(p, false);
      ok("Ethan: no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r2s4-rules-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
