// Round 4 sweep 2: a weekly backup put back into a working Budgie (restoreBackup in Extras.gs), in the backup's own format
// (each tab's values, as backupNow writes them). Checks that nothing in the backup is lost or changed (text that looks like
// a number or a formula, your own columns, long ids), that both phones end up with the backup's money exactly, that the
// sheet as it was just before is kept, and what can't come back. Run with: node test/r4s2-restore.test.js
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js");
const vm = require("vm"), fs = require("fs"), path = require("path");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 500) : ""); };
const SHEET = "application/vnd.google-apps.spreadsheet";
// a small Drive: one private folder, spreadsheets made by SpreadsheetApp.create and opened again by id
function fakeDrive() {
  let n = 0; const files = {}, made = {};
  const File = (name, parent) => { const f = {id: "f" + (++n), name, parent, trashed: false, created: new Date()}; f.api = {getId: () => f.id, getName: () => f.name, getMimeType: () => SHEET, getDateCreated: () => f.created, isTrashed: () => f.trashed, setTrashed: v => { f.trashed = !!v; return f.api; }, moveTo: fo => { f.parent = fo._id; return f.api; }}; files[f.id] = f; return f; };
  const folder = {_id: "fold", getName: () => "Budgie backups", getOwner: () => ({getEmail: () => "owner@example.com"}), getSharingAccess: () => "PRIVATE", getEditors: () => [], getViewers: () => [],
    getFiles: () => { const l = Object.values(files).filter(f => f.parent === "fold" && !f.trashed); let i = 0; return {hasNext: () => i < l.length, next: () => l[i++].api}; }};
  const create = nm => {
    const file = File(nm, "root"), tabs = [];
    const Tab = name => { const t = {name, cells: []}; t.api = {getName: () => t.name, setName: x => { t.name = x; return t.api; }, getRange: (r) => ({setValues: v => { v.forEach((row, i) => { t.cells[r - 1 + i] = row.map(x => typeof x === "string" && x[0] === "'" ? x.slice(1) : x); }); }}),
      getDataRange: () => ({getValues: () => { const w = Math.max(1, ...t.cells.map(r => r.length)); return t.cells.map(r => Array.from({length: w}, (_, j) => r[j] === undefined ? "" : r[j])); }})}; return t; };
    tabs.push(Tab("Sheet1"));
    const ss = {setSpreadsheetTimeZone: () => ss, getId: () => file.id, getSheets: () => tabs.map(t => t.api), insertSheet: (name, i) => { const t = Tab(name); tabs.splice(i, 0, t); return t.api; }, deleteSheet: api => { tabs.splice(tabs.findIndex(t => t.api === api), 1); }};
    made[file.id] = {tabs, ss}; return ss;
  };
  return {files, made, create, folder, api: {getFolderById: id => { if (id !== "fold") throw new Error("No folder"); return folder; }, getFileById: id => files[id].api}};
}
function setup() {
  const env = makeEnv(), c = env.ctx, drive = fakeDrive();
  c.MailApp = {sendEmail: () => {}}; c.DriveApp = drive.api; c.DriveApp.Access = {PRIVATE: "PRIVATE"};
  c.SpreadsheetApp.create = drive.create; const live = c.SpreadsheetApp.openById; c.SpreadsheetApp.openById = id => drive.made[id] ? drive.made[id].ss : live(id);
  ["BankFeeds.gs", "Extras.gs"].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script", f), "utf8"), c, {filename: f}));
  c.setup(); const fx = fixture();
  Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
  c.CACHE_ = {}; c.setup(); env.props.BACKUP_FOLDER_ID = "fold";
  const call = b => { c.CACHE_ = {}; return JSON.parse(c.handle_(b).text); };
  return {env, c, drive, call, kE: env.props.KEY_ethan, kS: env.props.KEY_sophie};
}
const day = "2026-11-12";
const {env, c, drive, call, kE, kS} = setup(), B = c.Budgie;
// a month of money: Ethan's payments (one the bank brought in), text that a sheet would turn into something else, a long
// reference id, Sophie's own and a shared one, an IOU repayment, and a setting
call({key: kE, ops: [
  {op: "put", table: "transactions", row: {id: "e1", date: "2026-11-02", person: "ethan", amount: 42.1, budget: "e-food-b", account: "e-food", note: "=1+1 shop"}},
  {op: "put", table: "transactions", row: {id: "e2", date: "2026-11-03", person: "ethan", amount: 9.99, budget: "e-fun", account: "e-main", note: "007"}},
  {op: "put", table: "transactions", row: {id: "e3", date: "2026-11-05", person: "ethan", amount: 18, budget: "e-food-b", account: "e-main", note: "1/2 of the shop", split: "half"}},
  {op: "put", table: "transactions", row: {id: "123456789012345678901", date: "2026-11-06", person: "ethan", amount: 5, budget: "e-fun", account: "e-main", note: "Long id"}},
  {op: "put", table: "settings", row: {id: "ethan:email.sunday", person: "ethan", key: "email.sunday", value: "true"}}
]});
call({key: kS, ops: [{op: "put", table: "transactions", row: {id: "s1", date: "2026-11-04", person: "sophie", amount: 25, budget: "s-food", account: "s-main", note: "Hers"}}]});
c.CACHE_ = {}; c.applyOne_("ethan", {op: "put", table: "transactions", row: {id: "bk-monzo-tx_1", date: "2026-11-07", person: "ethan", amount: 30, budget: "e-food-b", account: "e-main", note: "Tesco", bankId: "tx_1", source: "monzo"}}, Date.now(), "bank", {sys: true});
// Ethan's own columns: one with a heading, one without
{ const sh = env.sheets.transactions._s, w = sh.cells[0].length; sh.cells[0][w] = "My notes"; sh.cells[0][w + 1] = ""; sh.cells.forEach((r, i) => { if (r[0] === "e1") { r[w] = "receipt in drawer"; r[w + 1] = 7; } }); }
env.props.BANK_STATUS_ethan = JSON.stringify({provider: "monzo", fullDone: true, lastSync: Date.now(), applied: {fp: "x", at: Date.now()}});
const sE0 = call({key: kE}), sS0 = call({key: kS});
const money = rows => { const db = B.load(rows, day); return JSON.stringify({bal: B.balances(db, day), e: B.today(db, "ethan", day).tiles.map(x => [x.name, x.left]), s: B.today(db, "sophie", day).tiles.map(x => [x.name, x.left]), between: B.between(db, "ethan", day)}); };
const moneyE0 = money(sE0.rows), moneyS0 = money(sS0.rows);
const name = c.backupNow();
ok("BACKUP: made", name === "Budgie data backup " + c.exTodayIso_());
const backupTabs = Object.values(drive.made).slice(-1)[0].tabs;
const cellsOf = (tabs, t) => (tabs.find(x => x.name === t) || {}).cells;

