// Round 4 sweep 2: a bank account matched (settings bank.map.<id>) to an account that isn't yours, a typo typed into the
// sheet say. The bank feed left everything in it out, and Needs you didn't list it as unmatched either, so its money was
// counted nowhere without a word. Run with: node test/r4s2-bankmap.test.js
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ""); };
const env = makeEnv(), c = env.ctx; c.setup(); const fx = fixture();
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
c.CACHE_ = {}; c.setup();
const call = b => { c.CACHE_ = {}; return JSON.parse(c.handle_(b).text); }, kE = env.props.KEY_ethan, kS = env.props.KEY_sophie;
const st = env.sheets.settings._s, add = (id, person, key, value) => st.cells.push(st.cells[0].map(h => ({id, person, key, value})[h] || ""));
add("ethan:bank.map.pot_food", "ethan", "bank.map.pot_food", "e-fodo");      // a typo
add("ethan:bank.map.pot_ok", "ethan", "bank.map.pot_ok", "e-food");          // fine
add("ethan:bank.map.pot_skip", "ethan", "bank.map.pot_skip", "");            // set to be left out: fine
add("ethan:bank.map.pot_hers", "ethan", "bank.map.pot_hers", "s-rent");      // Sophie's account
const iss = (call({key: kE}).sheetIssues || []).filter(x => x.kind === "map");
ok("MAP: a typo is said, with what to do", iss.some(x => /matches a bank account to \u201ce-fodo\u201d, which isn't one of your accounts in Budgie\. Nothing from that bank account is counted until it's put right: match it again on the Bank screen\./.test(x.text)), iss);
ok("MAP: so is one matched to the other one of you's account", iss.some(x => /\u201cs-rent\u201d/.test(x.text)));
ok("MAP: one matched rightly, or left out on purpose, isn't", iss.length === 2);
ok("MAP: Sophie isn't told about Ethan's", !(call({key: kS}).sheetIssues || []).some(x => x.kind === "map"));
console.log((fails ? "FAILED " : "ok ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
