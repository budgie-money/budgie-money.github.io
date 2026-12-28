// A household with no partner linked (one person on the people tab): the partner tab and the account screen say
// "Partner" and "None", never your own name as if you were your own partner.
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
    // (this phone's copy only: the people tab with just Ethan on it, and no partner)
    await p.evaluate(() => { const T = BudgieApp.S.data.tables; T.people = T.people.filter(x => x.id === "ethan").map(x => Object.assign({}, x, {partner: ""})); BudgieApp.setDemo(false); BudgieApp.go("today"); });
    const nav = await p.evaluate(() => [...document.querySelectorAll("#nav button")].map(b => b.innerText.trim()));
    ok("the partner tab is called Partner, not your own name", nav[2] === "Partner" && !nav.slice(1).includes("Ethan"), nav);
    await p.evaluate(() => BudgieApp.go("partner"));
    const top = await p.innerText("#top"), main = await p.innerText("main");
    ok("its heading says Partner", /Partner/.test(top) && !/^Ethan/m.test(top.replace(/Hi Ethan/, "")), top);
    ok("and says no partner is linked", /No partner is linked yet/.test(main), main.slice(0, 200));
    ok("its subtitle isn't \"How you're both doing\"", !/both doing/.test(top) && /Sharing with a partner/.test(top), top);
    await p.evaluate(() => BudgieApp.go("account"));
    const acc = await p.innerText("main");
    ok("Your account lists the partner as None", /Partner\s+None/.test(acc), acc.slice(0, 300));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