// after the backup: Ethan logs one by hand, then the sheet goes wrong (rows deleted, an amount wiped, the loans tab deleted)
const late = call({key: kE, ops: [{op: "put", table: "transactions", row: {id: "e-late", date: "2026-11-08", person: "ethan", amount: 3.5, budget: "e-fun", account: "e-main", note: "Cash"}}]});
// (a phone offline since before the damage, with a change to e2's note waiting to go)
const offline = {op: "put", table: "transactions", row: Object.assign({}, sE0.rows.transactions.find(r => r.id === "e2"), {note: "007 film", _base: +sE0.rows.transactions.find(r => r.id === "e2").updated, _changed: ["note"]})};
{ const sh = env.sheets.transactions._s, h = sh.cells[0]; sh.cells = sh.cells.filter(r => !["e3", "s1"].includes(r[0])); sh.cells.find(r => r[0] === "e1")[h.indexOf("amount")] = ""; }
delete env.sheets.loans;
ok("DAMAGE: the sync stops while the loans tab is missing", call({key: kE}).ok === false);

// restoring: without a name, it lists the backups and changes nothing
const before = JSON.stringify(env.sheets.transactions._s.cells);
ok("NAME: without a name nothing is restored", c.restoreBackup() === null && JSON.stringify(env.sheets.transactions._s.cells) === before && env.logs.some(l => new RegExp("say which backup.*In the folder: " + name).test(l)));
ok("NAME: nor with a name that isn't there", c.restoreBackup("Budgie data backup 1999-01-01") === null && /there's no backup called/.test(env.logs[env.logs.length - 1]));
const res = c.restoreBackup(name);
ok("RESTORE: it says what it did, plainly", res && res.restored === name && env.logs.some(l => /^Restored \u201cBudgie data backup .*\u201d: \d+ rows across \d+ tabs\. The sheet as it was just before is kept as \u201cBudgie data before restore/.test(l) && /reads your last 89 days again/.test(l) && /typed in by hand since then/.test(l)), env.logs.slice(-1));
c.CACHE_ = {};
// every tab is the backup's again, value for value (dates as dates, text as text)
const norm = v => v instanceof Date ? B.parseDate(v) : v === undefined || v === null ? "" : v;
const same = Object.keys(c.SCHEMA).filter(t => t !== "meta").every(t => {
  const b = cellsOf(backupTabs, t), l = env.sheets[t] && env.sheets[t]._s.cells; if (!b || !l) return false;
  const bh = b[0], lh = l[0], ui = lh.indexOf("updated");
  return b.slice(1).length === l.slice(1).length && b.slice(1).every((r, i) => bh.every((h, j) => j === bh.indexOf("updated") || String(norm(r[j])) === String(norm(l[i + 1][lh.indexOf(h, h ? 0 : j)]))));
});
ok("RESTORE: every tab is the backup's again, value for value", same);
const tx = id => env.sheets.transactions._s.cells.find(r => String(r[0]) === id), th = env.sheets.transactions._s.cells[0];
ok("RESTORE: text that looks like a formula, a number or a date stays text", tx("e1")[th.indexOf("note")] === "=1+1 shop" && tx("e2")[th.indexOf("note")] === "007" && tx("e3")[th.indexOf("note")] === "1/2 of the shop");
ok("RESTORE: a long reference id keeps every digit", !!tx("123456789012345678901"));
ok("RESTORE: your own columns come back, with and without a heading", th.indexOf("My notes") >= 0 && tx("e1")[th.indexOf("My notes")] === "receipt in drawer" && tx("e1")[th.indexOf("My notes") + 1] === 7);
ok("RESTORE: the deleted tab and rows are back", !!env.sheets.loans && !!tx("e3") && !!tx("s1") && +tx("e1")[th.indexOf("amount")] === 42.1);
ok("RESTORE: the schema version is kept", c.readTable_("meta").rows.some(r => r.key === "schemaVersion" && +r.value === c.SCHEMA_VERSION));
// both phones: everything again, with exactly the backup's money
const sE = call({key: kE, since: late.now}), sS = call({key: kS, since: sS0.now});
ok("PHONES: each fetches everything once", sE.ok && sE.full && sS.ok && sS.full, sE.error);
ok("PHONES: Ethan's money is the backup's, exactly", money(sE.rows) === moneyE0);
ok("PHONES: Sophie's money is the backup's, exactly", money(sS.rows) === moneyS0);
ok("PHONES: nothing for Home's Needs you", !(sE.sheetIssues || []).length && !(sS.sheetIssues || []).length, sE.sheetIssues);
ok("PHONES: Sophie still can't see Ethan's private payments", !sS.rows.transactions.some(r => r.id === "e2"));
// a change made offline before the restore only writes what it changed
const o = call({key: kE, ops: [offline]});
ok("OFFLINE: an offline phone's change saves only its own field", o.ok && tx("e2")[th.indexOf("note")] === "007 film" && +tx("e2")[th.indexOf("amount")] === 9.99);
// what the backup didn't have is kept in the copy made first
const keptFile = Object.values(drive.files).find(f => /^Budgie data before restore /.test(f.name)), kept = drive.made[keptFile.id].tabs;
ok("KEPT: the payment typed in after the backup isn't in the sheet, but is in the copy kept first", !tx("e-late") && cellsOf(kept, "transactions").some(r => r[0] === "e-late"));
for (let i = 0; i < 10; i++) c.backupNow();
ok("KEPT: the weekly backups never put that copy in the bin", !keptFile.trashed);
// the bank feed reads its last 89 days again, and doesn't skip it as a read it's already saved
const st = JSON.parse(env.props.BANK_STATUS_ethan);
ok("BANK: the next read goes back 89 days, and is saved", st.wideNext === true && !st.applied && st.fullDone === true);
// the newest backup of that name is the one put back (two made the same day: the weekly one and one by hand)
const newestTabs = () => { const f = Object.values(drive.files).filter(x => x.name === name && !x.trashed).sort((a, b) => b.created - a.created || (+b.id.slice(1)) - (+a.id.slice(1)))[0]; return drive.made[f.id].tabs; };
let nowMs = Date.now(); Object.values(drive.files).forEach(f => { f.created = new Date(nowMs += 1000); });
const backupTabsN = newestTabs();
// again, from a backup made before a column was added (Budgie 2.4's, with no bankName): put back blank
{
  const b = backupTabsN.find(t => t.name === "transactions"), i = b.cells[0].indexOf("bankName"); b.cells = b.cells.map(r => r.filter((_, j) => j !== i));
  const r2 = c.restoreBackup(name); c.CACHE_ = {};
  const h2 = env.sheets.transactions._s.cells[0];
  ok("OLDER: a backup from before a column was added gets it back, blank", r2 && h2.indexOf("bankName") >= 0 && env.sheets.transactions._s.cells.slice(1).every(r => !r[h2.indexOf("bankName")]) && call({key: kE}).ok);
  ok("OLDER: and the money is still the backup's", money(call({key: kE, full: true}).rows) === moneyE0);
}
// a backup that's lost a column Budgie can't do without isn't put back
{
  const b = backupTabsN.find(t => t.name === "transactions"); b.cells[0][b.cells[0].indexOf("amount")] = "Amount";
  const was = JSON.stringify(env.sheets.transactions._s.cells);
  ok("BROKEN: a backup with no amount heading isn't put back", c.restoreBackup(name) === null && JSON.stringify(env.sheets.transactions._s.cells) === was && /can't be put back as it is, because the transactions tab has no \u201camount\u201d heading/.test(env.logs[env.logs.length - 1]), env.logs.slice(-1));
}
ok("KEYS: both phones' links still work", call({key: kE}).ok && call({key: kS}).ok);
console.log((fails ? "FAILED " : "ok ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
