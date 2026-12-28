// The first moment of opening Budgie is already in your look: boot.js puts the saved colours on the page before the rest
// of Budgie loads, with or without the picture of Home. Before, with the fingerprint lock on (no picture) the page started
// in the standard light colours and then turned dark; and with "match your phone", a picture saved in the day was shown in
// light colours after the phone had gone dark. Each check holds engine.js back to see what's on screen meanwhile.
// Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 400) : ""); };
const origin = new URL(links.ethan).origin + "/";
(async () => {
  const browser = await chromium.launch();
  try {
    for (const [name, look, scheme, then, extra] of [
      ["dark, with the fingerprint lock", {mode: "dark"}, "light", "light", "lock"],
      ["Monster hunter, with the fingerprint lock", {special: "hunter"}, "light", "light", "lock"],
      ["match your phone, and the phone has gone dark", {mode: "system"}, "light", "dark"],
      ["match your phone, and the phone has gone light", {mode: "system"}, "dark", "light"],
      ["light, on a dark phone", {mode: "light"}, "dark", "dark"],
      ["Easy read and larger text", {mode: "dark", easy: true, size: "larger"}, "light", "light", "lock"],
      ["Show and tell", {mode: "dark"}, "light", "light", "demo"]]) {
      const ctx = await browser.newContext({viewport: {width: 360, height: 740}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London", colorScheme: scheme}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(t => { Object.assign(BudgieApp.S.prefs, {mode: "light", colour: "", special: "", easy: false, size: "normal"}, t, {_local: true}); localStorage.setItem("budgie.prefs", JSON.stringify(BudgieApp.S.prefs)); BudgieApp.go("today"); }, look);
      await p.waitForTimeout(1600);
      // what the look should be, from the running app: the page's colours with the phone as it will be
      await p.emulateMedia({colorScheme: then}); await p.evaluate(() => BudgieApp.render()); await p.waitForTimeout(100);
      const want = await p.evaluate(() => ({bg: getComputedStyle(document.documentElement).backgroundColor, fs: getComputedStyle(document.body).fontSize + " " + document.body.currentCSSZoom, easy: document.body.classList.contains("easy")}));
      const std = "rgb(243, 245, 248)";
      if (extra === "lock") await p.evaluate(() => localStorage.setItem("budgie.lock", JSON.stringify({id: "made-up", at: 1})));
      if (extra === "demo") await p.evaluate(() => { const x = JSON.parse(localStorage.getItem("budgie.prefs")); x.demo = true; localStorage.setItem("budgie.prefs", JSON.stringify(x)); });
      const p2 = await ctx.newPage(); await p2.emulateMedia({colorScheme: then});
      await p2.route(/engine\.js$/, async r => { await new Promise(res => setTimeout(res, 1500)); r.continue().catch(() => {}); });
      p2.goto(origin).catch(() => {}); await p2.waitForTimeout(600);
      const got = await p2.evaluate(() => ({bg: getComputedStyle(document.documentElement).backgroundColor, fs: getComputedStyle(document.body).fontSize + " " + document.body.currentCSSZoom, easy: document.body.classList.contains("easy"), app: !!window.BudgieApp, meta: document.querySelector('meta[name="theme-color"]').content}));
      ok(name + ": checked before Budgie itself has loaded", !got.app, got);
      if (extra === "demo") ok(name + ": its look isn't put on the page (Show and tell has its own)", got.bg === std, got);
      else {
        ok(name + ": the page is already in the look's colours", got.bg === want.bg && got.bg !== (then === "dark" && look.mode !== "light" ? std : ""), {got, want});
        ok(name + ": and its text size and Easy read", got.fs === want.fs && got.easy === want.easy, {got, want});
        ok(name + ": the phone's top bar matches", /^#/.test(got.meta) && got.meta !== "#EEF1FA" || look.mode === "light" || (look.mode === "system" && then === "light"), got);
      }
      ok(name + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r5s3-boot-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
