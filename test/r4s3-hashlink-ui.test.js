// A connect link opened while Budgie is already open in that tab or window (on the Connect screen, or in Show and
// tell) only changes the #part of the address, so the page isn't loaded again: Budgie still connects with it.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    for (const demo of [false, true]) {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-12T18:00:00Z"));
      await p.goto(links.sophie.split("#")[0]); await p.waitForFunction(() => window.BudgieApp);
      const label = demo ? "in Show and tell" : "on the Connect screen";
      if (demo) { await p.click("text=Show me sample data"); await p.waitForTimeout(150); ok("(Show and tell is on)", /Show and tell is on/.test(await p.innerText("main"))); }
      else ok("(the Connect screen)", /Welcome to Budgie/.test(await p.innerText("main")));
      const nav0 = await p.evaluate(() => performance.getEntriesByType("navigation").length + ":" + (window.__same = 1));
      await p.evaluate(h => { location.hash = h; }, "#connect=" + links.sophie.split("#connect=")[1]);
      await p.waitForFunction(() => BudgieApp.S.data.me === "sophie" && !BudgieApp.S.syncing, null, {timeout: 15000}).catch(() => {});
      ok("a link opened " + label + " (same page) connects", await p.evaluate(() => BudgieApp.S.data.me === "sophie" && window.__same === 1 && !BudgieApp.S.prefs.demo));
      ok("and the link leaves the address", !/connect=/.test(p.url()), p.url());
      ok("Home is Sophie's", /Hi Sophie/.test(await p.innerText("#top")), await p.innerText("#top"));
      ok("no errors " + label, errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
