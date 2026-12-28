// Round 4 sweep 2: a setting that holds a list (Payday protection's history), edited by hand in the sheet so it has a gap
// in it ([null]), stopped Home, the partner tab and the emails being worked out at all. Run with: node test/r4s2-lists.test.js
const B = require("../engine.js"), fixture = require("./fixture.js"), fs = require("fs"), path = require("path");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ""); };
B.byBalance(true);
const day = "2026-11-12", base = () => { const f = fixture(); f.transactions.push({id: "t1", date: "2026-11-03", person: "ethan", amount: 21, budget: "e-food-b", account: "e-main"}); return f; };
const plain = (() => { const db = B.load(base(), day); return JSON.stringify(B.today(db, "ethan", day).tiles.map(x => x.left)); })();
["payday.netFrom.history", "lisa.guardFrom.history"].forEach(k => {
  ["[null]", "[null,{\"from\":\"2026-10-29\",\"on\":true}]", "[5,\"x\",{}]"].forEach(v => {
    const f = base(); f.settings.push({id: "ethan:" + k, person: "ethan", key: k, value: v});
    let err = null, t = null, s = null; try { const db = B.load(f, day); t = B.today(db, "ethan", day); s = B.summary(db, "ethan", day); B.potCheck(db, "ethan", day); } catch (e) { err = e.message; }
    ok("LIST: " + k + " = " + v + " is worked out", !err && t && s, err);
  });
  const f = base(); f.settings.push({id: "ethan:" + k, person: "ethan", key: k, value: "[null]"});
  ok("LIST: a gap counts as nothing (" + k + ")", JSON.stringify(B.today(B.load(f, day), "ethan", day).tiles.map(x => x.left)) === plain);
});
// the screens that read the same lists on the phone skip the gaps too
const src = fs.readFileSync(path.join(__dirname, "../planning.js"), "utf8") + fs.readFileSync(path.join(__dirname, "../now.js"), "utf8");
ok("LIST: Payday protection's save skips gaps", /h=h\.filter\(function\(x\)\{return !!x&&B\.isIso\(x\.from\);\}\)/.test(src));
ok("LIST: the check-in's weeks are a list of weeks", /Array\.isArray\(w\) \? w\.filter\(function \(x\) \{ return typeof x === "string"; \}\) : \[\]/.test(src));
console.log((fails ? "FAILED " : "ok ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
