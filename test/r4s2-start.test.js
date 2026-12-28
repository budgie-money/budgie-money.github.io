// Round 4 sweep 2: the day you started Budgie (settings "start") typed into the sheet as something that isn't a day. A year
// on its own ("2026"), a time after the day, or words made the app hang for good (the pay months were counted from it a
// day at a time and never reached it); 26/10/2026 gave £NaN. Run with: node test/r4s2-start.test.js
const {spawnSync} = require("child_process"), path = require("path");
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ""); };
// each in a child, so one that hangs fails here instead of hanging the test
const run = (v) => spawnSync(process.execPath, ["-e", `
  const B = require(${JSON.stringify(path.join(__dirname, "../engine.js"))}), f = require(${JSON.stringify(path.join(__dirname, "fixture.js"))})(); B.byBalance(true);
  f.transactions.push({id: "t1", date: "2026-11-03", person: "ethan", amount: 21, budget: "e-food-b", account: "e-main"});
  if (${JSON.stringify(v)} !== null) f.settings.push({id: "ethan:start", person: "ethan", key: "start", value: ${JSON.stringify(v)}});
  const db = B.load(f, "2026-11-12"), t = B.today(db, "ethan", "2026-11-12"), pc = B.potCheck(db, "ethan", "2026-11-12");
  process.stdout.write(JSON.stringify({start: B.startOf(db, "ethan"), t: t.tiles.map(x => [x.name, x.left]), short: pc && pc.short}));`], {timeout: 20000, encoding: "utf8"});
const plain = JSON.parse(run(null).stdout), iso = JSON.parse(run("2026-10-26").stdout);
["2026", "abc", "{", "2026-10-26T00:00"].forEach(v => {
  const r = run(v); let j = null; try { j = JSON.parse(r.stdout); } catch (e) {}
  ok("START: \u201c" + v + "\u201d doesn't hang Budgie", r.status === 0 && !!j, (r.error && r.error.code) || r.stderr.slice(0, 200));
  ok("START: \u201c" + v + "\u201d counts from the first day, as with none set", j && j.start === "2026-10-26" && JSON.stringify(j.t) === JSON.stringify(plain.t));
});
const uk = JSON.parse(run("26/10/2026").stdout || "null");
ok("START: 26/10/2026 is the same day as 2026-10-26, with no £NaN", uk && uk.start === "2026-10-26" && JSON.stringify(uk.t) === JSON.stringify(iso.t) && !/null|NaN/.test(JSON.stringify(uk.t)), uk);
// and the sheet says so, to its own person
const env = makeEnv(), c = env.ctx; c.setup(); const fx = fixture();
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
c.CACHE_ = {}; c.setup();
const call = b => { c.CACHE_ = {}; return JSON.parse(c.handle_(b).text); };
const st = env.sheets.settings._s; st.cells.push(st.cells[0].map(h => ({id: "ethan:start", person: "ethan", key: "start", value: "2026"})[h] || ""));
const iss = call({key: env.props.KEY_ethan}).sheetIssues || [];
ok("START: Ethan is told which row, and what Budgie does meanwhile", iss.some(x => /^Row \d+ of the settings tab has \u201c2026\u201d as the day you started Budgie, which isn't a date Budgie can read\. Type it like 2026-10-26\. Until then Budgie counts from Monday 26 October 2026\.$/.test(x.text)), iss);
ok("START: Sophie isn't told about Ethan's", !(call({key: env.props.KEY_sophie}).sheetIssues || []).length);
console.log((fails ? "FAILED " : "ok ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
