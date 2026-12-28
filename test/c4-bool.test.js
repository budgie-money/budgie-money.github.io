// Run with: node test/c4-bool.test.js
// A tick typed into the sheet by hand ("yes " with a space after it, or "y") is read the same by the sheet's own code and
// the bank feed as by the phones' engine. Before, "yes " was live to the sheet and the bank feed but taken off on the
// phones (round 4 sweep 2's low item 1). Made-up values only.
const makeEnv = require("./fake-gas.js"), B = require("../engine.js"), vm = require("vm"), fs = require("fs"), path = require("path");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra) : ""); };
const env = makeEnv(), c = env.ctx;
vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/BankFeeds.gs"), "utf8"), c, {filename: "BankFeeds.gs"});
const engine = v => B.load({transactions: [{id: "t", date: "2027-01-05", person: "a", amount: 1, deleted: v}], people: [{id: "a", name: "A"}]}, "2027-01-05").transactions.length === 0;
for (const v of [true, "TRUE", "true", "yes", "yes ", " Yes", "y", "Y", "1", " 1 ", false, "", "no", "0", "maybe", null, undefined]) {
  const e = engine(v);
  ok("sheet reads " + JSON.stringify(v) + " as the engine does (" + e + ")", c.toBoolCell_(v) === e, c.toBoolCell_(v));
  ok("bank feed reads " + JSON.stringify(v) + " as the engine does (" + e + ")", c.bankTrue_(v) === e, c.bankTrue_(v));
}
console.log(fails ? "c4-bool: " + fails + " failed, " + passes + " passed" : "c4-bool: All " + passes + " passed");
process.exit(fails ? 1 : 0);
