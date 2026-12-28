// The partner tab says what's left for the other person to spend as their own Home does (O4): the same "Left to spend",
// with Unplanned beside it, never the allowance "built up" so far next to it. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const open = async (browser, who) => {
  const ctx = await browser.newContext({viewport: {width: 295, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
  await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
  await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
  return {ctx, p, errors};
};
const homeLeft = (p) => p.evaluate(() => { BudgieApp.go("today"); const f = [...document.querySelectorAll(".n-status .n-fact")].find(x => /Left to spend/.test(x.innerText)); return f ? {spend: f.querySelector("b").innerText.trim(), un: (f.querySelector("small") || {}).innerText || ""} : null; });
const partnerLeft = (p) => p.evaluate(() => { BudgieApp.go("partner"); const li = [...document.querySelectorAll("#main .li")].find(x => /^Left to spend/.test(x.innerText.trim())); return {row: li ? li.innerText.replace(/\s+/g, " ").trim() : "", built: /Built up to spend/.test(document.querySelector("#main").innerText)}; });
(async () => {
  const browser = await chromium.launch();
  try {
    for (const round of ["as set up", "with Unplanned and some spending"]) {
      const s = await open(browser, "sophie");
      if (round !== "as set up") {
        await s.p.evaluate(() => { const A = BudgieApp; A.put("budgets", {id: "s-unpl", person: "sophie", name: "Unplanned", amount: 60, mode: "oneoff", account: "s-main", carry: 6, start: "2026-12-24"}); A.put("transactions", {id: "s-t-1", date: "2026-12-26", person: "sophie", amount: 31.2, note: "Made-up cafe", budget: "s-food", account: "s-main"}); });
        await s.p.evaluate(() => BudgieApp.sync(true)); await s.p.waitForFunction(() => !BudgieApp.S.syncing && !BudgieApp.S.data.queue.length);
      }
      const h = await homeLeft(s.p); await s.ctx.close();
      const e = await open(browser, "ethan"), t = await partnerLeft(e.p);
      ok(round + ": Sophie's Home has a Left to spend", !!h && /£/.test(h.spend), h);
      ok(round + ": Ethan's Sophie tab says the same Left to spend", !!h && t.row.indexOf(h.spend) >= 0, {home: h, partner: t.row});
      ok(round + ": and the same Unplanned beside it", !!h && (!h.un ? !/Unplanned/.test(t.row) : t.row.indexOf(h.un.replace(/^\+ /, "").replace(/ Unplanned$/, "")) >= 0), {home: h, partner: t.row});
      ok(round + ": no built-up figure beside it", !t.built, t);
      ok(round + ": no errors", e.errors.length === 0, e.errors);
      await e.ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
