// The UI suites written for the old layout (Today, Money and Add as tabs) run against it: Budgie 2 keeps it one switch
// away (More, "Use the old layout"), stored on the phone as budgie.classic. Require this before using playwright.
const pw = require("playwright");
const launch = pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch = async (...a) => {
  const b = await launch(...a), nc = b.newContext.bind(b);
  b.newContext = async (...x) => { const c = await nc(...x); await c.addInitScript(() => { try { localStorage.setItem("budgie.classic", "true"); } catch (e) {} }); return c; };
  b.newPage = async (...x) => { const c = await b.newContext(...x); return c.newPage(); };
  return b;
};
