/* Budgie: read-only bank feeds (Monzo for Ethan, Starling for Sophie).

   What it does: every 15 minutes it reads each connected person's payments, pot/Space moves and balances, and
   writes them into the normal tabs (transactions, moves, valuations, exceptions) through the same row path the
   app uses, so phones get them on their next sync.

   Security:
   - Read only. Every request goes through bankHttp_, which only allows GET to api.monzo.com and
     api.starlingbank.com, plus POST to Monzo's /oauth2/token (sign in, refresh) and /oauth2/logout (disconnect).
     Nothing here can move money, write to a feed, upload anything or register a webhook.
   - Starling: only a personal access token with exactly the read scopes Budgie needs is accepted, and they're
     checked again every day.
   - Tokens, refresh tokens, the Monzo client secret and sign-in states live only in the owner's User Properties
     (BANK_TOKEN_<person>, BANK_CLIENT_<person>, BANK_OAUTH_<state>), which editors of the sheet can't open.
     Never in the sheet, a response, a log or an error message. Setting, changing or removing a bank connection
     emails the sheet's owner.
   - Each bank action works only on the caller's own bank (the person their Budgie key belongs to).
   - No webhooks (they can't be authenticated): a time trigger polls (installBankTrigger).

   Set up: see the bank section of BANK-NOTES.md. Run installBankTrigger once. */

var BANK_HOSTS_ = {"api.monzo.com": "monzo", "api.starlingbank.com": "starling"};
var BANK_POST_OK_ = ["https://api.monzo.com/oauth2/token", "https://api.monzo.com/oauth2/logout"];
var MONZO_API_ = "https://api.monzo.com", MONZO_AUTH_ = "https://auth.monzo.com/", STARLING_API_ = "https://api.starlingbank.com";
var STARLING_NEED_ = ["account-list:read", "balance:read", "transaction:read"];
var STARLING_OK_ = ["account-list:read", "balance:read", "transaction:read", "account:read", "savings-goal:read", "space:read"];
var BANK_MAX_STATES_ = 10, BANK_SCOPE_CHECK_ = 86400000, BANK_HISTORY_WINDOW_ = 5 * 60000, BANK_PENDING_DROP_DAYS_ = 7;
var BANK_DAY_ = 86400000, BANK_STATE_LIFE_ = 10 * 60000, BANK_FIRST_WINDOW_ = 20 * 60000, BANK_RECENT_DAYS_ = 35, BANK_WIDE_DAYS_ = 89;
var BANK_NAMES_ = {monzo: "Monzo", starling: "Starling"};
// a food budget, as Peckish sees one (Code.gs)
var BANK_FOOD_ = typeof APP_RULES_ !== "undefined" && APP_RULES_.peckish && APP_RULES_.peckish.food ? APP_RULES_.peckish.food : /food|grocer/i;
// Apps Script stops a run after 6 minutes. A first read of years of history stops reading after this long (from the
// start of the run), saves what it has and carries on from there a minute later, so nothing read is lost
var BANK_READ_BUDGET_ = 3.5 * 60000, BANK_MAX_PAGES_ = 300, BANK_T0_ = 0;
// and saving what was read stops making changes this long after the start, so the run ends well inside the 6 minutes
var BANK_APPLY_STOP_ = 5 * 60000;
// the minute runs that carry on a first import stop after this many failures in a row
var BANK_MINUTE_TRIES_ = 3;
// a run can't last longer than this (Apps Script stops it), so a mark older than this is from a run that was cut off
var BANK_RUN_MAX_ = 6 * 60000;
function bankStart_() { BANK_T0_ = Date.now(); }

// ---------- the only way out to a bank ----------
function bankHttp_(method, url, opts) {
  method = String(method || "get").toLowerCase(); opts = opts || {};
  // the whole address is checked: just a host (no port, no user@ part, no #), then a path and a query
  var m = String(url).match(/^https:\/\/([a-z0-9.-]+)(\/[^?#@\\\s]*)?(\?[^#\s]*)?$/), host = m ? m[1] : "";
  if (!bankHas_(BANK_HOSTS_, host)) throw bankErr_("other", "Budgie only talks to Monzo and Starling");
  var bare = "https://" + host + (m[2] || "");
  if (method !== "get" && !(method === "post" && BANK_POST_OK_.indexOf(bare) >= 0)) throw bankErr_("other", "Budgie only reads from your bank");
  var params = {method: method, muteHttpExceptions: true, followRedirects: false, headers: opts.headers || {}};
  if (opts.form) { params.payload = opts.form; params.contentType = "application/x-www-form-urlencoded"; }
  var r = UrlFetchApp.fetch(url, params), code = r.getResponseCode(), text = r.getContentText(), json = null;
  try { json = text ? JSON.parse(text) : {}; } catch (e) { json = null; }
  var headers = {}; try { headers = r.getHeaders() || {}; } catch (e) {}
  return {code: code, json: json, headers: headers};
}
// Retry-After in seconds or as a date; anything else is ignored, and it's never more than a day
function bankRetryAfter_(h) {
  h = h || {}; var v = String(h["Retry-After"] || h["retry-after"] || "").trim(), n = 0;
  if (/^\d+$/.test(v)) n = +v; else if (v && !isNaN(Date.parse(v))) n = (Date.parse(v) - Date.now()) / 1000;
  return isFinite(n) ? Math.min(86400, Math.max(0, Math.round(n))) : 0;
}
function bankErr_(kind, message, extra) { var e = new Error(message); e.bank = kind; if (extra) for (var k in extra) e[k] = extra[k]; return e; }
function qs_(q) {
  var out = [];
  Object.keys(q || {}).forEach(function (k) { var v = q[k]; if (v === undefined || v === null || v === "") return; (Array.isArray(v) ? v : [v]).forEach(function (x) { out.push(encodeURIComponent(k) + "=" + encodeURIComponent(x)); }); });
  return out.length ? "?" + out.join("&") : "";
}
// an HTTP answer as a bank problem: 401/403 mean reconnect, 429 means slow down
function bankCheck_(r, provider) {
  if (r.code >= 200 && r.code < 300 && r.json) return r.json;
  var name = BANK_NAMES_[provider] || "The bank";
  if (r.code === 401 || r.code === 403) throw bankErr_("reconnect", name + " needs reconnecting", {status: r.code});
  if (r.code === 429) throw bankErr_("backoff", name + " asked Budgie to slow down", {retryAfter: bankRetryAfter_(r.headers)});
  if (r.code === 404) throw bankErr_("missing", name + " couldn't find that", {status: 404});
  throw bankErr_("other", name + " had a problem (" + r.code + ")", {status: r.code});
}

// ---------- secrets (the owner's User Properties) ----------
// Tokens, client secrets and sign-in states are the owner's own: the web app and the triggers run as the owner,
// so they can read them, and they never show in Project Settings. That is not a wall against editors: anyone who
// can edit the sheet can edit this script, and code they add would run as the owner. So the sheet is shared with
// nobody (see BANK-NOTES.md, "Who can see what"). The status (no secrets) is kept with the script's properties.
var BANK_SECRET_RE_ = /^BANK_(TOKEN|TOKEN_NEXT|CLIENT|OAUTH)_/;
function bankProps_(k) { return BANK_SECRET_RE_.test(String(k || "")) ? PropertiesService.getUserProperties() : PropertiesService.getScriptProperties(); }
function bankGet_(k) { var v = bankProps_(k).getProperty(k); if (!v) return null; try { return JSON.parse(v); } catch (e) { return null; } }
function bankSet_(k, v) { bankProps_(k).setProperty(k, JSON.stringify(v)); }
function bankDel_(k) { bankProps_(k).deleteProperty(k); }
// once: secrets an earlier version kept with the script's properties move to the owner's
function bankMoveSecrets_() {
  var sp = PropertiesService.getScriptProperties(), all = sp.getProperties(), up = null;
  Object.keys(all).forEach(function (k) {
    if (!BANK_SECRET_RE_.test(k)) return;
    up = up || PropertiesService.getUserProperties();
    if (!up.getProperty(k)) up.setProperty(k, all[k]);
    sp.deleteProperty(k);
  });
}
function bankStates_() { var all = PropertiesService.getUserProperties().getProperties(), out = []; Object.keys(all).forEach(function (k) { if (/^BANK_OAUTH_/.test(k)) { var v = null; try { v = JSON.parse(all[k]); } catch (e) {} out.push({k: k, v: v}); } }); return out; }
// a short email to the sheet's owner when a bank connection is set, changed or removed (nothing secret in it)
// At most a few in 6 hours for each of you, so changing the bank details over and over (with that person's key) can't
// use up the owner's 100 emails a day, which the Sunday emails need too; the first ones always go.
var BANK_NOTICES_ = 5;
function bankNotify_(p, what) {
  try {
    var cache = null, sent = 0; try { cache = CacheService.getScriptCache(); sent = +(cache.get("banknotice:" + p) || 0); } catch (e) { cache = null; }
    if (sent >= BANK_NOTICES_) return;
    try { if (cache) cache.put("banknotice:" + p, String(sent + 1), 21600); } catch (e) {}
    var to = Session.getEffectiveUser().getEmail(); if (!to) return;
    var who = (byId_("people", p) || {}).name || p, when = Utilities.formatDate(new Date(), tz_(), "d MMM yyyy 'at' HH:mm");
    MailApp.sendEmail({to: to, name: "Budgie", subject: "Budgie: " + who + "'s bank connection changed",
      body: who + "'s bank connection in Budgie: " + what + ", on " + when + "." + (sent + 1 === BANK_NOTICES_ ? " Any more changes in the next few hours won't be emailed." : "") + "\n\nIf that wasn't " + who + ", open the sheet's Apps Script and run newKey(\"" + p + "\") to change their Budgie key, then disconnect the bank in Budgie and connect it again."});
  } catch (e) {}
}
function bankKey_(kind, p) { return "BANK_" + kind + "_" + p; }   // TOKEN, CLIENT (secrets), STATUS (no secrets)
function bankStatus_(p) { return bankGet_(bankKey_("STATUS", p)) || {}; }
// A property holds at most 9 KB, and a status that can't be saved stops every read. Lots of holds waiting, or lots of
// pots with long names, could get near that, so the oldest remembered bills-pot pairs are let go, then the oldest holds
// stop being watched, and long names are cut short first.
var BANK_STATUS_MAX_ = 8000;
function bankBytes_(v) { var t = JSON.stringify(v); try { return encodeURIComponent(t).replace(/%[0-9A-F]{2}/gi, "x").length; } catch (e) { return t.length * 3; } }
function bankFitStatus_(s) {
  if (bankBytes_(s) <= BANK_STATUS_MAX_) return s;
  ["lastError", "note"].forEach(function (k) { if (s[k]) s[k] = String(s[k]).slice(0, 200); });
  (s.payCarry || []).forEach(function (x) { if (x) x.name = String(x.name || "").slice(0, 12); });
  var cut = function (n) { if (bankBytes_(s) > BANK_STATUS_MAX_) (s.accounts || []).forEach(function (a) { if (a && a.name) a.name = Array.from(String(a.name)).slice(0, n).join(""); }); };
  cut(32);
  // (the older bills-pot pairs remembered as left alone go first, oldest first: a read only drops what it can't see)
  var old = s.potOld || {}, oids = Object.keys(old).sort(function (a, b) { var x = String(old[a] || ""), y = String(old[b] || ""); return x < y ? 1 : x > y ? -1 : 0; });
  while (oids.length && bankBytes_(s) > BANK_STATUS_MAX_) delete old[oids.pop()];
  var pend = s.pending || {}, ids = Object.keys(pend).sort(function (a, b) { var x = String((pend[a] || {}).date || ""), y = String((pend[b] || {}).date || ""); return x < y ? 1 : x > y ? -1 : 0; });
  while (ids.length && bankBytes_(s) > BANK_STATUS_MAX_) delete pend[ids.pop()];
  cut(16); cut(6);
  return s;
}
function bankSaveStatus_(p, s) { bankSet_(bankKey_("STATUS", p), bankFitStatus_(s)); }
// anything that could be a secret is blanked out of a message before it's kept or shown
function bankScrub_(p, msg) {
  msg = String(msg || "");
  var tok = bankGet_(bankKey_("TOKEN", p)) || {}, cl = bankGet_(bankKey_("CLIENT", p)) || {};
  [tok.access, tok.refresh, cl.secret].forEach(function (s) { if (s && String(s).length > 3) msg = msg.split(String(s)).join("•••"); });
  return msg.replace(/Bearer\s+\S+/gi, "Bearer •••").replace(/(code|token|secret|refresh_token|access_token|client_secret)=[^&\s]+/gi, "$1=•••").slice(0, 300);
}
function bankRandom_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/[^A-Za-z0-9]/g, ""); }
// Which connection a token belongs to. A disconnect leaves that connection's id behind (BANK_GONE_<person>, no
// secret in it) before it deletes anything, and a refreshed or approved token is checked against it after it's
// saved, so a disconnect always wins, without relying on the lock (LockService doesn't say whether a web app's
// user lock is the same one the triggers get).
function bankConnId_(tok) { return tok ? String(tok.conn || ("legacy-" + (tok.issuedAt || 0))) : ""; }
function bankGone_(p, tok) {
  var id = bankConnId_(tok);
  if (!id || bankGet_(bankKey_("GONE", p)) !== id) return false;
  ["TOKEN", "TOKEN_NEXT"].forEach(function (k) { if (bankConnId_(bankGet_(bankKey_(k, p))) === id) bankDel_(bankKey_(k, p)); });
  return true;
}

// ---------- requests from the app ----------
// every action works only on the caller's own bank: there is no "person" parameter
function bankAction_(me, b) {
  try {
    bankStart_(); bankMoveSecrets_();
    switch (b.action) {
      case "bank.status": return {ok: true, bank: bankStatusFor_(me)};
      case "bank.monzo.setClient": return monzoSetClient_(me, b);
      case "bank.monzo.authUrl": return monzoAuthUrl_(me);
      case "bank.starling.setToken": return starlingSetToken_(me, b);
      case "bank.map": return bankMap_(me, b);
      case "bank.syncNow": return bankSyncNow_(me);
      case "bank.receipts": return bankReceipts_(me, b);
      case "bank.disconnect": return bankDisconnectLocked_(me);
      default: return {ok: false, error: "Unknown bank action"};
    }
  } catch (e) {
    var msg = String(e && e.message || e);
    return {ok: false, error: /^(Exception: )?Lock timeout/i.test(msg) && typeof BUSY_ === "string" ? BUSY_ : bankScrub_(me, msg)};
  }
}
// An on-demand, read-only receipt lookup. It exposes only the caller's own bank and
// its reconciliation references, so a missing charge can be investigated without code.
function bankReceipts_(p,b) {
  var query=String(b.query||"").trim().toLowerCase();
  if(query.length<2||query.length>60)return {ok:false,error:"Use 2 to 60 characters of the merchant name."};
  var lock=bankLock_(); if(!lock.tryLock(1000))return {ok:false,error:"A bank check is running. Try shortly."};
  try {
    var tok=bankGet_(bankKey_("TOKEN",p));if(!tok)return {ok:false,error:"No bank is connected."};
    var data=tok.provider==="monzo"?monzoRead_(p,false,false):starlingRead_(p,false,false), st=bankStatusFor_(p), tables=allTables_(), D=Budgie.load(tables), matches=[];
    data.txns.forEach(function(t){
      if(t.pot||String(t.name||"").toLowerCase().indexOf(query)<0)return;
      var allReceipts=tables.transactions.filter(function(x){return x.person===p&&x.bankId===t.id;}),receipt=allReceipts.filter(function(x){return !bankTrue_(x.deleted);})[0];
      var moveId="bk-"+tok.provider+"-"+t.id,moves=D.moves.filter(function(m){return m.person===p&&!m.dup&&(m.id===moveId||String(m.id).indexOf(moveId+"~")===0);}).map(function(m){return {from:Budgie.accName(D,m.from),to:Budgie.accName(D,m.to),amount:m.amount};});
      var links=tables.exceptions.filter(function(x){var it=D.byId[x.item]||{};return !bankTrue_(x.deleted)&&x.bankId===t.id&&(it.person===p||it.from===p)&&x.action==="paid";}).map(function(x){return (D.byId[x.item]||{}).name||"Planned payment";});
      var ext=st.accounts.filter(function(a){return a.extId===t.acc;})[0], mapped=ext&&ext.mappedTo||"", account=mapped?Budgie.accName(D,mapped):"Unmapped account";
      matches.push({date:t.date,name:String(t.name||""),amount:t.amount,account:account,pending:!!t.pending,declined:!!t.declined,reversed:!!t.reversed,matched:links,moves:moves,removed:!receipt&&allReceipts.some(function(x){return bankTrue_(x.deleted);}),recorded:!!receipt,review:!!receipt&&bankTrue_(receipt.review)});
    });
    matches.sort(function(a,b){return a.date<b.date?1:a.date>b.date?-1:0;});
    return {ok:true,receipts:matches.slice(0,80),limited:matches.length>80,from:bankDate_(bankSince_(false,false)),potErrors:(data.potErrors||[]).map(function(e){return bankScrub_(p,e);})};
  } finally {lock.releaseLock();}
}
function bankStatusFor_(p) {
  var s = bankStatus_(p), tok = bankGet_(bankKey_("TOKEN", p)), cl = bankGet_(bankKey_("CLIENT", p));
  var provider = tok ? tok.provider : cl ? "monzo" : "";
  var maps = {}; readTable_("settings").rows.forEach(function (r) { if (r.person === p && !bankTrue_(r.deleted) && /^bank\.map\./.test(String(r.key))) maps[String(r.key).slice(9)] = String(r.value === undefined || r.value === null ? "" : r.value); });
  var review = 0; readTable_("transactions").rows.forEach(function (r) { if (r.person === p && bankTrue_(r.review) && !bankTrue_(r.deleted)) review++; });
  var approved = tok && tok.provider === "monzo" ? (tok.approvedAt || tok.issuedAt) : 0;
  var props=PropertiesService.getScriptProperties(), maintenance={backupConfigured:!!props.getProperty("BACKUP_FOLDER_ID"),backupLastSuccess:+props.getProperty("BACKUP_LAST_OK")||0,backupLastAttempt:+props.getProperty("BACKUP_LAST_ATTEMPT")||0,backupError:props.getProperty("BACKUP_LAST_ERROR")||""};
  try { var handlers=ScriptApp.getProjectTriggers().map(function(t){return t.getHandlerFunction();});maintenance.bankPoll=handlers.indexOf("bankPoll")>=0;maintenance.backupTrigger=handlers.indexOf("backupNow")>=0; } catch(e) { maintenance.triggersUnknown=true; }
  return {
    provider: provider, connected: !!tok && !s.needsReconnect, needsSetup: !tok, needsReconnect: !!(tok && s.needsReconnect),
    lastSync: s.lastSync || 0, lastError: s.lastError || "", note: s.note || "", waitingForApproval: !!(tok && s.waiting),
    reapproveBy: approved ? Utilities.formatDate(new Date(approved + 90 * BANK_DAY_), tz_(), "yyyy-MM-dd") : "",
    accounts: (s.accounts || []).map(function (a) { return {extId: a.extId, name: a.name, kind: a.kind, balance: a.balance, mappedTo: bankHas_(maps, a.extId) ? maps[a.extId] : null}; }),
    review: review, maintenance: maintenance
  };
}
// The accounts at your bank with money in them that aren't matched to one in Budgie, for the normal sync, so Home can
// say so without the Bank screen being opened first (their money, and moves in and out of them, are counted nowhere).
// Cheap: the saved status (no secrets, no call to the bank) and the settings already read. The bank's first current
// account stands for Main until it's matched, as the feed reads it, so it's never one; nor is one set to be left out
// (mapped to ""). Only ever the caller's own bank: nothing here goes to the partner.
function bankLoose_(p, settingsRows) {
  var s = bankStatus_(p); if (!s || s.needsReconnect || !s.provider || !(s.accounts || []).length) return [];
  var maps = {}; (settingsRows || []).forEach(function (r) { if (r.person === p && !bankTrue_(r.deleted) && /^bank\.map\./.test(String(r.key))) maps[String(r.key).slice(9)] = true; });
  var primary = ((s.accounts || []).filter(function (a) { return a.kind === "main"; })[0] || {}).extId;
  return s.accounts.filter(function (a) { return a && a.extId && a.extId !== primary && !bankHas_(maps, a.extId) && Math.abs(+a.balance || 0) >= 1; })
    .map(function (a) { return {extId: a.extId, name: String(a.name || "An account"), kind: a.kind, balance: Math.round((+a.balance || 0) * 100) / 100}; });
}
// (a setting called bank.map.hasOwnProperty, say, can't break the reads)
function bankHas_(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
function bankTrue_(v) { return v === true || /^(true|yes|y|1)$/i.test(String(v === undefined || v === null ? "" : v).trim()); }

// ---------- Monzo: sign in ----------
function bankRedirect_() { return webAppUrl_(); }
function monzoSetClient_(me, b) {
  var id = String(b.clientId || "").trim(), secret = String(b.clientSecret || "").trim();
  if (!/^oauth2client_[A-Za-z0-9]+$/.test(id)) return {ok: false, error: "That client ID doesn't look right. It starts with oauth2client_."};
  if (!secret || secret.length > 500 || /\s/.test(secret)) return {ok: false, error: "That client secret doesn't look right."};
  // a connection that's working can't be pointed somewhere else: disconnect first
  var tok = bankGet_(bankKey_("TOKEN", me)); if (tok) return {ok: false, error: "Disconnect " + BANK_NAMES_[tok.provider] + " first."};
  var had = !!bankGet_(bankKey_("CLIENT", me));
  bankSet_(bankKey_("CLIENT", me), {id: id, secret: secret});
  bankNotify_(me, had ? "the Monzo app details were changed" : "Monzo app details were added");
  return {ok: true};
}
function monzoAuthUrl_(me) {
  var cl = bankGet_(bankKey_("CLIENT", me)); if (!cl) return {ok: false, error: "Add your Monzo client ID and secret first."};
  var tok = bankGet_(bankKey_("TOKEN", me)); if (tok && (tok.provider !== "monzo" || !bankStatus_(me).needsReconnect)) return {ok: false, error: "Disconnect " + BANK_NAMES_[tok.provider] + " first."};
  var redirect = bankRedirect_(); if (!/\/exec$/.test(redirect)) return {ok: false, error: "The sheet's web app address isn't set up yet."};
  // a one-time random state, kept here for 10 minutes and tied to you (asking again replaces your last one)
  bankStates_().forEach(function (x) { if (!x.v || x.v.person === me) bankDel_(x.k); });
  var state = bankRandom_();
  bankSet_("BANK_OAUTH_" + state, {person: me, state: state, exp: Date.now() + BANK_STATE_LIFE_});
  bankStateSeen_(state, true);
  bankTidyStates_();
  return {ok: true, url: MONZO_AUTH_ + qs_({client_id: cl.id, redirect_uri: redirect, response_type: "code", state: state})};
}
// A sign-in Budgie is waiting for is also noted in the script's cache (by its hash), so the sign-in page, which anyone
// can open, turns away a made-up state without reading the properties: a flood of them can't use up the owner's
// daily allowance of property reads, which every Budgie request needs. (If the cache has lost it, the sign-in says
// it has expired and you start again.)
function bankStateSeen_(state, add) {
  var cache = null; try { cache = CacheService.getScriptCache(); } catch (e) { return true; }
  if (!cache) return true;
  var k = "bankstate:" + keyHash_(state);
  try { if (add) { cache.put(k, "1", Math.ceil(BANK_STATE_LIFE_ / 1000) + 60); return true; } if (add === false) { cache.remove(k); return true; } return !!cache.get(k); } catch (e) { return true; }
}
// expired states go; and there are never more than a handful waiting
function bankTidyStates_() {
  var now = Date.now(), live = [];
  bankStates_().forEach(function (x) { if (!x.v || !(x.v.exp > now)) bankDel_(x.k); else live.push(x); });
  live.sort(function (a, b) { return a.v.exp - b.v.exp; });
  while (live.length > BANK_MAX_STATES_) bankDel_(live.shift().k);
}
// Monzo sends the browser back here (doGet) with ?code=…&state=…
function bankCallback_(q) {
  var page = function (msg) {
    return HtmlService.createHtmlOutput('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Budgie</title>' +
      '<div style="font:17px/1.5 system-ui,sans-serif;max-width:28em;margin:48px auto;padding:0 20px">' + msg + "</div>").setTitle("Budgie");
  };
  bankStart_();
  var expired = "<p>That sign-in link has expired or didn't come from Budgie, so nothing was connected.</p><p>Start again from the Bank screen in Budgie.</p>";
  var state = String(q.state || ""), key = "BANK_OAUTH_" + state.replace(/[^A-Za-z0-9]/g, "");
  // anyone can open this address: one that isn't a sign-in Budgie is waiting for is turned away before it can hold up
  // the bank reads (the lock), read the properties or do anything else
  if (!/^[A-Za-z0-9]{64}$/.test(state) || !bankStateSeen_(state)) return page(expired);
  var pre = bankGet_(key);
  if (!pre || pre.state !== state || !(pre.exp > Date.now())) { if (pre) bankDel_(key); return page(expired); }
  bankMoveSecrets_();
  var lock = bankLock_();
  if (!lock.tryLock(30000)) return page("<p>Budgie is busy reading your bank. Wait a minute, then open this page again (reload it).</p>");
  var p;
  try {
  var st = bankGet_(key);   // read again under the lock, so it can only be used once
  if (st) { bankDel_(key); bankStateSeen_(state, false); }   // a state works once
  if (!st || st.state !== state || !(st.exp > Date.now())) return page(expired);
  p = st.person;
  if (q.error || !q.code) return page("<p>Monzo wasn't connected. You can close this tab and try again from Budgie.</p>");
  var cl = bankGet_(bankKey_("CLIENT", p)); if (!cl) return page("<p>Monzo wasn't connected. Add your client details in Budgie first.</p>");
  // a connection that still works isn't replaced (one that needs reconnecting is)
  var old = bankGet_(bankKey_("TOKEN", p));
  if (old && !bankStatus_(p).needsReconnect) return page("<p>Monzo is already connected. To connect it again, disconnect it in Budgie first.</p>");
  var r = bankHttp_("post", MONZO_API_ + "/oauth2/token", {form: {grant_type: "authorization_code", client_id: cl.id, client_secret: cl.secret, redirect_uri: bankRedirect_(), code: String(q.code)}});
  if (r.code !== 200 || !r.json || !r.json.access_token) {
    var s0 = bankStatus_(p); s0.lastError = "Monzo didn't accept the sign-in. Try again from Budgie."; bankSaveStatus_(p, s0);
    return page("<p>Monzo didn't connect. You can close this tab and try again from Budgie.</p>");
  }
  // reconnecting has to be the same Monzo account as before (a different person's account is turned away)
  var userId = String(r.json.user_id || "");
  if (old && old.userId && userId && old.userId !== userId) {
    try { bankHttp_("post", MONZO_API_ + "/oauth2/logout", {headers: {Authorization: "Bearer " + r.json.access_token}}); } catch (e) {}
    bankNotify_(p, "someone tried to reconnect Monzo with a different Monzo account, and Budgie turned it away");
    return page("<p>That's a different Monzo account from the one Budgie was connected to, so nothing changed.</p><p>To switch accounts, disconnect Monzo in Budgie first.</p>");
  }
  // and a Monzo account that's connected for the other one of you can't be connected for this one too
  if (bankHeldByOther_(p, "monzo", userId, "")) {
    try { bankHttp_("post", MONZO_API_ + "/oauth2/logout", {headers: {Authorization: "Bearer " + r.json.access_token}}); } catch (e) {}
    bankNotify_(p, "someone tried to connect a Monzo account that's already connected for someone else in Budgie, and Budgie turned it away");
    return page("<p>That Monzo account is already connected in Budgie for someone else, so nothing changed.</p>");
  }
  var now = Date.now();
  bankSet_(bankKey_("TOKEN", p), {provider: "monzo", conn: bankRandom_().slice(0, 32), access: r.json.access_token, refresh: r.json.refresh_token || "", expiresAt: now + (+r.json.expires_in || 21600) * 1000, issuedAt: now, approvedAt: 0, userId: userId});
  var s = {provider: "monzo", waiting: true, firstUntil: now + BANK_FIRST_WINDOW_, fullDone: false, accounts: [], lastSync: 0, lastError: ""};
  // payments still waiting for you to check whether they were a shop your partner logged keep waiting
  var s9 = bankStatus_(p); if (old && s9.pending) s.pending = s9.pending;
  bankSaveStatus_(p, s);
  bankNotify_(p, "Monzo was connected");
  bankDel_(bankKey_("TOKEN_NEXT", p));
  } finally { lock.releaseLock(); }
  // Monzo only shares data once it's approved in the Monzo app, and only gives full history in the first few
  // minutes, so try now and then every minute until it works
  try { bankRun_(p); } catch (e) {}
  if (bankStatus_(p).waiting || bankStatus_(p).cursor) bankEnsureMinuteTrigger_();
  return page("<p><b>Budgie is connected to Monzo. You can close this tab.</b></p><p>If the Monzo app asks, approve Budgie there, then Budgie brings in your payments within a minute.</p>");
}
// one bank login is one person's: is this Monzo user (or Starling account holder, or token) connected for someone else?
function bankHeldByOther_(p, provider, who, access) {
  return readTable_("people").rows.some(function (r) {
    if (!r.id || r.id === p) return false;
    return ["TOKEN", "TOKEN_NEXT"].some(function (k) {
      var t = bankGet_(bankKey_(k, r.id));
      return !!t && t.provider === provider && ((!!who && (t.userId === who || t.holder === who)) || (!!access && t.access === access));
    });
  });
}
function monzoAccess_(p) {
  var tok = bankGet_(bankKey_("TOKEN", p)), next = bankGet_(bankKey_("TOKEN_NEXT", p));
  // a refreshed token that couldn't be saved in its usual place last time
  if (next && tok && next.provider === "monzo" && bankConnId_(next) === bankConnId_(tok) && (next.refreshedAt || 0) > (tok.refreshedAt || 0)) { tok = next; try { bankSet_(bankKey_("TOKEN", p), tok); bankDel_(bankKey_("TOKEN_NEXT", p)); } catch (e) {} }
  if (!tok || tok.provider !== "monzo" || bankGone_(p, tok)) throw bankErr_("reconnect", "Monzo isn't connected");
  if (!(tok.expiresAt > Date.now() + 60000)) tok = monzoRefresh_(p, tok);
  return tok;
}
function monzoRefresh_(p, tok) {
  var cl = bankGet_(bankKey_("CLIENT", p));
  if (!cl || !tok.refresh) throw bankErr_("reconnect", "Monzo needs reconnecting");
  var r = bankHttp_("post", MONZO_API_ + "/oauth2/token", {form: {grant_type: "refresh_token", client_id: cl.id, client_secret: cl.secret, refresh_token: tok.refresh}});
  if (r.code === 429) bankCheck_(r, "monzo");
  // Monzo having a bad moment isn't a broken connection: the refresh token still works, so the next poll tries again
  if (!(r.code >= 200 && r.code < 500)) throw bankErr_("other", "Monzo had a problem (" + r.code + "). Budgie tries again soon.");
  if (r.code !== 200 || !r.json || !r.json.access_token) {
    // another read refreshed it a moment ago (each refresh token works once): use the token it saved. It may still be
    // saving it (the phone's Check now and the 15-minute read aren't sure to share a lock), so look twice
    var newer = function () { var cur = bankGet_(bankKey_("TOKEN", p)); return cur && cur.provider === "monzo" && cur.refresh && cur.refresh !== tok.refresh && cur.expiresAt > Date.now() + 60000 ? cur : null; };
    var got = newer(); if (!got) { try { Utilities.sleep(3000); } catch (e) {} got = newer(); }
    if (got && !bankGone_(p, got)) return got;
    throw bankErr_("reconnect", "Monzo needs reconnecting");
  }
  var fresh = {}; Object.keys(tok).forEach(function (k) { fresh[k] = tok[k]; });
  fresh.access = r.json.access_token; fresh.refresh = r.json.refresh_token || tok.refresh; fresh.expiresAt = Date.now() + (+r.json.expires_in || 21600) * 1000; fresh.refreshedAt = Date.now();
  // disconnected (or connected again) while this was on its way: end the new session at Monzo and keep nothing
  var endIt = function () { try { bankHttp_("post", MONZO_API_ + "/oauth2/logout", {headers: {Authorization: "Bearer " + fresh.access}}); } catch (e) {} return bankErr_("reconnect", "Monzo was disconnected"); };
  if (!bankGet_(bankKey_("CLIENT", p)) || bankConnId_(bankGet_(bankKey_("TOKEN", p))) !== bankConnId_(tok) || bankGone_(p, tok)) throw endIt();
  // the old refresh token no longer works, so the new one is saved straight away (tried a few times; the old record
  // stays until the new one is in, and if it can't be, the new one waits in TOKEN_NEXT)
  var saved = false;
  for (var i = 0; i < 3 && !saved; i++) { try { bankSet_(bankKey_("TOKEN", p), fresh); saved = (bankGet_(bankKey_("TOKEN", p)) || {}).refresh === fresh.refresh; } catch (e) { Utilities.sleep && Utilities.sleep(200); } }
  if (!saved) { try { bankSet_(bankKey_("TOKEN_NEXT", p), fresh); } catch (e) {} }
  // a disconnect that landed while it was being saved
  if (bankGone_(p, fresh)) throw endIt();
  return fresh;
}
function monzoGet_(p, path, query) {
  var tok = monzoAccess_(p), url = MONZO_API_ + path + qs_(query);
  var r = bankHttp_("get", url, {headers: {Authorization: "Bearer " + tok.access}});
  if (r.code === 401) { tok = monzoRefresh_(p, tok); r = bankHttp_("get", url, {headers: {Authorization: "Bearer " + tok.access}}); }
  return bankCheck_(r, "monzo");
}

// ---------- Monzo: reading ----------
function bankMinor_(v) { return Math.round(+v || 0) / 100; }
function bankDate_(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? "" : Utilities.formatDate(d, tz_(), "yyyy-MM-dd"); }
// how far back to read: everything (first import), 89 days (after a pot or Space is mapped), or the last 35 days
function bankSince_(full, wide) { return full ? null : new Date(Date.now() - (wide ? BANK_WIDE_DAYS_ : BANK_RECENT_DAYS_) * BANK_DAY_); }
// A first (full) read can stop part-way and carry on next time from where it got to (cursor: account id -> the last
// payment id read, or "start" for an account not read yet; accounts not in it were read to the end). If Monzo stops
// sharing older payments part-way (its 5 minutes are up), what was read is kept (out.cut) rather than thrown away.
// maxPages: how many pages a first read takes in one run, across all accounts (fewer after a run that was cut off)
function monzoRead_(p, full, wide, cursor, deadline, maxPages) {
  var out = {provider: "monzo", accounts: [], txns: [], cursor: null, cut: false, pages: 0}, resuming = !!cursor, stopped = false, cap = maxPages || BANK_MAX_PAGES_;
  // your own current account, and Monzo Flex (a credit account: what you buy on it is owed, not paid from the current
  // account). A joint account (your partner's card spending too) stays out. The current account comes first, so a first
  // read that carries on over several runs has read a repayment's current-account side before its Flex side.
  var all = (monzoGet_(p, "/accounts", {}).accounts || []).filter(function (a) { return a && a.id && !a.closed; });
  var accounts = all.filter(function (a) { return !a.type || a.type === "uk_retail"; }).concat(all.filter(function (a) { return bankFlexType_(a.type); }));
  // Flex is only read from the day you started Budgie: what you bought on it before then was paid for before then
  var flexFrom = accounts.some(function (a) { return bankFlexType_(a.type); }) ? bankStartOf_(p) : "";
  accounts.forEach(function (a) {
    var kind = bankFlexType_(a.type) ? "credit" : "main";
    var bal = monzoGet_(p, "/balance", {account_id: a.id});
    out.accounts.push({extId: a.id, name: a.description && !/^(user|monzoflex)_/.test(a.description) ? a.description : (kind === "credit" ? "Monzo Flex" : "Monzo current account"), kind: kind, balance: bal && bal.balance !== undefined && bal.balance !== null ? bankMinor_(bal.balance) : null});
    var pots = [];
    if (kind === "main") { try { pots = monzoGet_(p, "/pots", {current_account_id: a.id}).pots || []; } catch (e) { if (e.bank !== "missing") throw e; } }
    pots.forEach(function (x) { if (x && x.id && !x.deleted) out.accounts.push({extId: x.id, name: x.name || "Pot", kind: "pot", balance: x.balance !== undefined && x.balance !== null ? bankMinor_(x.balance) : null}); });
    var q = {account_id: a.id, limit: 100, "expand[]": "merchant"};
    // an account a first read already went through to the end only needs its last 35 days
    var whole = full && !(resuming && cursor[a.id] === undefined);
    var since = bankSince_(whole, wide);
    // (Flex: never before the day you started; a day early, as Monzo's times are UTC and Budgie's days are London's)
    if (kind === "credit" && flexFrom) { var ff = new Date(Budgie.addDays(flexFrom, -1) + "T00:00:00Z"); if (!since || since < ff) since = ff; }
    if (since) q.since = since.toISOString();
    if (whole && resuming && cursor[a.id] !== "start") q.since = cursor[a.id];
    // out of time before this account: it starts here next time
    if (whole && (stopped || out.cut)) { (out.cursor = out.cursor || {})[a.id] = q.since && /^tx_/.test(q.since) ? q.since : "start"; return; }
    for (var page = 0; ; page++) {
      var list;
      try { list = monzoGet_(p, "/transactions", q).transactions || []; }
      catch (e) {
        // Monzo stopped sharing older payments part-way through: keep what was read
        if (whole && e && e.bank === "reconnect" && (page > 0 || /^tx_/.test(String(q.since || "")))) { out.cut = true; break; }
        throw e;
      }
      out.pages++;
      list.forEach(function (t) { var n = monzoTxn_(t, a.id, kind === "credit"); if (n) out.txns.push(n); });
      if (list.length < 100) break;
      q.since = list[list.length - 1].id;   // Monzo pages by "since the last id"
      // out of time (or pages) for this run: carry on from here next time
      if (whole && (out.pages >= cap || (deadline && Date.now() > deadline))) { stopped = true; (out.cursor = out.cursor || {})[a.id] = q.since; break; }
      if (!whole && page + 1 >= BANK_MAX_PAGES_) break;
    }
    if (kind === "main") monzoPotCards_(p, pots, out, full || wide);
  });
  return out;
}
// A pot with virtual cards (the Bills pot, say) pays with them from the pot's own ledger account, not the current
// account: those payments are only in the pot's own feed. Its ledger id comes from the pot's moves in the account's
// feed (metadata pot_account_id), and is kept in the status so it's known on a read with no move in it. From the pot's
// feed only its card payments (and their refunds) are taken: its moves are already in the account's feed.
// A pot feed that can't be read (Monzo saying no) is skipped, so the rest of the read still counts; slowing down isn't.
function monzoPotCards_(p, pots, out, wide) {
  var st = bankStatus_(p), known = st.potLedgers && typeof st.potLedgers === "object" ? st.potLedgers : {}, ledgers = {}, have = {};
  out.txns.forEach(function (t) { have[t.id] = true; if (t.pot && t.potAcc && /^acc_/.test(t.potAcc)) ledgers[t.pot] = t.potAcc; });
  pots.forEach(function (x) {
    if (!x || !x.id || x.deleted || !(x.has_virtual_cards === true || x.has_virtual_cards === "true")) return;
    var led = ledgers[x.id] || known[x.id]; if (!led) return;
    (out.potLedgers = out.potLedgers || {})[x.id] = led;
    var q = {account_id: led, limit: 100, "expand[]": "merchant"}, since = bankSince_(false, wide); if (since) q.since = since.toISOString();
    try {
      for (var page = 0; page < BANK_MAX_PAGES_; page++) {
        var list = monzoGet_(p, "/transactions", q).transactions || [];
        out.pages++;
        list.forEach(function (t) {
          var n = monzoTxn_(t, x.id); if (!n || n.pot || n.potMove || have[n.id]) return;
          n.potCard = true; have[n.id] = true; out.txns.push(n);
        });
        if (list.length < 100) break;
        q.since = list[list.length - 1].id;
      }
    } catch (e) {
      if (e && e.bank === "backoff") throw e;
      (out.potErrors = out.potErrors || []).push((x.name || "Pot") + ": " + String(e && e.message || e));
      (out.potFailed = out.potFailed || []).push(x.id);
    }
  });
}
// credit: read from a Monzo Flex account
function monzoTxn_(t, accId, credit) {
  if (!t || !t.id || !t.created) return null;
  var meta = t.metadata || {}, merchant = t.merchant && typeof t.merchant === "object" ? t.merchant : null;
  // (a description is only taken for a pot when it's a pot's id: a payment with a reference like "pot_luck" is a payment)
  var desc = String(t.description || ""), pot = credit ? "" : meta.pot_id || (/^pot_[0-9A-Za-z]{16,}$/.test(desc) && /\d/.test(desc) ? desc : "");
  var minor = Math.round(+t.amount || 0), scheme = String(t.scheme || "");
  // paying Flex off from the app can come with a merchant ("Flex") on both sides, but it's a transfer carrying its Flex
  // plan's id, never a card payment (a Flex card payment is the card scheme, or Flex's virtual card)
  var flexPayoff = !pot && String(t.category || "") === "transfers" && !!meta.monzo_flex_id && scheme !== "mastercard" && !bankTrue_(meta.is_flex_direct_virtual_card_tx);
  // Flex: a card payment (or its refund) on the Flex card, which may come without a merchant
  var card = !flexPayoff && (!!t.merchant || (!!credit && (scheme === "mastercard" || bankTrue_(meta.is_flex_direct_virtual_card_tx))));
  // money between the current account and Flex (a repayment, seen on both): Monzo's own scheme, never a card payment
  var flexMove = !card && !pot && (scheme === "monzo_flex" || !!meta.flex_transaction_type || flexPayoff);
  return {
    id: String(t.id), acc: accId, date: bankDate_(t.created), amount: -minor / 100, pending: !t.settled, declined: !!t.decline_reason,
    name: (merchant && merchant.name) || (t.counterparty && t.counterparty.name) || (pot ? "" : String(t.description || "")),
    category: String(t.category || ""), pot: pot, card: card, load: !!t.is_load, credit: !!credit, flexRepay: flexMove, flexId: String(meta.monzo_flex_id || ""),
    // (a bill paid from a bills pot: the pot it names, the moment, and why a pot's money came out)
    at: Date.parse(t.created) || 0, billsPot: String(meta.bills_pot_id || ""), trigger: String(meta.trigger || ""),
    // (the pot's own ledger account, which a pot's virtual card spends from; and whether this is money into or out of a pot)
    potAcc: String(meta.pot_account_id || ""), potMove: t.scheme === "uk_retail_pot" || !!meta.pot_deposit_id || !!meta.pot_withdrawal_id
  };
}
// Monzo Flex's account type (uk_monzo_flex); a joint account or anything else isn't
function bankFlexType_(type) { return String(type || "") === "uk_monzo_flex"; }
// the day you started Budgie (the setting "start"; the engine's own default if there isn't one)
function bankStartOf_(p) {
  var rows = readTable_("settings").rows.filter(function (r) { return r.person === p && !bankTrue_(r.deleted); });
  return Budgie.startOf(Budgie.load({settings: rows}), p);
}

// ---------- Starling ----------
function starlingSetToken_(me, b) {
  var token = String(b.token || "").trim();
  if (!token || token.length < 20 || token.length > 4000 || /\s/.test(token)) return {ok: false, error: "That doesn't look like a Starling access token."};
  var tok = bankGet_(bankKey_("TOKEN", me)); if (tok) return {ok: false, error: "Disconnect " + BANK_NAMES_[tok.provider] + " first."};
  var chk = starlingScopes_(token);
  if (!chk.ok) return {ok: false, error: chk.error};
  if (bankHeldByOther_(me, "starling", chk.holder, token)) {
    bankNotify_(me, "someone tried to connect a Starling account that's already connected for someone else in Budgie, and Budgie turned it away");
    return {ok: false, error: "That Starling account is already connected in Budgie for someone else."};
  }
  bankSet_(bankKey_("TOKEN", me), {provider: "starling", conn: bankRandom_().slice(0, 32), access: token, scopes: chk.scopes, holder: chk.holder, issuedAt: Date.now()});
  bankSaveStatus_(me, {provider: "starling", accounts: [], lastSync: 0, lastError: "", fullDone: false, scopeCheckedAt: Date.now()});
  bankNotify_(me, "Starling was connected");
  // the token is fine and kept; if the first read fails, the next one (every 15 minutes, or Sync now) tries again
  var res = bankRun_(me);
  return res.ok ? {ok: true} : {ok: true, note: res.error};
}
// what a Starling token can do: only the read scopes Budgie uses, each one exactly
function starlingScopes_(token) {
  var r = bankHttp_("get", STARLING_API_ + "/api/v2/identity/token", {headers: {Authorization: "Bearer " + token, Accept: "application/json"}});
  if (r.code === 401 || r.code === 403) return {ok: false, gone: true, error: "Starling didn't accept that token. Check you copied all of it."};
  if (r.code !== 200 || !r.json) return {ok: false, error: "Couldn't check that token with Starling (" + r.code + "). Try again in a minute."};
  var scopes = r.json.scopes;
  if (!Array.isArray(scopes) || !scopes.length) return {ok: false, error: "Starling didn't say what that token can do, so Budgie can't be sure it's read-only. Make a new token with only the read boxes ticked."};
  var extra = scopes.filter(function (s) { return typeof s !== "string" || !/^[a-z-]+:read$/.test(s) || STARLING_OK_.indexOf(s) < 0; });
  if (extra.length) return {ok: false, error: "That token can do more than Budgie needs (" + extra.map(String).join(", ").slice(0, 200) + "). For safety make a new one with only these boxes ticked: " + STARLING_OK_.join(", ") + "."};
  var missing = STARLING_NEED_.filter(function (s) { return scopes.indexOf(s) < 0; });
  if (missing.length) return {ok: false, error: "That token is missing " + missing.join(", ") + ". Make a new one with those boxes ticked too."};
  return {ok: true, scopes: scopes.slice().sort(), holder: typeof r.json.accountHolderUid === "string" ? r.json.accountHolderUid : ""};
}
// Starling turns away requests that come too quickly. A first read is many of them (a feed window per 90 days, for the
// account and each spending Space), so they're spaced out, and a short "slow down" is waited out where it happened
// instead of giving up the whole read (which, started again from scratch, would only be turned away again)
var STARLING_GAP_MS_ = 400, STARLING_TRIES_ = 4, STARLING_WAIT_MAX_S_ = 20, STARLING_FIRST_DAYS_ = 400, STARLING_LAST_ = 0;
function starlingPace_() {
  var gap = STARLING_LAST_ + STARLING_GAP_MS_ - Date.now();
  if (gap > 0) { try { Utilities.sleep(gap); } catch (e) {} }
  STARLING_LAST_ = Date.now();
}
function starlingGet_(p, path, query, optional) {
  var tok = bankGet_(bankKey_("TOKEN", p)); if (!tok || tok.provider !== "starling") throw bankErr_("reconnect", "Starling isn't connected");
  var r;
  for (var i = 0; ; i++) {
    starlingPace_();
    r = bankHttp_("get", STARLING_API_ + path + qs_(query), {headers: {Authorization: "Bearer " + tok.access, Accept: "application/json"}});
    if (r.code !== 429 || i >= STARLING_TRIES_ - 1) break;
    // (a longer wait than that is left to the next read, as before)
    var wait = bankRetryAfter_(r.headers) || 3 * (i + 1); if (wait > STARLING_WAIT_MAX_S_) break;
    try { Utilities.sleep(wait * 1000); } catch (e) { break; }
  }
  // something the token wasn't given a box for (Spaces, say) is skipped rather than treated as a broken connection
  if (optional && (r.code === 403 || r.code === 404)) return null;
  return bankCheck_(r, "starling");
}
function starlingRead_(p, full, wide) {
  var out = {provider: "starling", accounts: [], txns: []}, now = new Date();
  // pounds only: a euro or dollar account's amounts would be read as pounds
  var accounts = (starlingGet_(p, "/api/v2/accounts").accounts || []).filter(function (a) { return a && a.accountUid && (!a.currency || String(a.currency).toUpperCase() === "GBP"); });
  accounts.forEach(function (a) {
    var uid = a.accountUid, bal = starlingGet_(p, "/api/v2/accounts/" + encodeURIComponent(uid) + "/balance") || {};
    var money = function (x) { return x && x.minorUnits !== undefined ? bankMinor_(x.minorUnits) : null; };
    var b = money(bal.effectiveBalance); if (b === null) b = money(bal.clearedBalance); if (b === null) b = money(bal.amount);
    out.accounts.push({extId: uid, name: a.name || (a.accountType === "PRIMARY" ? "Starling account" : "Starling " + String(a.accountType || "account").toLowerCase()), kind: "main", balance: b});
    // spaces: every uid a Space goes by (its own and its category's) -> the Space; own: the account's own uids
    var spaces = {}, cats = [a.defaultCategory], catExt = {}, own = {}, names = {};
    own[uid] = true; if (a.defaultCategory) own[a.defaultCategory] = true;
    var goals = starlingGet_(p, "/api/v2/account/" + encodeURIComponent(uid) + "/savings-goals", null, true);
    ((goals && (goals.savingsGoalList || goals.savingsGoals)) || []).forEach(function (g) {
      var id = g.savingsGoalUid || g.uid; if (!id || /RESTORING|DELETED/i.test(String(g.state || ""))) return;
      spaces[id] = id; out.accounts.push({extId: id, name: g.name || "Space", kind: "space", balance: money(g.totalSaved)});
    });
    var sp = starlingGet_(p, "/api/v2/account/" + encodeURIComponent(uid) + "/spaces", null, true);
    ((sp && sp.spendingSpaces) || []).forEach(function (s) {
      var id = s.spaceUid || s.categoryUid; if (!id || bankHas_(spaces, id)) return;
      spaces[id] = id; if (s.categoryUid) spaces[s.categoryUid] = id;
      out.accounts.push({extId: id, name: s.name || "Space", kind: "space", balance: money(s.balance)}); cats.push(s.categoryUid || id);
      catExt[s.categoryUid || id] = id;
    });
    ((sp && sp.savingsGoals) || []).forEach(function (g) { var id = g.savingsGoalUid || g.uid; if (id && !bankHas_(spaces, id)) { spaces[id] = id; out.accounts.push({extId: id, name: g.name || "Space", kind: "space", balance: money(g.totalSaved)}); } });
    // (two Spaces with the same name: neither is known by its name)
    var seenName = {}; out.accounts.forEach(function (x) { if (x.kind !== "space" || !bankHas_(spaces, x.extId)) return; var k = starlingSpaceKey_(x.name); if (!k) return; if (bankHas_(seenName, k)) delete names[k]; else names[k] = x.extId; seenName[k] = true; });
    // the feed, in 90-day windows (all of it the first time, the last two weeks after that)
    // (the first time, the last 400 days at most: enough for a year's trends, and far fewer requests than all of it)
    var first = now.getTime() - STARLING_FIRST_DAYS_ * BANK_DAY_, made = a.createdAt && !isNaN(new Date(a.createdAt)) ? new Date(a.createdAt).getTime() : first;
    var from = full ? new Date(Math.max(first, made)) : bankSince_(false, wide);
    cats.forEach(function (cat, ci) {
      if (!cat) return;
      var accFor = ci === 0 ? uid : cat;   // a spending Space's payments belong to that Space
      for (var t0 = from.getTime(), guard = 0; t0 < now.getTime() && guard < 80; t0 += 90 * BANK_DAY_, guard++) {
        var t1 = Math.min(now.getTime(), t0 + 90 * BANK_DAY_);
        var feed = starlingGet_(p, "/api/v2/feed/account/" + encodeURIComponent(uid) + "/category/" + encodeURIComponent(cat) + "/transactions-between",
          {minTransactionTimestamp: new Date(t0).toISOString(), maxTransactionTimestamp: new Date(t1).toISOString()}, ci > 0);
        // a payment belongs to the Space whose category it's in, when Starling says so (else to where it was read from)
        ((feed && feed.feedItems) || []).forEach(function (f) { var at = f.categoryUid && bankHas_(catExt, f.categoryUid) ? catExt[f.categoryUid] : f.categoryUid === a.defaultCategory ? uid : accFor, n = starlingTxn_(f, at, spaces, own, at !== uid, names); if (n) out.txns.push(n); });
      }
    });
  });
  return out;
}
// A move between the account and one of its Spaces is listed in both feeds. The account's side (or, between two
// Spaces, the side it left from) is the move; the other side is left out, so it's never also a payment, or money in
// that could be taken for the pay. A move to a Space Budgie can't see (a box not ticked) isn't spending either.
// fromSpace: read from a spending Space's own feed (accId is that Space)
// names: each Space's name (as starlingSpaceKey_ has it) -> the Space. A move Starling lists with an id that isn't the
// Space's own, but by the Space's name, is still a move to that Space (Starling's types for these vary)
function starlingSpaceKey_(name) { return bankMerchantKey_(String(name || "").replace(/&/g, " and ")); }
function starlingTxn_(f, accId, spaces, own, fromSpace, names) {
  if (!f || !f.feedItemUid) return null;
  var status = String(f.status || "").toUpperCase(), dir = String(f.direction || "").toUpperCase(), minor = Math.round(+((f.amount || {}).minorUnits) || 0);
  if (/^(UPCOMING|ACCOUNT_CHECK)$/.test(status)) return null;
  own = own || {};
  var cp = String(f.counterPartyUid || ""), internal = /INTERNAL_TRANSFER/i.test(String(f.source || "")), toSpaceType = /SAVINGS_GOAL|CATEGORY|SPACE/i.test(String(f.counterPartyType || ""));
  var other = cp && bankHas_(spaces, cp) && spaces[cp] !== accId ? spaces[cp] : "";
  var nk = !other && names && (internal || toSpaceType) ? starlingSpaceKey_(f.counterPartyName) : "";
  if (nk && bankHas_(names, nk) && names[nk] !== accId) other = names[nk];
  var pot = other && (internal || toSpaceType) ? other : "";
  if (fromSpace && (internal || other || own[cp]) && !(pot && dir === "OUT")) return null;
  if (!pot && internal && (own[cp] || toSpaceType)) return null;
  return {
    id: String(f.feedItemUid), acc: accId, date: bankDate_(f.transactionTime || f.settlementTime || f.updatedAt), amount: (dir === "IN" ? -1 : 1) * minor / 100,
    // (a direct debit Starling is trying again hasn't taken the money yet: it waits, as a hold does; a payment that was
    // scheduled and then cancelled never went, so it's taken off like a refused one)
    pending: status === "PENDING" || status === "RETRYING", declined: status === "DECLINED" || status === "UPCOMING_CANCELLED", reversed: status === "REVERSED",
    name: pot ? "" : String(f.counterPartyName || f.reference || ""), category: String(f.spendingCategory || "").toLowerCase(), pot: pot,
    card: /MASTER_CARD|CARD/i.test(String(f.source || "")), load: false
  };
}

// ---------- mapping ----------
function bankMap_(me, b) {
  var extId = String(b.extId || ""), acc = b.account === null || b.account === undefined ? "" : String(b.account);
  var s = bankStatus_(me);
  var ext = (s.accounts || []).filter(function (a) { return a.extId === extId; })[0];
  if (!extId || !ext) return {ok: false, error: "That isn't one of your bank accounts."};
  if (acc) {
    var a = byId_("accounts", acc); if (!a || a.owner !== me || bankTrue_(a.deleted)) return {ok: false, error: "That isn't one of your accounts in Budgie."};
    // credit (Flex) is what you owe, not money you have: it only goes with a credit account in Budgie, and the other way round
    if ((ext.kind === "credit") !== (a.kind === "credit")) return {ok: false, error: ext.kind === "credit" ? "Choose a credit account in Budgie for " + (ext.name || "this") + "." : "A credit account in Budgie is only for a credit account at the bank."};
    // one Budgie account is one account at the bank: two pots read as one would leave it with only one of their balances
    // each day (whichever was saved last), and moves between them would be moves from it to itself
    var other = null;
    readTable_("settings").rows.forEach(function (r) {
      if (other || r.person !== me || bankTrue_(r.deleted) || !/^bank\.map\./.test(String(r.key)) || String(r.value) !== acc) return;
      var x = String(r.key).slice(9); if (x === extId) return;
      other = (s.accounts || []).filter(function (y) { return y.extId === x; })[0] || null;
    });
    // (and until your current account at the bank is matched, it stands for your main account in Budgie, so a pot or Space
    // matched to your main account would be read as it too)
    var primary = (s.accounts || []).filter(function (y) { return y.kind === "main"; })[0];
    if (!other && primary && primary.extId !== extId) {
      var mapped = readTable_("settings").rows.some(function (r) { return r.person === me && !bankTrue_(r.deleted) && String(r.key) === "bank.map." + primary.extId; });
      if (!mapped && acc === Budgie.mainOf(Budgie.load(allTables_()), me)) return {ok: false, error: (a.name || "Your main account") + " is already matched to " + (primary.name || "your current account") + ". Choose a different one."};
    }
    if (other) return {ok: false, error: (a.name || "That account") + " is already matched to " + (other.name || "another account at the bank") + ". Choose a different one, or set " + (other.name || "that one") + " to Ignore it first."};
  }
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  // (one taken off in the sheet is brought back: it's the mapping you've just chosen)
  try { applyOne_(me, {op: "put", table: "settings", row: {id: me + ":bank.map." + extId, person: me, key: "bank.map." + extId, value: acc, deleted: false}}, Date.now(), me); SpreadsheetApp.flush(); }
  finally { lock.releaseLock(); }
  // the next read goes back further, so moves to a pot you've just mapped come in: bankRun_ sees the mapping row is
  // newer than its last wide read (the status isn't changed here, so this can't undo a read finishing meanwhile)
  return {ok: true};
}

// ---------- running an import ----------
// at most one "Check now" every 30 seconds each: every read uses the owner's daily allowance of requests, which the
// 15-minute reads of both of you share (kept in the script's cache, so it never rewrites the status)
function bankTooSoon_(me, what, gap) {
  var cache = null, last = 0, now = Date.now();
  try { cache = CacheService.getScriptCache(); last = +(cache.get("bank" + what + ":" + me) || 0); } catch (e) { cache = null; }
  if (last && now - last < gap && now >= last) return true;
  try { if (cache) cache.put("bank" + what + ":" + me, String(now), Math.ceil(gap / 1000) + 30); } catch (e) {}
  return false;
}
function bankSyncNow_(me) {
  var tok = bankGet_(bankKey_("TOKEN", me)); if (!tok) return {ok: false, error: "No bank is connected."};
  if (bankTooSoon_(me, "sync", 30000)) return {ok: false, error: "Budgie checked a moment ago. Try again in half a minute."};
  var res = bankRun_(me);
  return res.ok ? {ok: true, added: res.added, updated: res.updated} : {ok: false, error: res.error};
}
// reads the bank and writes what's new; never throws (problems go into the status)
// how far back to read is decided here, inside the lock, from the status (everything until the first full read worked)
// one lock for everything that reads or changes a bank connection (reading, signing in, disconnecting)
// It's the owner's user lock: the web app runs as the owner and so do the triggers, so phone requests and the
// 15-minute poll share it. (A document lock isn't available to a web app, so it can't be used here.)
// Google doesn't document whether "the current user" of a web app run as the owner is the owner, so nothing that
// matters for safety relies on it: a disconnect wins anyway (bankGone_), and two refreshes at once don't break the
// connection (monzoRefresh_). Rows are only ever written under the script lock (bankApply_).
function bankLock_() { return LockService.getUserLock(); }
// what a read brought, in a few bytes ("" if it can't be worked out, and then nothing is skipped)
var BANK_REAPPLY_ = 60 * 60000, BANK_CFG_TABS_ = ["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "settlements", "loans", "amounts", "exceptions"];
function bankHash_(v) { try { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(v))); } catch (e) { return ""; } }
function bankRun_(p) {
  var lock = bankLock_(), s, conn0 = "";
  if (!lock.tryLock(30000)) return {ok: false, error: "The bank is already being read. Try again in a minute."};
  try {
    var tok = bankGet_(bankKey_("TOKEN", p)); if (!tok) return {ok: false, error: "No bank is connected."};
    conn0 = bankConnId_(tok);
    s = bankStatus_(p);
    if (s.backoffUntil && s.backoffUntil > Date.now()) return {ok: false, error: BANK_NAMES_[tok.provider] + " asked Budgie to wait. It tries again by itself at " + Utilities.formatDate(new Date(s.backoffUntil), tz_(), "HH:mm") + "."};
    // a Starling token is checked once a day: if what it can do has changed, it's disconnected
    if (tok.provider === "starling" && !(s.scopeCheckedAt > Date.now() - BANK_SCOPE_CHECK_)) {
      var chk = starlingScopes_(tok.access);
      if (chk.gone) throw bankErr_("reconnect", "Starling needs reconnecting");
      if (chk.ok && JSON.stringify(chk.scopes) === JSON.stringify((tok.scopes || []).slice().sort())) { s.scopeCheckedAt = Date.now(); bankSaveStatus_(p, s); }
      else if (chk.ok || /more than Budgie needs|missing|didn't say/.test(chk.error)) {
        var why = "Starling's token can do something different now, so Budgie disconnected it. Make a new read-only token to connect again.";
        bankDisconnect_(p, why); return {ok: false, error: why};
      }
    }
    // a pot or Space mapped since the last wide read: read further back this time
    var started = Date.now(), mappedAt = 0, setAt = 0;
    readTable_("settings").rows.forEach(function (r) { if (r.person !== p) return; if (+r.updated > setAt) setAt = +r.updated; if (/^bank\.map\./.test(String(r.key)) && +r.updated > mappedAt) mappedAt = +r.updated; });
    // (and after weeks without a read that worked, a bank that kept failing, say: the last 35 days would leave a gap)
    var full = !s.fullDone, wide = !!s.wideNext || mappedAt > (+s.wideAt || 0) || (+s.lastSync > 0 && Date.now() - s.lastSync > (BANK_RECENT_DAYS_ - 7) * BANK_DAY_), note = "", data;
    var cursor = full && s.cursor && typeof s.cursor === "object" ? s.cursor : null, deadline = (BANK_T0_ || started) + BANK_READ_BUDGET_;
    // Apps Script stops a run at 6 minutes, and then nothing after that point happens (not even counting it as a
    // failure). A first read leaves a mark when it starts, taken off when it ends: one still there from a run more than
    // 6 minutes ago was cut off, so this one reads half as much as it did, and it counts as a failed try
    if (full) {
      if (s.runStart && Date.now() - s.runStart > BANK_RUN_MAX_) { s.chunk = Math.max(1, Math.floor((+s.runPages || +s.chunk || BANK_MAX_PAGES_) / 2)); s.minuteFails = (+s.minuteFails || 0) + 1; }
      s.runStart = Date.now(); delete s.runPages; bankSaveStatus_(p, s);
    }
    var read = function (f, w) { return tok.provider === "monzo" ? monzoRead_(p, f, w, f ? cursor : null, f ? deadline : 0, f ? +s.chunk || 0 : 0) : starlingRead_(p, f, w); };
    var lastOf = function (d) { return d.txns.reduce(function (m, t) { return t.date > m ? t.date : m; }, cursor ? String(s.historyTo || "") : ""); };
    // the money in from the last week of a part of a first import that stopped part-way: a payday there could have its
    // pay on either side of where it stopped, so the next part weighs these too (else a pay-sized payment just after
    // could take the place of the pay the part before saw)
    var payTail = function (d) {
      var to = lastOf(d); if (!to) return [];
      var from = Budgie.addDays(to, -7), have = {};
      var tail = d.txns.filter(function (t) { return t && t.amount < 0 && !t.pot && !t.card && !t.load && !t.credit && !t.flexRepay && !t.declined && !t.reversed && t.date >= from; })
        .map(function (t) { have[t.id] = true; return {id: t.id, acc: t.acc, date: t.date, amount: t.amount, name: String(t.name || "").slice(0, 40)}; });
      // (a short part, of a few days, keeps what the part before it carried from that week too)
      var before = cursor && Array.isArray(s.payCarry) ? s.payCarry.filter(function (x) { return x && x.id && !have[x.id] && String(x.date) >= from; }) : [];
      return before.concat(tail).sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : 0; }).slice(-10);
    };
    var cutNote = function (d) { var last = lastOf(d); return "Monzo stopped sharing older payments part-way through, so Budgie has them " + (last ? "up to " + last + " " : "") + "and the last 90 days"; };
    try { data = read(full, wide); }
    catch (e) {
      // Monzo only gives the whole history in the first minutes after approval; later, the last 90 days
      var since = tok.approvedAt || tok.issuedAt || 0;
      if (!(full && tok.provider === "monzo" && e && e.bank === "reconnect" && since && Date.now() > since + BANK_HISTORY_WINDOW_)) throw e;
      data = read(false, true); note = cursor ? cutNote({txns: []}) : "Monzo only lets Budgie read the last 90 days now";
    }
    // the older history Monzo did share is kept, with the last 90 days on top
    if (data.cut) {
      var recent = read(false, true), have = {};
      recent.txns.forEach(function (t) { have[t.id] = true; });
      note = cutNote(data); data = {provider: data.provider, accounts: recent.accounts, txns: data.txns.filter(function (t) { return !have[t.id]; }).concat(recent.txns), potLedgers: recent.potLedgers, potErrors: recent.potErrors, potFailed: recent.potFailed};
    }
    // how much this run read, in case it's cut off while saving it
    if (full && data.pages) { var s8 = bankStatus_(p); if (s8.runStart) { s8.runPages = data.pages; bankSaveStatus_(p, s8); } }
    var more = full && !note && data.cursor && Object.keys(data.cursor).length ? data.cursor : null;
    // a read that stopped part-way can't tell which pending payments have gone, so none are dropped this time; nor can
    // the last part of a carried-on first read (it only covers the time since the part before stopped)
    // (a read from a moment in time only covers part of that first day, so only the days after it count)
    var windowFrom = more || (cursor && !note) ? "9999-12-31" : full && !note ? "" : Budgie.addDays(bankDate_(bankSince_(false, wide || !!note).toISOString()), 1);
    // disconnected, or connected again, while this was reading (Check now and the 15-minute read aren't sure to share
    // the lock): what it read and its status are about a connection that has gone, so they're left out
    var gone = function () { return bankConnId_(bankGet_(bankKey_("TOKEN", p))) !== conn0; };
    if (gone()) return {ok: false, error: "The bank was disconnected while it was being read."};
    // Exactly what the last read brought (same payments and balances, same day, none of your settings changed since):
    // nothing to save, so the tabs aren't read and written again. Each read uses the owner's 90 minutes a day of
    // trigger time, which the budget tabs and the Sunday emails need too. It still saves once an hour, in case a change
    // in the sheet (a new bill, say) changes what the same payments mean. Never for a first import or a read that
    // stopped part-way.
    // (the small tabs that say what payments are: a new account, bill or pay change counts as a change straight away)
    var today0 = Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd"), fp = "";
    if (!full && !note && !s.again && !s.waiting) {
      var cfgAt = 0; BANK_CFG_TABS_.forEach(function (t) { readTable_(t).rows.forEach(function (r) { if (+r.updated > cfgAt) cfgAt = +r.updated; }); });
      // and a payment you've logged yourself since (it may be one the bank brought in already, to link)
      var txAt = 0; readTable_("transactions").rows.forEach(function (r) { if (r.person === p && !r.bankId && !/^bk-/.test(String(r.id)) && +r.updated > txAt) txAt = +r.updated; });
      fp = bankHash_([data.accounts, data.txns, windowFrom, today0, setAt, cfgAt, txAt, wide, Budgie.VERSION]);   // (a new version reads them again)
    }
    var res = fp && s.applied && s.applied.fp === fp && Date.now() - (+s.applied.at || 0) < BANK_REAPPLY_ ? {added: 0, updated: 0, stopped: false, same: true} : bankApply_(p, data, windowFrom, cursor && !note && Array.isArray(s.payCarry) ? s.payCarry : null);
    if (gone()) return {ok: false, error: "The bank was disconnected while it was being read."};
    s = bankStatus_(p);
    if (!res.same) { if (fp && !res.stopped && !res.failed) s.applied = {fp: fp, at: Date.now()}; else delete s.applied; }
    s.provider = tok.provider; s.accounts = data.accounts; s.lastSync = Date.now();
    // (the ledger of each pot with virtual cards, and any pot whose own feed couldn't be read this time)
    if (data.potLedgers) s.potLedgers = Object.assign({}, s.potLedgers || {}, data.potLedgers);
    if (data.potErrors) s.potErrors = data.potErrors; else delete s.potErrors; s.lastError = ""; s.needsReconnect = false; s.backoffUntil = 0; s.backoffN = 0;
    delete s.again; delete s.minuteFails; delete s.runStart; delete s.runPages;
    // ran short of time saving it: the next run (in a minute) reads the same again and does what's left
    if (res.stopped) { s.again = true; if (full) s.note = "Still bringing in your history"; bankEnsureMinuteTrigger_(); }
    else if (more) { s.cursor = more; s.historyTo = lastOf(data); s.payCarry = payTail(data); s.note = "Still bringing in your history"; bankEnsureMinuteTrigger_(); }
    else if (full) { s.fullDone = true; delete s.cursor; delete s.historyTo; delete s.chunk; delete s.payCarry; if (s.note === "Still bringing in your history") s.note = ""; }
    if ((wide || full) && !more && !res.stopped) { s.wideNext = false; s.wideAt = started; }
    if (note) s.note = note;
    if (s.waiting) { s.waiting = false; tok = bankGet_(bankKey_("TOKEN", p)); if (tok && !tok.approvedAt) { tok.approvedAt = Date.now(); bankSet_(bankKey_("TOKEN", p), tok); bankGone_(p, tok); } }
    bankSaveStatus_(p, s);
    return {ok: true, added: res.added, updated: res.updated};
  } catch (e) {
    s = bankStatus_(p); delete s.runStart; delete s.runPages;
    var msg = bankScrub_(p, e && e.message || e);
    // disconnected or connected again while this read was going: it was about the old connection, so it says nothing
    // about the one there is now
    var nowConn = bankConnId_(bankGet_(bankKey_("TOKEN", p)));
    if (conn0 && nowConn !== conn0) return {ok: false, error: msg};
    if (e && e.bank === "reconnect") {
      // waiting for the first approval in the Monzo app is expected for a few minutes
      if (s.waiting && s.firstUntil > Date.now()) { s.lastError = "Waiting for you to approve Budgie in the Monzo app."; }
      else { s.needsReconnect = true; s.waiting = false; s.lastError = msg; }
    } else if (e && e.bank === "backoff") {
      s.backoffN = Math.min(6, (s.backoffN || 0) + 1);
      // (Monzo: skips at least one poll. Starling's limit is a short one, already waited out above, so it's tried again
      // after 5 minutes, then 10, 20 and so on: a "slow down" right after connecting doesn't keep the first read away for long)
      var base = tok && tok.provider === "starling" ? 5 * 60000 : 30 * 60000;
      s.backoffUntil = Date.now() + Math.max((e.retryAfter || 0) * 1000, base * Math.pow(2, s.backoffN - 1));
      s.lastError = msg + ". Budgie tries again by itself at " + Utilities.formatDate(new Date(s.backoffUntil), tz_(), "HH:mm") + ".";
    } else s.lastError = msg;
    bankSaveStatus_(p, s);
    return {ok: false, error: s.lastError || msg};
  } finally { lock.releaseLock(); }
}

// ---------- turning bank data into Budgie rows ----------
// store numbers and references are dropped, so "TESCO STORES 2345" and "TESCO STORES 6789" learn as one
// ("(Peckish)" on a shop Peckish logged isn't part of the shop's name either)
function bankMerchantKey_(name) { return String(name || "").toLowerCase().replace(/[^a-z]+/g, " ").replace(/\b(stores?|ltd|limited|plc|uk|gb|london|www|com|co|peckish)\b/g, " ").replace(/\s+/g, " ").trim(); }
// the shop a payment was at, as the bank names it: a payment you logged and the bank then linked keeps the note you
// gave it, so the bank's name is kept beside it (bankName), and shops are learned and matched by that
function bankShopKey_(x) { return bankMerchantKey_(x && (x.bankName || x.note)); }
// each category's budgets to look for, best first (eating out is food: a takeaway counts in Food, Fun only if there's no Food)
var BANK_CATS_ = {
  groceries: [/food|grocer/i], eating_out: [/food|grocer/i, /eat|takeaway|restaurant|dining/i, /fun/i], transport: [/fuel|petrol/i, /car|transport|travel/i],
  fuel: [/fuel|petrol/i, /car/i], entertainment: [/fun|entertain|going out/i], shopping: [/household|home|shopping/i, /fun/i], lifestyle: [/fun|personal/i],
  personal_care: [/personal/i, /fun/i], holidays: [/holiday|travel/i], gifts: [/gift|christmas|birthday/i], family: [/family/i, /gift/i], home: [/household|home/i],
  bills: [/bill/i], bills_and_services: [/bill/i], charity: [/charity/i, /gift/i], pets: [/pet/i],
  // (Starling's own words for some of them: a takeaway or a coffee out is eating out, so food, as Monzo's eating_out is;
  // a chemist is fun, as a pharmacy is)
  takeaway: [/food|grocer/i, /eat|takeaway|restaurant|dining/i, /fun/i], coffee: [/food|grocer/i, /eat|takeaway|restaurant|dining/i, /fun/i],
  taxi: [/travel|transport/i], car: [/car/i, /fuel|petrol/i], medical: [/personal|health/i, /fun/i], clothes: [/clothes/i, /fun/i]
};
// card: a card payment at a shop (only those fall back to your everyday budget when nothing else knows the shop)
// acc: the Budgie account it was paid from (a shop's history only counts from the same kind of account: a payment from a
// bills pot isn't guessed from what you bought on your card)
// a payment you said is money moved between your own accounts ("Moved to my Rent & bills Space"): the next one with that
// name is too, to or from the same account ("move:<account>"; only one of yours, and not the one it was paid from)
function bankMoveRule_(db, p, name, acc) {
  var key = bankMerchantKey_(name), rule = key ? String(Budgie.setting(db, p, "bank.rule." + key, "") || "") : "", a = Budgie.moveAccOf({budget: rule});
  var row = a ? db.byId[a] : null;
  return row && db.accounts.indexOf(row) >= 0 && row.owner === p && a !== (acc || Budgie.mainOf(db, p)) ? rule : "";
}
function bankGuess_(db, p, name, category, date, card, acc) {
  var mv = bankMoveRule_(db, p, name, acc); if (mv) return {budget: mv, split: "", splitHint: "", rule: true};
  // (a name with no letters in it, or none at all, is no shop: a rule saved for it would take every such payment)
  var key = bankMerchantKey_(name), rule = key ? Budgie.setting(db, p, "bank.rule." + key, "") : "";
  var inPer = Budgie.budgetsIn(db, p, Budgie.periodAt(db, p, date));
  // (never a budget that has nothing this month, Household before it starts say: the payment would show as over at once,
  // whichever way Budgie came to it: a rule, the shop's history, the bank's category or your everyday budget)
  var hasMoney = function (b) { return !(b.amount !== "" && b.amount !== undefined && b.amount !== null && +Budgie.amountAt(db, b, date) <= 0); };
  if (rule) {
    var parts = String(rule).split("|"), b = db.byId[parts[0]], sp = parts[1] ? db.byId[parts[1]] : null;
    // the split is only a hint until you confirm the payment (splitting shares it with your partner)
    // (a shop you've told Budgie about is filed with nothing to check: rule says so)
    // (only a budget that's running on the payment's date: one that has ended counts nothing, so the payment would be
    // lost from every total with nothing to say so. Then the shop is guessed as if it had no rule)
    var running = b && db.budgets.indexOf(b) >= 0 && inPer.indexOf(b) >= 0 && hasMoney(b);
    if (b && b.person === p && running) return {budget: b.id, split: "", splitHint: sp && db.splits.indexOf(sp) >= 0 ? sp.id : "", rule: !(sp && db.splits.indexOf(sp) >= 0)};
    // a payee you said is part of a pooled bill (the flat bills): it's counted against it straight away, with nothing
    // more to ask (its split is the bill's own)
    // (only in its pooled months: a payment from before pooling began is the old way's)
    if (b && b.person === p && db.bills.indexOf(b) >= 0 && Budgie.poolOffer(db, b, date)) return {budget: b.id, split: "", splitHint: "", pool: true};
    if (b && db.bills.indexOf(b) >= 0) return {budget: "", split: "", splitHint: ""};
  }
  // (the budgets you spend from: a "whatever is left" one counts when it's spending money, Sophie's fun say, as on Home,
  // but never one that's saved, a Cash ISA's)
  var buds = inPer.filter(function (b) { return b.mode !== "saving" && !(b.mode === "remainder" && /isa|lisa|saving|pension/.test(String((db.byId[b.account] || {}).kind || ""))) && hasMoney(b); });
  // the last time you filed a payment at this shop yourself
  if (!db.__lastAt) {
    db.__lastAt = {};
    db.transactions.forEach(function (x) {
      if (bankTrue_(x.review) || !x.budget || !(x.amount > 0) || !(x.note || x.bankName)) return;
      var k = bankShopKey_(x), was = db.__lastAt[x.person + "|" + k];
      if (!was || x.date > was.date) db.__lastAt[x.person + "|" + k] = {date: x.date, budget: x.budget, account: x.account || ""};
    });
  }
  var last = key && db.__lastAt[p + "|" + key], main = Budgie.mainOf(db, p), spendy = function (a) { return !a || a === main || ((db.byId[a] || {}).kind === "credit"); };
  if (last && buds.some(function (b) { return b.id === last.budget; }) && (last.account === (acc || "") || (spendy(last.account) && spendy(acc)))) return {budget: last.budget, split: "", splitHint: ""};
  var res = BANK_CATS_[String(category || "").toLowerCase()] || [];
  for (var r = 0; r < res.length; r++) for (var i = 0; i < buds.length; i++) if (res[r].test(String(buds[i].name))) return {budget: buds[i].id, split: "", splitHint: ""};
  // nothing knows this shop: a card payment goes to your everyday spending (your choice in settings "bank.default", or
  // the budget called fun or spending), so every payment is counted somewhere and none waits to be checked
  if (card) {
    var dflt = Budgie.setting(db, p, "bank.default", ""), pick = buds.filter(function (b) { return b.id === dflt; })[0] ||
      buds.filter(function (b) { return /fun|spend/i.test(String(b.name)) && b.mode !== "oneoff"; })[0] || buds.filter(function (b) { return (b.mode || "daily") === "daily"; })[0];
    if (pick) return {budget: pick.id, split: "", splitHint: "", fallback: true};
  }
  return {budget: "", split: "", splitHint: ""};
}
// windowFrom: the first date this read covered ("" for everything), so a pending payment that has vanished from it
// can be told apart from one that's simply older than the read
// payCarry: money in from the end of the part of a first import before this one (only weighed for the pay)
function bankApply_(p, data, windowFrom, payCarry) {
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    CACHE_ = {};
    // (a tab or heading gone from the sheet: nothing is written until it's put back, and the next read brings it all in)
    var layout = typeof sheetLayout_ === "function" ? sheetLayout_() : [];
    if (layout.length) throw bankErr_("sheet", "Budgie didn't save what your bank shows, because your Google Sheet needs putting right first: " + layout[0].text);
    var today = Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd"), db = Budgie.load(allTables_(), today);
    var provider = data.provider, label = BANK_NAMES_[provider], main = Budgie.mainOf(db, p), st = Budgie.startOf(db, p), D = Budgie;
    var extKind = {}; data.accounts.forEach(function (a) { extKind[a.extId] = a.kind; });
    // (Flex from the day you started only: what you bought on it before then was paid for before then)
    data = Object.assign({}, data, {txns: data.txns.filter(function (t) { return !(t && extKind[t.acc] === "credit" && t.date && t.date < st); })});
    // Budgie's accounts by id, from the accounts tab only (not db.byId, which another tab's row could share an id with)
    var accRow = {}; db.accounts.forEach(function (a) { accRow[a.id] = a; });
    // until it's mapped, the bank's first current account stands for your main account (any others wait to be mapped)
    var primary = (data.accounts.filter(function (a) { return a.kind === "main"; })[0] || {}).extId;
    // where each bank account goes: a Budgie account, "" to ignore it, or not set yet
    var maps = {}; db.settings.forEach(function (r) { if (r.person === p && /^bank\.map\./.test(String(r.key))) maps[String(r.key).slice(9)] = String(r.value === undefined || r.value === null ? "" : r.value); });
    // A credit account (Flex) is never the main account: its payments wait until it's mapped to a credit account in
    // Budgie (what's bought on it isn't paid from the current account)
    var accOf = function (ext, forPayment) {
      var credit = extKind[ext] === "credit";
      if (bankHas_(maps, ext)) { var id = maps[ext]; return id && accRow[id] && accRow[id].owner === p && (accRow[id].kind === "credit") === credit ? id : null; }
      return ext === primary || (forPayment && extKind[ext] !== "main" && !credit) ? main : null;
    };
    var rawTx = readTable_("transactions").rows, byBank = {}, byIdRow = {};
    // only your own rows are ever linked to your bank: a row of your partner's that names one of your payments (left
    // by an older version, or typed into the sheet) is neither changed nor lets it hide that payment
    // (a payment's own row the feed took off because you'd logged it yourself as well never stands in for the one
    // you logged: the live row, and then the one you logged, comes first)
    var rank = function (r) { return (bankTrue_(r.deleted) ? 2 : 0) + (/^bk-/.test(String(r.id)) ? 1 : 0); };
    rawTx.forEach(function (r) { if (r.bankId && r.person === p) { var k = String(r.bankId), cur = byBank[k]; if (!cur || rank(r) < rank(cur)) byBank[k] = r; } byIdRow[r.id] = r; });
    var moveRows = {}; readTable_("moves").rows.forEach(function (r) { moveRows[r.id] = r; });
    var used = Object.create(null), usedOcc = {}, newRows = {transactions: [], moves: [], valuations: [], exceptions: [], settlements: []}, updates = [];
    var near = function (a, b) { return Math.abs(a - b) <= 0.0105; };
    // (matching allows a penny either way; what's kept is the bank's amount, to the penny)
    var same = function (a, b) { return Math.abs(a - b) < 0.005; };
    var update = function (t, id, fields) { updates.push({t: t, row: Object.assign({id: id}, fields)}); };
    var create = function (t, row) { newRows[t].push(row); };
    var st0 = bankStatus_(p), pending = st0.pending || {}, seen = {}, partnerId = partnerOf_(p);
    // rows a payment could be the same as, by date, worked out once (a first import can be thousands of payments
    // against thousands of rows). Only ever your own rows: reading your bank never looks at, links or changes
    // anything your partner wrote, so nothing they log can tell them about your payments.
    // (a payment you logged that's linked to a hold this read shows was dropped is free to link to the real charge)
    var inRead = {}; (data.txns || []).forEach(function (t) { if (t && t.id) inRead[t.id] = true; });
    // (a hold on a pot's card, when that pot's own feed couldn't be read this time, wasn't looked for, so it isn't gone: a
    // hold from before Budgie noted where each one was is kept too while any pot's feed couldn't be read)
    var unread = {}; (data.potFailed || []).forEach(function (id) { unread[id] = true; });
    var unseen = function (x) { return x.acc ? !!unread[x.acc] : (data.potFailed || []).length > 0; };
    var dropped = function (id) { var x = pending[id]; return !!x && !inRead[id] && !!x.date && !(windowFrom && x.date < windowFrom) && !unseen(x) && D.diff(x.date, today) > BANK_PENDING_DROP_DAYS_; };
    var linked = function (r) { return r.bankId && !dropped(String(r.bankId)); };
    var candDays = {};
    rawTx.forEach(function (r, i) {
      if (linked(r) || bankTrue_(r.deleted) || /^bk-/.test(String(r.id)) || r.person !== p) return;
      var day = D.parseDate(r.date); if (!day) return;
      (candDays[day] = candDays[day] || []).push({r: r, i: i, pk: r.source === "peckish", a: +r.amount || 0});
    });
    // the same payment logged by hand (to the penny, within 2 days, best if the name matches) or by Peckish (a shop's
    // estimate: the shop's name, within 15% or £5, within 3 days)
    // needName: only one that names the same shop (linking one logged after the bank had it: one you log by hand then
    // is more likely cash, which a card payment of the same amount mustn't swallow)
    // pkOnly: only a Peckish shop
    // every row it could be, each with how alike they are (lower is more alike)
    var dupesOf = function (t, needName, pkOnly) {
      var out = [], words = bankMerchantKey_(t.name).split(" ").filter(function (w) { return w.length > 2; });
      for (var off = -3; off <= 3; off++) (candDays[D.addDays(t.date, off)] || []).forEach(function (c) {
        var r = c.r, a = c.a, dd = Math.abs(off); if (linked(r) || (pkOnly && !c.pk)) return;
        if (c.pk ? (dd > 3 || Math.abs(a - t.amount) > Math.max(5, t.amount * 0.15)) : (dd > 2 || !near(a, t.amount))) return;
        if (!c.noteWords) c.noteWords = bankMerchantKey_(r.note).split(" ");
        var nameHit = words.some(function (w) { return c.noteWords.indexOf(w) >= 0; });
        // a Peckish shop is only an estimate, so it has to name the shop too: otherwise one posted for any amount could
        // take over a nearby payment somewhere else, carrying the bank's amount back to Peckish and hiding the payment
        if ((c.pk || needName) && !nameHit) return;
        out.push({r: r, score: (nameHit ? 0 : 10) + dd + Math.abs(a - t.amount) / 100, i: c.i});
      });
      return out;
    };
    // Which row each payment is linked to is picked over the whole read (below, linkPick), like the bills and the pay:
    // going through the payments in date order, an earlier shop at the same place (Monday's Tesco, already checked as
    // food) would take the Peckish shop posted for Thursday's, and Thursday's payment would come in on its own
    var linkPick = {};
    var findDupe = function (t) { var d = linkPick[t.id]; return d && !used[d.r.id] ? d : null; };
    // link it instead of adding it twice
    // was: the bank's copy you'd already checked (what you said it was for stays)
    var linkDupe = function (t, dupe, was) {
      used[dupe.r.id] = true; byBank[t.id] = dupe.r;
      // the payer's own hand-logged payment is already checked; a Peckish shop still asks them
      var link = {bankId: t.id, review: dupe.r.source === "peckish"};
      // (the bank's name for it, when the note you gave it names it differently: shops are learned by the bank's name)
      if (t.name && bankMerchantKey_(t.name) && bankMerchantKey_(t.name) !== bankMerchantKey_(dupe.r.note) && dupe.r.bankName !== t.name) link.bankName = t.name;
      if (was) { link.review = false; link.budget = was.budget || ""; link.split = was.split || ""; }
      if (!same(+dupe.r.amount, t.amount)) link.amount = t.amount;
      // and its date is the bank's, as the bank's own copy's would have been (a shop logged the day after, or a late-night
      // one the bank dates after midnight): the date decides which week and pay period it counts in
      if (t.date && String(dupe.r.date) !== t.date) link.date = t.date;
      // a shop logged without an account (Peckish's) was paid from the account the bank says (a spending Space, say)
      var acc = accOf(t.acc, true); if (acc && (dupe.r.account === undefined || dupe.r.account === null || dupe.r.account === "")) link.account = acc;
      // and one logged against a pot but paid on credit (Flex) is marked as paid on credit: the pot still has the money,
      // and what's owed goes up (the account you logged it against is kept, as the engine keeps it, alongside)
      else if (acc && accRow[acc] && accRow[acc].kind === "credit" && dupe.r.account !== acc && dupe.r.creditAccount !== acc) link.creditAccount = acc;
      update("transactions", dupe.r.id, link);
    };

    // a planned payday move this matches (to the same place, same amount, within 7 days after payday)
    // the plan can have moved on a little since payday (a bill came in higher), so if nothing matches to the penny,
    // the one planned move to that place within 10% counts
    var paydayMatch = function (to, amount, date, kindRe) {
      var per = D.periodAt(db, p, date), cands = [per, D.prevPeriod(db, p, per)], hit = null, close = [];
      cands.forEach(function (pk) {
        if (hit || !pk || !pk.pay || pk.opening) return; var dd = D.diff(pk.start, date); if (dd < 0 || dd > 7) return;
        var journey=D.paydaySteps(db,p,date,pk);journey.steps.forEach(function (m) {
          if (hit) return; var target=m.account||m.to,acc = accRow[target] || {};
          // (only ever to one of your own accounts: a plan typed in the sheet that names your partner's LISA mustn't
          // turn your Moneybox payment into a move into theirs)
          if (acc.owner !== p || !(to ? target === to : kindRe.test(String(acc.kind)))) return;
          // A person can still make the old gross funding transfer and return the
          // reimbursement separately. Recognise those real facts as well.
          if(m.net&&m.back>0&&same(m.allocation-m.paid,amount)){
            var grossKey='pay:'+pk.start+':'+target;
            if(m.paid>.004)grossKey='net:'+JSON.stringify({v:1,period:pk.start,account:target,offset:m.paid,parts:[{key:grossKey,amount:amount,reverse:false}]});
            hit={key:grossKey,to:target,start:pk.start};return;
          }
          var h = {key:m.key, to:m.to, start:pk.start};
          var expected=journey.enabled?m.remaining:m.amount;
          // (ticked in the app already, then made at the bank: it's that tick, so nothing is added on top)
          if (journey.enabled&&!(expected>0.004)&&m.from===D.mainOf(db,p)&&m.paid>0.004&&Math.abs(m.paid-amount)<=m.paid*0.1){close.push(h);return;}
          if (m.from!==D.mainOf(db,p)||!(expected>0.004))return;
          if (m.net?same(expected,amount):near(expected, amount)) hit = h; else if (!m.net&&Math.abs(expected - amount) <= expected * 0.1) close.push(h);
        });
      });
      return hit || (close.length === 1 ? close[0] : null);
    };
    // your payday ticks: "app" if one was ticked in your app (or the sheet), "bank" if only by the bank feed
    var payTicks = {}; db.moves.forEach(function (m) { if (m.person !== p || !/^pay:/.test(String(m.key || ""))) return; payTicks[m.key] = /^bk-/.test(String(m.id)) && payTicks[m.key] !== "app" ? "bank" : "app"; });
    var putMove = function (t, from, to, amount, key, review, note) {
      var id = "bk-" + provider + "-" + t.id, ex = moveRows[id];
      if (ex && ex.person !== p) { Logger.log("Bank feed skipped moves " + id + ": it isn't " + p + "'s."); return; }
      if (ex) {
        if (bankTrue_(ex.deleted) && ex.by === "bank") {
          var parts = Object.keys(moveRows).filter(function (k) { return (k === id || k.indexOf(id + "~") === 0) && moveRows[k].person === p && moveRows[k].by === "bank"; }).map(function (k) { return moveRows[k]; });
          var total = parts.reduce(function (sum, m) { return sum + (+m.amount || 0); }, 0);
          if (same(total, amount) && parts.every(function (m) { return m.from === from && m.to === to; })) parts.forEach(function (m) { update("moves", m.id, {deleted: false}); });
          else update("moves", id, {deleted: false, amount: amount, from: from, to: to, key: key || "bank:" + t.id});
        }
        else if (!bankTrue_(ex.deleted)) {
          if(!same(+ex.amount,amount)||ex.from!==from||ex.to!==to)update('moves',id,{amount:amount,from:from,to:to});
          else if(/^net:/.test(key||'')&&/^bank:/.test(ex.key||''))update('moves',id,{key:key});
        }return;
      }
      // already ticked in your app: nothing new to add (only your own ticks count: your partner can write any key on
      // a move of theirs, and that mustn't hide one of yours)
      // Ticked by another payment from the bank, though, it's a second move of its own (a top-up the same week, say):
      // it comes in as a move that isn't the payday tick, as two moves with one payday key would count as one
      if (key && /^pay:/.test(key)) {
        if (payTicks[key] === "app") {
          // (the bank's amount is the real one: a single tick in the app takes it, so an account the bank doesn't read,
          // a LISA say, follows the money that really went)
          var tk = db.moves.filter(function (m) { return m.person === p && m.key === key && !/^bk-/.test(String(m.id)) && !m.dup; });
          if (tk.length === 1 && !same(+tk[0].amount, amount) && Math.abs(+tk[0].amount - amount) <= +tk[0].amount * 0.1 + 0.01) update("moves", tk[0].id, {amount: amount});
          return;
        }
        if (payTicks[key] === "bank") key = "bank:" + t.id; else payTicks[key] = "bank";
      }
      // a payday move is dated on payday, unless it landed in the next tax year (a LISA or ISA payment on 6 April for a
      // 1 April payday counts towards the new year's allowance and bonus, as the provider counts it)
      var day = t.date; if (/^pay:/.test(key)) { var pd = D.moveDate(key, t.date); if (D.taxYearStart(pd) === D.taxYearStart(t.date)) day = pd; }
      create("moves", {id: id, date: day, person: p, from: from, to: to, amount: amount, key: key, note: note || "", review: !!review});
    };
    // a pot move that's one To do asked for (moving back what a pot paid for, covering going over, filling a pot or the
    // main account, the payday cover): to the same place, the same amount to the penny, within the last week. It takes
    // that move's key (one row for each part it ticks), so To do counts it as done rather than asking for it again; and
    // one you'd already ticked in your app (within 3 days) isn't added a second time
    var TODO_KEY_ = /^(back|cover|fill|fund|hold|lent|late|refund|goal|sweep|net):|^pay:\d{4}-\d{2}-\d{2}:cover$/, openTodo = null, todoTaken = {}, appTaken = {};
    var todoMatch = function (from, to, amount, date) {
      if (D.diff(date, today) > 7) return null;
      // (looking at it as if no pot move had been made at the bank yet, so one saved under the bank's own key is found too)
      if (openTodo === null) { try { db.looseOff = true; db._c = {}; openTodo = D.todo(db, p, today).filter(function (x) { return x.type === "move" && (!x.payday||x.net) && x.keys && x.keys.length && x.keys.every(function (k) { return TODO_KEY_.test(k.key); }); }); } catch (e) { openTodo = []; } db.looseOff = false; db._c = {}; }
      for (var i = 0; i < openTodo.length; i++) { var it = openTodo[i]; if (!todoTaken[i] && it.from === from && it.to === to && same(it.amount, amount)) { todoTaken[i] = true; return it; } }
      return null;
    };
    // (what one tick in the app saved: its parts, one row each, on the same day between the same two accounts)
    var appTicks = null;
    var appTicked = function (from, to, amount, date) {
      if (appTicks === null) { var g = {}; appTicks = []; db.moves.forEach(function (m) { if (m.dup || m.person !== p || /^bk-/.test(String(m.id)) || !TODO_KEY_.test(String(m.key || ""))) return; var k = (/^net:/.test(m.key||'')?m.id:m.batch || m.date) + "|" + m.from + "|" + m.to; if (!g[k]) { g[k] = {date: m.date, from: m.from, to: m.to, amount: 0}; appTicks.push(g[k]); } g[k].amount += +m.amount || 0; }); }
      for (var i = 0; i < appTicks.length; i++) { var x = appTicks[i]; if (!appTaken[i] && x.from === from && x.to === to && same(x.amount, amount) && Math.abs(D.diff(x.date, date)) <= 3) { appTaken[i] = true; return x; } }
      return null;
    };
    var putTodoMove = function (t, from, to, it, ex) {
      var base = "bk-" + provider + "-" + t.id;
      it.keys.forEach(function (k, i) {
        var id = i ? base + "~" + (i + 1) : base, amount = it.keys.length > 1 ? k.amount : t.amount < 0 ? -t.amount : t.amount;
        if (!i && ex) { update("moves", id, {key: k.key, amount: amount}); return; }
        if (!moveRows[id]) create("moves", {id: id, date: t.date, person: p, from: from, to: to, amount: amount, key: k.key, note: "", review: false});
      });
    };
    // a bill, a regular payment to your partner, or a payment you've already logged between you two
    // (by their id, which is set in the sheet: their name is theirs to change, so "Sam Smith" or "Tesco" could be made
    // to match anyone's payment)
    var partnerWords = bankMerchantKey_(partnerId).split(" ").filter(function (w) { return w.length > 2; });
    var namesPartner = function (t) { return !!partnerWords.length && bankMerchantKey_(t.name).split(" ").some(function (w) { return partnerWords.indexOf(w) >= 0; }); };
    // every planned item a payment could be, each with how alike they are (lower is more alike: the same name first,
    // then the nearer day, then the amount to the penny)
    var bankX = Object.create(null); db.exceptions.forEach(function (x) { if (String(x.id) === "x-" + x.item + "-" + x.date + "-bank-" + p) bankX[x.item + "|" + x.date] = true; });
    // the day an item was planned for: with your own changes to its date, not the bank feed's own (the day it went out),
    // so which payment is which bill is weighed the same however often it's read
    var bankDay = function (x) { return String(x.id) === "x-" + x.item + "-" + x.date + "-bankday-" + p; };
    var planDay = function (o) {
      var d = o.orig;
      ((o.item && db.byItem.exceptions[o.item.id]) || []).forEach(function (x) { if (x.date === o.orig && String(x.action || "").toLowerCase() === "move" && x.newDate && !bankDay(x)) d = x.newDate; });
      return d;
    };
    // a regular payment between you two that came late (up to five weeks, the same amount, not paid yet): it's that
    // payment, not settling up, and it ticks it off
    var latePlanned = function (from, to, amt, date) {
      var hit = null;
      if (!from || !to) return null;
      db.transfers.forEach(function (tr) {
        if (hit || tr.from !== from || tr.to !== to) return;
        // (or paid early: up to two weeks before it's due, the same amount, is that payment too)
          D.occurrences(db, tr, D.addDays(date, -35), D.addDays(date, 15)).forEach(function (o) {
          if (hit || o.skipped || usedOcc[o.key] || usedOcc["in:" + o.key] || !near(o.amount, amt)) return;
          var paid = (db.byItem.exceptions[tr.id] || []).some(function (x) { return x.date === o.orig && /paid/i.test(String(x.action || "")) && !bankTrue_(x.deleted); });
          if (!paid) hit = {item: tr, occ: o};
        });
      });
      return hit;
    };
    // one payment of two or three regular payments between you at once (the rent and bills shares together): those
    // payments, each ticked off, rather than an IOU paid ahead or settling up. Not yet paid, from five weeks before to
    // two weeks after; the set nearest the day it was paid
    var sharesTogether = function (from, to, amt, date, single) {
      if (!from || !to) return null;
      var occs = [];
      db.transfers.forEach(function (tr) {
        if (tr.from !== from || tr.to !== to) return;
        D.occurrences(db, tr, D.addDays(date, -35), D.addDays(date, 15)).forEach(function (o) {
          if (o.skipped || o.paid || usedOcc[o.key] || usedOcc["in:" + o.key] || !(o.amount > 0)) return;
          var paid = (db.byItem.exceptions[tr.id] || []).some(function (x) { return x.date === o.orig && /paid/i.test(String(x.action || "")) && !bankTrue_(x.deleted); });
          if (!paid) occs.push({item: tr, occ: o, far: Math.abs(D.diff(o.date, date))});
        });
      });
      var best = null, bestFar = Infinity, n = occs.length;
      // (single: one on its own will do too, as the rest of a payment that was partly something else)
      if (single) for (var i0 = 0; i0 < n; i0++) if (near(occs[i0].occ.amount, amt) && occs[i0].far < bestFar) { best = [occs[i0]]; bestFar = occs[i0].far; }
      for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
        var two = [occs[i], occs[j]], s2 = occs[i].occ.amount + occs[j].occ.amount;
        if (near(s2, amt) && occs[i].far + occs[j].far < bestFar) { best = two; bestFar = occs[i].far + occs[j].far; }
        for (var k = j + 1; k < n; k++) if (near(s2 + occs[k].occ.amount, amt) && occs[i].far + occs[j].far + occs[k].far < bestFar) { best = two.concat([occs[k]]); bestFar = occs[i].far + occs[j].far + occs[k].far; }
      }
      return best;
    };
    // the payment a card refund gives back in full: the same shop, the same amount, up to 60 days before, not refunded yet
    var refunded = {}, lateRefunds = [];
    (db.transactions || []).forEach(function (x) { if (x.refundOf && !bankTrue_(x.deleted)) refunded[x.refundOf] = true; });
    // (the payment's note may have been added to since: "LEGO (failed order)" is still LEGO)
    var sameShop = function (a, b) { return a === b || a.indexOf(b + " ") === 0 || b.indexOf(a + " ") === 0; };
    var refundFor = function (t) {
      var key = bankMerchantKey_(t.name), amt = -t.amount, best = null; if (!key) return null;
      (db.transactions || []).concat(newRows.transactions).forEach(function (x) {
        if (x.person !== p || bankTrue_(x.deleted) || refunded[x.id] || x.refundOf || !same(+x.amount, amt) || !(sameShop(bankShopKey_(x), key) || sameShop(bankMerchantKey_(x.note), key))) return;
        var dd = D.parseDate(x.date); if (!dd || dd > t.date || dd < D.addDays(t.date, -60)) return;
        if (!best || dd > D.parseDate(best.date)) best = x;
      });
      return best;
    };
    // a payment of yours an earlier read took for two or three regular payments between you at once (each marked paid
    // with it)
    var togetherBefore = function (t) {
      var items = {}, suf = "-bankpaid-" + p;
      db.exceptions.forEach(function (x) { if (!bankTrue_(x.deleted) && String(x.bankId || "") === String(t.id) && String(x.id).slice(-suf.length) === suf && db.transfers.indexOf(db.byId[x.item]) >= 0) items[x.item + "@" + x.date] = true; });
      return Object.keys(items).length > 1;
    };
    var plannedCands = function (t, needName) {
      if (bankTrue_(D.setting(db, p, "bank.undo." + t.id, ""))) return [];
      // (already matched to a planned payment on an earlier read, a card hold say, that then settled at another amount:
      // it's still that payment, at the amount it settled at)
      // (or one paid early or late that an earlier read already ticked off: reading it again, it's still that payment)
      var was = db.exceptions.filter(function (x) { return !bankTrue_(x.deleted) && String(x.bankId || "") === String(t.id) && /-bank(paid|day)?-/.test(String(x.id)) && (pending[t.id] || db.transfers.indexOf(db.byId[x.item]) >= 0); })[0] || null;
      // (but not one that was more than one thing: regular payments paid together, or a repayment with one, which settling
      // up below finds again as it is)
      if (was && (togetherBefore(t) || readTable_("settlements").rows.some(function (sx) { return !bankTrue_(sx.deleted) && String(sx.bankId || "").split(",").map(function (g) { return g.trim(); }).indexOf(p + ":" + t.id) >= 0; }))) return [];
      if (was) { var wi = db.byId[was.item], wo = wi ? D.occurrencesAll(db, wi, D.addDays(was.date, -40), D.addDays(was.date, 41)).filter(function (o) { return o.orig === was.date; })[0] : null; if (wo) return [{kind: db.bills.indexOf(wi) >= 0 ? "bill" : "transfer", item: wi, occ: wo, score: -1}]; }
      var toPartner = namesPartner(t), out = [], words = bankMerchantKey_(t.name).split(" ").filter(function (w) { return w.length > 2; });
      var a = t.amount, lo = D.addDays(t.date, -3), hi = D.addDays(t.date, 4);
      var win = function (item) { return D.occurrences(db, item, D.addDays(t.date, -10), D.addDays(t.date, 11)).filter(function (o) { var d = planDay(o); return d >= lo && d < hi; }); };
      db.bills.forEach(function (b) {
        // (a pooled estimate is never paid as itself: its real bills come in as payments counted against it)
        if (b.person !== p || b.toAccount) return;
        var bw = bankMerchantKey_(b.name).split(" "), nameHit = words.some(function (w) { return bw.indexOf(w) >= 0; });
        if (needName && !nameHit) return;   // a card payment only counts as a bill if the names agree (a subscription, say)
        win(b).forEach(function (o) {
          if (Budgie.pooledOn(db, b, o.sched || o.orig)) return;
          // (an amount the bank feed itself set for that date, from the payment an earlier read took for it, isn't what
          // was expected: weighed against it, that payment would keep the bill when the bill's own payment comes in)
          var base = D.amountAt(db, b, o.orig), exact = near(a, base) || (!bankX[b.id + "|" + o.orig] && near(a, o.amount));
          if (exact || (b.variable && nameHit && Math.abs(a - base) <= base * 0.5)) out.push({kind: "bill", item: b, occ: o, score: (nameHit ? 0 : 10) + Math.abs(D.diff(planDay(o), t.date)) + (exact ? 0 : 1 + Math.abs(a - base) / base)});
        });
      });
      if (needName) return out;
      db.transfers.forEach(function (tr) { if (tr.from === p) win(tr).forEach(function (o) { if (near(a, o.amount)) out.push({kind: "transfer", occ: o, score: (toPartner ? 0 : 10) + Math.abs(D.diff(planDay(o), t.date)) + 0.001}); }); });
      if (a > 0 && !out.some(function (x) { return x.kind === "transfer"; }) && Math.max(0, -D.between(db, p, t.date).net) < a - 0.0105) { var lp = latePlanned(p, partnerId, a, t.date); if (lp) out.push({kind: "transfer", occ: lp.occ, score: (toPartner ? 5 : 15) + 0.001}); }
      // a payment between you two logged by your partner only counts if the bank names them (else a made-up one could
      // hide one of your payments)
      // (a payment that names your partner is matched to one below, as a payment between you: settleUp)
      if (!toPartner) db.settlements.forEach(function (s) { if (s.from === p && near(a, +s.amount) && Math.abs(D.diff(s.date, t.date)) <= 2 && (/^(|sheet)$/.test(String(s.by || "")) || s.by === p)) out.push({kind: "settlement", occ: {key: "set:" + s.id}, score: 10 + Math.abs(D.diff(s.date, t.date)) + 0.002}); });
      return out;
    };
    // Which payment each planned item is: the one most like it over the whole read, as for the pay. Going through the
    // payments in date order instead, a different payment of the same amount a few days before a bill (£20 to a friend
    // before a £20 phone bill) would be taken for the bill and left out, and the bill's own payment would come in as
    // spending. Only payments that would be looked at for a planned item are weighed.
    var planPick = {};
    var plannedOut = function (t) { var h = planPick[t.id]; return h && !usedOcc[h.occ.key] ? h : null; };
    // Which money in is the pay: each payday goes to the one most like it (the amount expected, on the day), never a
    // top-up (Monzo's is_load) or money from your partner, and each payment is at most one payday. Picked over the whole
    // read at once, so a pay-sized transfer from savings a day before payday can't take the pay's place.
    // A payday whose pay could be before the start of this read was settled by an earlier read, which saw it.
    var payPick = {}, payFrom = /^\d{4}-\d{2}-\d{2}$/.test(String(windowFrom || "")) && windowFrom < "9999" ? D.addDays(windowFrom, 3) : "";
    var payPairs = [];
    // (never money into a credit account, or between the current account and Flex)
    var payCand = function (t) { return t.amount < 0 && !t.pot && !t.card && !t.load && !t.credit && !t.flexRepay && !t.declined && !t.reversed && !(byBank[t.id] || byIdRow["bk-" + provider + "-" + t.id]) && !namesPartner(t) && !!accOf(t.acc, true); };
    var payScan = function (list) {
      list.forEach(function (t) {
        if (!t.date || !payCand(t)) return;
        var a = -t.amount;
        db.income.forEach(function (i) {
          if (i.person !== p || !i.isPay) return;
          D.occurrences(db, i, D.addDays(t.date, -10), D.addDays(t.date, 11)).forEach(function (o) {
            var pd = planDay(o); if (pd < D.addDays(t.date, -3) || pd >= D.addDays(t.date, 4)) return;
            var base = D.amountAt(db, i, o.orig);
            if (payFrom && o.date < payFrom) return;
            if (!(base > 0) || Math.abs(a - base) > base * 0.5) return;   // only something pay-sized counts as the pay
            payPairs.push({t: t, i: i, o: o, score: Math.abs(a - base) / base + 0.05 * Math.abs(D.diff(pd, t.date))});
          });
        });
      });
      payPairs.sort(function (x, y) { return x.score - y.score || (x.t.date < y.t.date ? -1 : x.t.date > y.t.date ? 1 : 0); });
      var took = {};
      payPairs.forEach(function (x) { if (took[x.o.key] || payPick[x.t.id]) return; took[x.o.key] = true; payPick[x.t.id] = {i: x.i, o: x.o, t: x.t}; });
    };
    var payIn = function (t) { var pk = payPick[t.id]; return pk && !usedOcc[pk.o.key] ? pk : null; };
    // the bank's own change to one date: its id names the person, and one with that id for another item isn't used
    var exception = function (itemId, orig, amount, note, bankId) {
      var id = "x-" + itemId + "-" + orig + "-bank-" + p, ex = byId_("exceptions", id);
      if (ex && ex.item !== itemId) { Logger.log("Bank feed skipped " + id + ": that id is already used for something else."); return; }
      if (ex) { if (!same(+ex.amount, amount) || bankTrue_(ex.deleted) || (bankId && ex.bankId !== bankId)) update("exceptions", id, {amount: amount, deleted: false, bankId: bankId || ex.bankId || ""}); }
      else create("exceptions", {id: id, item: itemId, date: orig, action: "amount", amount: amount, note: note, bankId: bankId || ""});
    };
    // a planned bill or payment to your partner the bank saw go out is marked paid on its date, so the Payments out list can
    // say so (one that came out at another amount or on another day says it already, with the change above)
    var paidMark = function (itemId, orig, bankId) {
      var id = "x-" + itemId + "-" + orig + "-bankpaid-" + p, ex = byId_("exceptions", id);
      if (ex && ex.item !== itemId) { Logger.log("Bank feed skipped " + id + ": that id is already used for something else."); return; }
      if (ex) { if (bankTrue_(ex.deleted) || (bankId && ex.bankId !== bankId)) update("exceptions", id, {deleted: false, bankId: bankId || ex.bankId || ""}); }
      else create("exceptions", {id: id, item: itemId, date: orig, action: "paid", note: "seen at " + label, bankId: bankId || ""});
    };
    // a planned bill or payment to your partner that went out on another day than planned (a day early, say) is moved
    // to that day: the balance the bank gives already has it taken off, so it isn't taken off again on the day it was
    // planned (which made a pot look short until then). Only within the same pay period, so no payday's moves change.
    var dayChange = function (o, date, bankId) {
      var it = o.item; if (!it || !it.id || !date) return;
      var id = "x-" + it.id + "-" + o.orig + "-bankday-" + p, ex = byId_("exceptions", id), plan = planDay(o);
      if (ex && ex.item !== it.id) { Logger.log("Bank feed skipped " + id + ": that id is already used for something else."); return; }
      var live = !!ex && !bankTrue_(ex.deleted), pa = D.periodAt(db, p, plan), pb = D.periodAt(db, p, date);
      if (date === plan || !pa || !pb || pa.start !== pb.start) { if (live) update("exceptions", id, {deleted: true}); return; }
      if (ex) { if (!live || String(ex.action) !== "move" || String(ex.newDate) !== date || (bankId && ex.bankId !== bankId)) update("exceptions", id, {action: "move", newDate: date, deleted: false, bankId: bankId || ex.bankId || ""}); }
      else create("exceptions", {id: id, item: it.id, date: o.orig, action: "move", newDate: date, note: "paid that day, from " + label, bankId: bankId || ""});
    };

    // each payment once, even if the read listed it twice (under a Space as well as the account, say, or in two
    // windows that meet on its time): a second copy would find its bill already used and come in as a payment too
    var last = {}; data.txns.forEach(function (t, i) { if (t && t.id) last[t.id] = i; });
    var txList = data.txns.filter(function (t, i) { return t && t.id && last[t.id] === i; }).sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : 0; });
    // Money between the current account and Flex (a repayment) is in both feeds: on Flex (scheme monzo_flex, money in)
    // and on the current account (money out, the same amount, the same moment). The two are one move. Each Flex side is
    // paired with its current-account side in this read (the same Flex id if both say, else the same amount within 3
    // days, nearest first), so a current-account side that doesn't say it's Flex is known by its pair.
    var flexTwin = {}, byTx = {};
    txList.forEach(function (t) { byTx[t.id] = t; });
    var flexSides = txList.filter(function (t) { return t.credit && t.flexRepay && t.amount && !t.declined && !t.reversed; }), flexPairs = [];
    flexSides.forEach(function (f) {
      txList.forEach(function (m) {
        // (only one that says it's Flex: Monzo's scheme, or its name)
        if (m.credit || m.card || m.pot || m.declined || m.reversed || !m.date || !same(m.amount, -f.amount) || !(m.flexRepay || /\bflex\b/i.test(String(m.name || "")))) return;
        var gap = Math.abs(D.diff(m.date, f.date)); if (gap > 3) return;
        var idHit = !!f.flexId && m.flexId === f.flexId, at = m.at && f.at ? Math.abs(m.at - f.at) / 86400000 : 0;
        flexPairs.push({f: f, m: m, score: (idHit ? 0 : 10) + (m.flexRepay ? 0 : 5) + gap + Math.min(at, 1)});
      });
    });
    flexPairs.sort(function (x, y) { return x.score - y.score; });
    flexPairs.forEach(function (x) { if (flexTwin[x.f.id] || flexTwin[x.m.id]) return; flexTwin[x.f.id] = x.m.id; flexTwin[x.m.id] = x.f.id; x.m.flexRepay = true; });
    // the Budgie credit account a Flex move goes to: its Flex side's, else the only Flex account there is
    var creditExts = data.accounts.filter(function (a) { return a.kind === "credit"; });
    var flexCreditOf = function (t) {
      if (t.credit) return accOf(t.acc, false);
      var tw = flexTwin[t.id] && byTx[flexTwin[t.id]]; if (tw) return accOf(tw.acc, false);
      return creditExts.length === 1 ? accOf(creditExts[0].extId, false) : null;
    };
    payScan(txList.concat((payCarry || []).filter(function (x) { return x && x.id && x.date && !bankHas_(last, x.id); }).map(function (x) { return {id: String(x.id), acc: x.acc, date: String(x.date), amount: +x.amount, name: String(x.name || "")}; })));
    // Other scheduled income needs receipt evidence too. Match exact amounts
    // globally, once each, rather than silently dropping every amount-sized
    // receipt. Ambiguous matches stay as real receipts for the owner to review.
    var otherPairs = [], otherTook = {};
    txList.forEach(function (t) {
      if (!t.date || !payCand(t) || payPick[t.id] || /moneybox/i.test(t.name)) return;
      var acc = accOf(t.acc, true), amount = -t.amount, ownId = "bk-" + provider + "-" + t.id;
      if (txList.some(function (w) { return w.pot && w.amount < 0 && accOf(w.acc, true) === acc && near(-w.amount, amount) && Math.abs(D.diff(w.date, t.date)) <= 3; })) return;
      if (Object.keys(moveRows).some(function (id) { var m = moveRows[id]; return m && m.id !== ownId && m.person === p && !bankTrue_(m.deleted) && m.to === acc && near(+m.amount, amount) && Math.abs(D.diff(m.date, t.date)) <= 3; })) return;
      var words = bankMerchantKey_(t.name).split(" ").filter(function (w) { return w.length > 2; });
      db.income.forEach(function (i) {
        if (i.person !== p || i.isPay || (i.account || main) !== acc) return;
        var names = bankMerchantKey_(i.name).split(" "), named = words.some(function (w) { return names.indexOf(w) >= 0; });
        D.occurrences(db, i, D.addDays(t.date, -10), D.addDays(t.date, 11)).forEach(function (o) {
          var gap = Math.abs(D.diff(planDay(o), t.date));
          if (gap > 3 || !near(amount, o.amount)) return;
          if (db.exceptions.some(function (x) { return x.item === i.id && x.date === o.orig && /-bankpaid-/.test(String(x.id)) && x.bankId && x.bankId !== t.id; })) return;
          otherPairs.push({t:t, i:i, o:o, score:(named ? 0 : 10) + gap});
        });
      });
    });
    otherPairs.sort(function (a,b) { return a.score - b.score; });
    otherPairs.forEach(function (x) {
      if (otherTook[x.o.key] || payPick[x.t.id]) return;
      if (otherPairs.some(function (y) { return y !== x && y.score === x.score && !otherTook[y.o.key] && !payPick[y.t.id] && (y.o.key === x.o.key || y.t.id === x.t.id); })) return;
      otherTook[x.o.key] = true; payPick[x.t.id] = {i:x.i, o:x.o, t:x.t};
    });
    // Pay that came in early (the day before payday, say) starts the new pay period the day it came in: its day is moved
    // there, as a bill's is, and the rest of this read (payday's moves into your pots that same day) is weighed with it
    // there. Pay that comes in late isn't moved: the period had already started, and what was ticked on payday stays.
    var payDays = [];
    Object.keys(payPick).forEach(function (tid) {
      var pk = payPick[tid], o = pk.o, it = o.item, date = pk.t && pk.t.date; if (!pk.i.isPay || !it || !it.id || !date) return;
      var id = "x-" + it.id + "-" + o.orig + "-bankday-" + p, ex = byId_("exceptions", id), live = !!ex && !bankTrue_(ex.deleted), plan = planDay(o);
      if (ex && ex.item !== it.id) { Logger.log("Bank feed skipped " + id + ": that id is already used for something else."); return; }
      if (date >= plan) { if (live) { update("exceptions", id, {deleted: true}); payDays.push({id: id}); } return; }
      if (live && String(ex.action) === "move" && String(ex.newDate) === date && ex.bankId === tid) return;
      var row = {id: id, item: it.id, date: o.orig, action: "move", newDate: date, note: "came in that day, from " + label, bankId: tid};
      if (ex) update("exceptions", id, {action: "move", newDate: date, deleted: false, bankId: tid}); else create("exceptions", row);
      payDays.push({id: id, row: row});
    });
    if (payDays.length) {
      var tabs = allTables_(), gone = {}; payDays.forEach(function (x) { gone[x.id] = true; });
      tabs.exceptions = tabs.exceptions.filter(function (x) { return !gone[x.id]; }).concat(payDays.filter(function (x) { return x.row; }).map(function (x) { return x.row; }));
      db = Budgie.load(tabs, today);
    }
    // (the same payments the loop below would ask about a planned item: money out, not a move, no row yet)
    var lisaAcc = D.accountsOf(db, p).filter(function (a) { return a.kind === "lisa"; })[0], isaAcc = D.accountsOf(db, p).filter(function (a) { return a.kind === "isa"; })[0];
    var planPairs = [];
    txList.forEach(function (t, i) {
      if (!t.date || t.declined || t.reversed || !(t.amount > 0) || t.pot || t.flexRepay || !accOf(t.acc, true)) return;
      if (byBank[t.id] || byIdRow["bk-" + provider + "-" + t.id]) return;
      var mv = moveRows["bk-" + provider + "-" + t.id]; if (mv && mv.person === p && !bankTrue_(mv.deleted)) return;
      if (/moneybox/i.test(t.name) && (lisaAcc || isaAcc || paydayMatch(null, t.amount, t.date, /lisa|isa/))) return;
      plannedCands(t, t.card).forEach(function (h) { planPairs.push({t: t, i: i, h: h}); });
    });
    planPairs.sort(function (x, y) { return x.h.score - y.h.score || x.i - y.i; });
    var planTook = {}; planPairs.forEach(function (x) { if (planTook[x.h.occ.key] || planPick[x.t.id]) return; planTook[x.h.occ.key] = true; planPick[x.t.id] = x.h; });
    // A Monzo bills pot pays a bill (a direct debit, or one Monzo pays itself, like Monzo Max) by moving the money into
    // the account first: two payments in the account's feed at the same moment for the same amount, the pot's withdrawal
    // (trigger "committed_spending", triggered_by "direct-debit" or "monzo-paid") and the bill. A direct debit also
    // names the pot itself (bills_pot_id); one Monzo pays doesn't, so then only the withdrawal ties it to the pot.
    // The two are one payment from the pot, never a move as well:
    // - a planned bill (or payment to your partner) paid from that pot: the plan already takes it from the pot, so the
    //   withdrawal isn't a move too (that would take it from the pot twice and give it to the account);
    // - anything else (the flat bills' real bills, say): a payment from the pot, and the withdrawal isn't a move.
    // (A planned one that the plan has coming from another account keeps the move: the money did come from the pot.)
    // paidFrom: payment id -> the pot's Budgie account; potPaid: the withdrawals that are half of a payment
    var paidFrom = {}, potPaid = {}, potOf = function (ext) { var a = accOf(ext, false); return a && accRow[a] && accRow[a].kind === "pot" ? a : null; };
    var plannedFrom = function (h) {
      if (h.kind === "bill") return h.item.account || main;
      if (h.kind === "transfer") return (h.occ.item && h.occ.item.fromAccount) || main;
      if (h.kind === "settlement") { var sx = db.settlements.filter(function (r) { return "set:" + r.id === h.occ.key; })[0]; return (sx && sx.fromAccount) || main; }
      return main;
    };
    var near2 = function (w, t) { return w.at && t.at ? Math.abs(w.at - t.at) <= 2 * 60000 : w.date === t.date; };
    // Rows an older version saved (a payment from the account, a move from the pot, written before this first ran: meta
    // "pot.pairFromAt", the moment) are left exactly as they were, so nothing already settled is moved after the fact
    // (and To do doesn't ask for the same money twice). Which pairs those were is remembered (status potOld), so a row
    // changed since (counted in the flat bills, say) still isn't paired, and every read decides the same.
    var cutRow = readTable_("meta").rows.filter(function (r) { return r.key === "pot.pairFromAt"; })[0], cutAt = cutRow ? +cutRow.value || 0 : 0;
    if (!cutAt) { cutAt = Date.now(); try { setMeta_("pot.pairFromAt", String(cutAt)); } catch (e) {} }
    var potOld = Object.assign({}, st0.potOld || {}), oldRow = function (r) { return !!r && (+r.updated || 0) < cutAt; };
    var mayPair = function (w, t) {
      if (potOld[t.id] || potOld[w.id]) return false;
      if (oldRow(byBank[t.id] || byIdRow["bk-" + provider + "-" + t.id]) || oldRow(moveRows["bk-" + provider + "-" + w.id])) { potOld[t.id] = t.date; potOld[w.id] = w.date; return false; }
      return true;
    };
    var outs = txList.filter(function (t) { return !t.pot && !t.credit && t.amount > 0 && t.date && !t.declined && !t.reversed && !!accOf(t.acc, true); });
    var wds = txList.filter(function (w) { return w.pot && w.amount < 0 && w.date && !w.declined && !w.reversed && !!potOf(w.pot) && !!accOf(w.acc, false); });
    var wTaken = {};
    // the bill names its pot: that pot, when its withdrawal (the same amount at the same moment) is there too (without
    // it, the money came from the account after all, as before)
    outs.forEach(function (t) {
      var pa = t.billsPot ? potOf(t.billsPot) : null; if (!pa) return;
      var w = wds.filter(function (x) { return !wTaken[x.id] && x.acc === t.acc && potOf(x.pot) === pa && same(-x.amount, t.amount) && near2(x, t) && mayPair(x, t); })[0];
      if (w) { wTaken[w.id] = true; t.potWd = w.id; paidFrom[t.id] = pa; }
    });
    // otherwise a withdrawal made for a bill, and the payment for the same amount at the same moment
    wds.forEach(function (w) {
      if (wTaken[w.id] || !/^committed_sp/i.test(String(w.trigger || ""))) return;
      var t = outs.filter(function (x) { return !paidFrom[x.id] && !x.potWd && x.acc === w.acc && same(x.amount, -w.amount) && near2(w, x) && mayPair(w, x); })[0];
      if (t) { wTaken[w.id] = true; paidFrom[t.id] = potOf(w.pot); t.potWd = w.id; }
    });
    outs.forEach(function (t) {
      if (!paidFrom[t.id]) return;
      var h = planPick[t.id];
      if (h) { var from = plannedFrom(h); if (from !== paidFrom[t.id]) { delete paidFrom[t.id]; return; } }
      if (t.potWd) potPaid[t.potWd] = true;
      if (h) delete paidFrom[t.id];   // (a planned one isn't a payment row at all)
    });
    // Which row you logged (by hand, or Peckish) each payment is, over the whole read: each pair the loop below could
    // link, best first, each row and each payment at most once. Which pairs those are follows the loop exactly:
    // - a payment with no row yet (not a pot move, Moneybox move or planned item): one logged to the penny, or a
    //   Peckish shop that names the shop
    // - the bank's copy, not checked yet: one that names the shop
    // - the bank's copy, checked as food: a Peckish shop that names the shop
    // (money in as well as out: a refund you logged yourself is the bank's refund when it comes, not a second one)
    var linkPairs = [];
    txList.forEach(function (t, ti) {
      if (!t.date || t.declined || t.reversed || !t.amount || (t.amount < 0 && namesPartner(t)) || t.pot || t.flexRepay || !accOf(t.acc, true)) return;
      var mine = byBank[t.id] || byIdRow["bk-" + provider + "-" + t.id], mv = moveRows["bk-" + provider + "-" + t.id];
      if ((mine && mine.person !== p) || (mv && mv.person === p && !bankTrue_(mv.deleted))) return;
      var box = /moneybox/i.test(t.name) && !!(lisaAcc || isaAcc || paydayMatch(null, t.amount, t.date, /lisa|isa/)), mode = null;
      if (!mine) mode = box || planPick[t.id] ? null : {};
      else if (/^bk-/.test(mine.id) && !bankTrue_(mine.deleted)) {
        if (bankTrue_(mine.review)) mode = box ? null : {needName: true};
        else { var mb = db.byId[mine.budget]; mode = mb && mb.person === p && db.budgets.indexOf(mb) >= 0 && BANK_FOOD_.test(String(mb.name || "")) ? {needName: true, pkOnly: true} : null; }
      }
      if (mode) dupesOf(t, mode.needName, mode.pkOnly).forEach(function (d) { linkPairs.push({t: t, ti: ti, d: d}); });
    });
    linkPairs.sort(function (x, y) { return x.d.score - y.d.score || x.ti - y.ti || x.d.i - y.d.i; });
    var linkTook = Object.create(null); linkPairs.forEach(function (x) { if (linkTook[x.d.r.id] || linkPick[x.t.id]) return; linkTook[x.d.r.id] = true; linkPick[x.t.id] = x.d; });
    var activeOccurrence = function (item, orig) { return Object.keys(planPick).some(function (id) { var h = planPick[id]; return h.occ.item && h.occ.item.id === item && h.occ.orig === orig; }) || Object.keys(payPick).some(function (id) { var h = payPick[id]; return h.i.id === item && h.o.orig === orig; }); };
    // A move between your own accounts that the bank made (a pot move, or money between the current account and Flex):
    // a payday move it matches (pm), one To do asked for, one you'd already ticked in the app, or else a move of its own
    var ownMove = function (t, from, to, amt, pm, note) {
      if (!pm) {
        var exM = moveRows["bk-" + provider + "-" + t.id], loose = !exM || /^bank:/.test(String(exM.key || ""));
        if (exM && (exM.person !== p || bankTrue_(exM.deleted) || !loose)) { if (exM.person === p && !loose && !(bankTrue_(exM.deleted) && exM.by === "bank")) return; }
        else {
          var tm = todoMatch(from, to, amt, t.date);
          if (tm) { putTodoMove(t, from, to, tm, exM); return; }
          if (!exM && appTicked(from, to, amt, t.date)) return;
        }
      }
      putMove(t, from, to, amt, pm ? pm.key : "bank:" + t.id, false, note);
    };
    // ----- Flex: money between the current account and Flex is one move, whichever side the bank has shown so far -----
    var inRead = function (bankId) { return !!bankId && bankHas_(byTx, String(bankId)); };
    var flexClaim = {};
    // its other side, from an earlier read (not in this one): the bank's move for it, the payment it was checked as, or
    // the Flex statement it paid (the same amount, within 3 days)
    var flexCovered = function (t, credit, cash, amt, intoCredit) {
      var pre = "bk-" + provider + "-", own = pre + t.id;
      var mv = Object.keys(moveRows).filter(function (k) { var m = moveRows[k]; return m && m.id === k && m.id !== own && !flexClaim[m.id] && m.person === p && m.id.indexOf(pre) === 0 && !bankTrue_(m.deleted) && (m.to === credit || m.from === credit) && same(+m.amount, amt) && Math.abs(D.diff(D.parseDate(m.date), t.date)) <= 3 && !inRead(m.id.slice(pre.length).split("~")[0]); })[0];
      if (mv) { flexClaim[mv] = true; return true; }
      var tx = rawTx.filter(function (r) { return r.person === p && !bankTrue_(r.deleted) && !flexClaim[r.id] && (r.bankId || /^bk-/.test(String(r.id))) && !inRead(r.bankId) && r.account === cash && same(+r.amount, intoCredit ? amt : -amt) && Math.abs(D.diff(D.parseDate(r.date), t.date)) <= 3 && /flex/i.test(String(r.note || "")); })[0];
      if (tx) { flexClaim[tx.id] = true; return true; }
      return db.exceptions.some(function (x) { var b = db.byId[x.item]; return /-bankpaid-/.test(String(x.id)) && String(x.id).slice(-p.length - 1) === "-" + p && b && b.creditAccount === credit && !inRead(x.bankId) && Math.abs(D.diff(x.date, t.date)) <= 4; });
    };
    // a repayment is the payment of a Flex statement you planned as a bill (one with this credit account), when there is
    // one that day (3 days either way) for that amount (or within half of it, for a statement that varies)
    var stmtPick = function (t, credit, amt) {
      if (bankTrue_(D.setting(db, p, "bank.undo." + t.id, ""))) return null;
      var best = null;
      db.bills.forEach(function (b) {
        if (b.person !== p || b.creditAccount !== credit || b.toAccount) return;
        D.occurrences(db, b, D.addDays(t.date, -10), D.addDays(t.date, 11)).forEach(function (o) {
          var d = planDay(o); if (usedOcc[o.key] || d < D.addDays(t.date, -3) || d >= D.addDays(t.date, 4)) return;
          var base = D.amountAt(db, b, o.orig), exact = near(amt, base) || (!bankX[b.id + "|" + o.orig] && near(amt, o.amount));
          if (!exact && !(b.variable && base > 0 && Math.abs(amt - base) <= base * 0.5)) return;
          var score = Math.abs(D.diff(d, t.date)) + (exact ? 0 : 1 + Math.abs(amt - base) / base);
          if (!best || score < best.score) best = {kind: "bill", item: b, occ: o, score: score};
        });
      });
      return best;
    };
    // ----- payments between the two of you that weren't planned: one settlement (settling up), seen from either side -----
    // Each of your bank payments it stands for is listed on it (bankId: "<person>:<bank id>", comma-separated), so your
    // partner's bank feed finds the same one rather than adding another, and every read finds its own again.
    var setRows = null, setTaken = {};
    var setTags = function (s) { return String(s.bankId || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean); };
    var setAll = function () { if (setRows === null) setRows = readTable_("settlements").rows; return setRows; };
    // a repayment due on a loan between you (the same amount, 3 days either way): the settlement is that repayment
    // the last repayment of an IOU whose total isn't a whole number of repayments (12 of £100.01 is 12p more than
    // £1,200.00) is a few pennies less than the others, but a standing order pays the usual amount: that's still the last
    // repayment, and the pennies over are shown to give back
    var lastOfIou = function (l, r, amt) { var row = db.byId[l.id] || {}, plan = l.plan || [], rp = +row.repay || 0; return !!rp && plan[plan.length - 1] === r && near(rp, amt) && amt > r.left + 0.0105 && amt - r.left < 1; };
    // the last repayment of an IOU ticked on a phone ("I've paid") for what was left, a few pennies less than the usual amount
    // the bank shows went
    var lastLogged = function (s, amt) {
      var l = s.loan ? db.byId[String(s.loan)] : null, rp = l ? +l.repay || 0 : 0;
      if (!l || db.loans.indexOf(l) < 0 || !/^loan:/.test(String(s.key || "")) || !rp || !near(rp, amt) || !(amt > +s.amount + 0.0105) || amt - +s.amount >= 1) return false;
      // (and it was the last one: what's been paid back, this one included, comes to all of it)
      return D.loanPaid(db, l) >= (+l.amount || 0) - 0.004;
    };
    // a repayment to someone outside Budgie (a car loan from Dad, say): the standing order is that repayment, by its
    // amount (within 3 days of the day it's due), and by name when the bank's payee name has their name or the loan's in
    // it. It's kept as the repayment (a settlement on the loan), never spending. Nothing else is looked for: they aren't
    // in Budgie, so there's no other side to match
    var outsideRepay = function (t, mine, acc) {
      if (t.card || t.pending || bankTrue_(D.setting(db, p, "bank.undo." + t.id, ""))) return false;
      var amt = Math.round(t.amount * 100) / 100, tag = p + ":" + t.id, sid = "bk-" + provider + "-" + t.id;
      var outLoan = function (id) { var l = db.byId[String(id || "")]; return l && db.loans.indexOf(l) >= 0 && l.borrower === p && D.outsider(db, l.lender) ? l : null; };
      // (this repayment already, from an earlier read; one you took off is an ordinary payment again)
      var had = setAll().filter(function (s) { return s.from === p && (s.id === sid || setTags(s).indexOf(tag) >= 0); })[0];
      if (had) return !bankTrue_(had.deleted) && !!outLoan(had.loan);
      // (a payment an earlier read brought in, before this release, becomes the repayment; one you gave a budget stays yours)
      if (mine && (mine.person !== p || bankTrue_(mine.deleted) || !/^bk-/.test(String(mine.id)) || mine.budget || mine.split || mine.billId || mine.refundOf || mine.loanItem || mine.planId)) return false;
      // ("I've paid it" ticked on the phone, for this much, within 3 days: it's this payment)
      var logged = setAll().filter(function (s) { var d = D.parseDate(s.date); return !bankTrue_(s.deleted) && !setTaken[s.id] && s.from === p && outLoan(s.loan) && s.to === outLoan(s.loan).lender && !setTags(s).length && (near(+s.amount, amt) || lastLogged(s, amt)) && d && Math.abs(D.diff(d, t.date)) <= 3; })[0];
      if (logged) {
        var lf = {bankId: tag}; if (!near(+logged.amount, amt)) lf.amount = amt; if (acc && acc !== main && !logged.fromAccount) lf.fromAccount = acc;
        update("settlements", logged.id, lf); setTaken[logged.id] = true; if (mine) update("transactions", mine.id, {deleted: true}); return true;
      }
      var words = bankMerchantKey_(t.name).split(" ").filter(function (w) { return w.length > 2; }), best = null;
      D.loans(db, p, t.date).forEach(function (l) {
        if (!outLoan(l.id)) return;
        var names = bankMerchantKey_(D.person(db, l.lender).name + " " + (l.name || "")).split(" "), hit = words.some(function (w) { return names.indexOf(w) >= 0; });
        (l.plan || []).forEach(function (r) {
          var dd = Math.abs(D.diff(r.date, t.date)); if (r.paid || dd > 3 || !(near(r.left, amt) || near(r.amount, amt) || lastOfIou(l, r, amt))) return;
          var score = (hit ? 0 : 10) + dd; if (!best || score < best.score) best = {l: l, r: r, score: score};
        });
      });
      if (!best) return false;
      if (mine) update("transactions", mine.id, {deleted: true});
      create("settlements", {id: sid, date: t.date, from: p, to: best.l.lender, amount: amt, fromAccount: acc && acc !== main ? acc : "", toAccount: "", loan: best.l.id, key: best.r.key, note: best.l.name || "Repayment", bankId: tag});
      setTaken[sid] = true; return true;
    };
    var loanDueFor = function (from, to, amt, date) {
      var hit = null;
      D.loans(db, p, date).forEach(function (l) { if (hit || l.lender !== to || l.borrower !== from) return; (l.plan || []).forEach(function (r) { if (!hit && !r.paid && Math.abs(D.diff(r.date, date)) <= 3 && (near(r.left, amt) || near(r.amount, amt) || lastOfIou(l, r, amt))) hit = {tier: 1, l: l, r: r}; }); });
      // (or part of one: no more than is left of a repayment due within two weeks before it, or up to five weeks after)
      if (!hit) D.loans(db, p, date).forEach(function (l) { if (hit || l.lender !== to || l.borrower !== from) return; (l.plan || []).forEach(function (r) { var dd = D.diff(r.date, date); if (!hit && !r.paid && dd >= -14 && dd <= 35 && amt <= r.left + 0.0105) hit = {tier: 2, l: l, r: r}; }); });
      // (or more than one, up to all that's left: paying it off early, or paying ahead. It's keyed to the first one still
      // to pay; anything over what's owed is shown to give back)
      if (!hit) D.loans(db, p, date).forEach(function (l) { if (hit || l.lender !== to || l.borrower !== from) return; var un = (l.plan || []).filter(function (r) { return !r.paid; }), owed = un.reduce(function (n, r) { return n + (+r.left || 0); }, 0); if (un.length && amt > un[0].left + 0.0105 && amt <= owed + 0.0105) hit = {tier: Math.abs(D.diff(un[0].date, date)) <= 3 ? 1 : 3, l: l, r: un[0]}; });
      return hit;
    };
    // a regular payment between you paid in parts, or earlier than two weeks: no more than what's left of one due from five
    // weeks before to five weeks after. It's settling up keyed to that payment (share:<id>@<day>), so it counts in that
    // payment's month, and once the parts add up the payment is marked paid
    var sharePaid = {};
    var shareFor = function (from, to, amt, date) {
      var hit = null, net = D.between(db, p, date).net, owes = from === p ? Math.max(0, -net) : Math.max(0, net);
      // (not when it's what's owed between you for something else, an IOU being paid back, and not a small sum)
      if (owes >= amt - 0.0105) return null;
      // (never one from before either of you started, or from before the payer's bank was read: those count as made;
      // of the rest, the one closest to the day it was paid: this month's, not an older one)
      var st0 = D.startOf(db, from) > D.startOf(db, to) ? D.startOf(db, from) : D.startOf(db, to), bf = D.bankFrom(db, from), best = Infinity;
      db.transfers.forEach(function (tr) {
        if (tr.from !== from || tr.to !== to) return;
        D.occurrences(db, tr, D.addDays(date, -35), D.addDays(date, 36)).forEach(function (o) {
          var k = "share:" + tr.id + "@" + (o.orig || o.date); if (o.paid || usedOcc[o.key] || o.date < st0 || (bf && o.date < bf)) return;
          var got = sharePaid[k] !== undefined ? sharePaid[k] : setAll().filter(function (x) { return !bankTrue_(x.deleted) && x.key === k; }).reduce(function (n, x) { return n + (+x.amount || 0); }, 0);
          var far = Math.abs(D.diff(o.date, date));
          if (amt >= o.amount * 0.25 && amt <= o.amount - got + 0.0105 && far < best) { best = far; hit = {tr: tr, o: o, key: k, got: got}; }
        });
      });
      return hit;
    };
    // money in from your partner that's a regular payment between you (a rent share): already in the plan
    var partnerPlanned = function (t) {
      var a = -t.amount, hit = false, iou = Math.max(0, D.between(db, p, t.date).net);
      // (within 3 days of its day it's that payment, as your partner's bank feed takes it; further off, and they owe you
      // that much for something else, it's settling that)
      db.transfers.forEach(function (tr) { if (tr.to === p) D.occurrences(db, tr, D.addDays(t.date, -10), D.addDays(t.date, 11)).forEach(function (o) { var d = planDay(o); if (!hit && !usedOcc["in:" + o.key] && d >= D.addDays(t.date, -3) && d < D.addDays(t.date, 4) && near(a, o.amount)) { usedOcc["in:" + o.key] = true; hit = true; } }); });
      if (hit) return true; var lp = a > 0 && iou < a - 0.0105 ? latePlanned(partnerId, p, a, t.date) : null; if (lp) usedOcc["in:" + lp.occ.key] = true; return !!lp;
    };
    // A payment between you a few days from a regular payment or a loan repayment between you, for a different amount
    // (within a quarter of it): it may be that one paid differently, so it isn't taken for settling up as well (it stays
    // as before: for you to check, or left out)
    var nearPlanned = function (from, to, amt, date) {
      var close = function (x) { return x > 0 && !near(x, amt) && Math.abs(x - amt) <= x * 0.25; }, hit = false;
      db.transfers.forEach(function (tr) { if (tr.from === from && tr.to === to) D.occurrences(db, tr, D.addDays(date, -10), D.addDays(date, 11)).forEach(function (o) { var d = planDay(o); if (!usedOcc[o.key] && d >= D.addDays(date, -3) && d < D.addDays(date, 4) && close(o.amount)) hit = true; }); });
      D.loans(db, p, date).forEach(function (l) { if (l.lender === to && l.borrower === from) (l.plan || []).forEach(function (r) { if (Math.abs(D.diff(r.date, date)) <= 3 && close(r.amount)) hit = true; }); });
      return hit;
    };
    // an IOU repayment due within 3 days paid together with one or two regular payments between you (the bills share and
    // this month's IOU in one go): the repayment that leaves the rest as exactly those payments, nearest first
    var dueWithShares = function (from, to, amt, date) {
      var best = null;
      D.loans(db, p, date).forEach(function (l) {
        if (l.lender !== to || l.borrower !== from) return;
        (l.plan || []).forEach(function (r) {
          var far = Math.abs(D.diff(r.date, date)); if (r.paid || !(r.left > 0.004) || far > 3 || (best && best.far <= far)) return;
          // (the last repayment may have been paid at the usual amount, a few pennies more than is left)
          var rp = +(db.byId[l.id] || {}).repay || 0, parts = [r.left].concat((l.plan || [])[(l.plan || []).length - 1] === r && rp > r.left + 0.0105 && rp - r.left < 1 ? [rp] : []);
          parts.forEach(function (part) {
            if ((best && best.far <= far) || !(amt > part + 0.0105)) return;
            var sh = sharesTogether(from, to, Math.round((amt - part) * 100) / 100, date, true);
            if (sh && sh.length <= 2) best = {l: l, r: r, sh: sh, far: far, part: part};
          });
        });
      });
      return best;
    };
    // an amount that is exactly something planned between you: an IOU repayment due, regular payments together, or a
    // repayment and regular payments together. It's that, however close it is to another planned payment (a £122 IOU
    // repayment three days before a £140 bills share, or a £500 rent share and a £110 bills share in one go)
    var exactPlanned = function (from, to, amt, date) {
      if (D.loans(db, p, date).some(function (l) { return l.lender === to && l.borrower === from && (l.plan || []).some(function (r) { return !r.paid && Math.abs(D.diff(r.date, date)) <= 3 && (near(r.left, amt) || lastOfIou(l, r, amt)); }); })) return true;
      return !!sharesTogether(from, to, amt, date) || !!dueWithShares(from, to, amt, date) || !!theirShares(from, to, amt, date) || !!theirLoanSplit(from, to, amt, date);
    };
    // an IOU repayment and regular payments in one go that your partner's bank feed got to first: its settlement for the
    // repayment and the payments it marked paid add up to this one
    var theirLoanSplit = function (from, to, amt, date) {
      if (!partnerId) return null;
      var mineTag = function (x) { return x.indexOf(p + ":") === 0; }, theirTag = function (x) { return x.indexOf(partnerId + ":") === 0; }, seen = null;
      setAll().forEach(function (sx) {
        var d = D.parseDate(sx.date);
        if (seen || bankTrue_(sx.deleted) || setTaken[sx.id] || sx.from !== from || sx.to !== to || !sx.loan || !d || Math.abs(D.diff(d, date)) > 2 || setTags(sx).some(mineTag)) return;
        var ids = setTags(sx).filter(theirTag).map(function (x) { return x.slice(partnerId.length + 1); }); if (!ids.length) return;
        var parts = db.exceptions.filter(function (x) { var it = db.byId[x.item]; return /-bankpaid-/.test(String(x.id)) && !bankTrue_(x.deleted) && ids.indexOf(String(x.bankId)) >= 0 && it && db.transfers.indexOf(it) >= 0 && it.from === from && it.to === to; });
        var sum = parts.reduce(function (n, x) { return n + D.amountAt(db, db.byId[x.item], x.date); }, +sx.amount || 0);
        if (parts.length && near(sum, amt)) seen = {s: sx, parts: parts};
      });
      return seen;
    };
    // two or three regular payments between you that your partner's bank feed has already marked paid with one payment of
    // theirs (the rent and bills shares together), adding up to this one: this is the same payment seen from your side.
    // (Without it, the second feed found the shares already paid and took the whole payment for settling up as well, so
    // Between you two said the one paid owed the other all of it back.) The window is the one sharesTogether uses.
    var theirShares = function (from, to, amt, date) {
      if (!partnerId) return null;
      var suf = "-bankpaid-" + partnerId, mineSuf = "-bankpaid-" + p, groups = Object.create(null), best = null;
      db.exceptions.forEach(function (x) {
        var it = db.byId[x.item], id = String(x.id), dd = D.diff(String(x.date), date);
        if (bankTrue_(x.deleted) || !x.bankId || id.slice(-suf.length) !== suf || !it || db.transfers.indexOf(it) < 0 || it.from !== from || it.to !== to || dd < -15 || dd > 35) return;
        (groups[String(x.bankId)] = groups[String(x.bankId)] || []).push(x);
      });
      Object.keys(groups).forEach(function (b) {
        var g = groups[b]; if (g.length < 2 || g.length > 3) return;
        // (not ones one of your own payments is already marked as, and not ones this read has used)
        if (g.some(function (x) { return usedOcc[x.item + "@" + x.date] || db.exceptions.some(function (y) { return !bankTrue_(y.deleted) && y.item === x.item && y.date === x.date && String(y.id).slice(-mineSuf.length) === mineSuf; }); })) return;
        var sum = g.reduce(function (n, x) { var it = db.byId[x.item], o = D.occurrencesAll(db, it, D.addDays(x.date, -1), D.addDays(x.date, 2)).filter(function (z) { return (z.orig || z.date) === x.date; })[0]; return n + (o ? +o.amount || 0 : D.amountAt(db, it, x.date)); }, 0);
        var far = g.reduce(function (n, x) { return n + Math.abs(D.diff(String(x.date), date)); }, 0);
        if (near(sum, amt) && (!best || far < best.far)) best = {parts: g, far: far};
      });
      return best;
    };
    // true when it's been dealt with as settling up; false to carry on as a payment (one you'd said what it was for)
    var settleUp = function (t, mine) {
      if (!partnerId) return false;
      // (one already logged between you for exactly this, within 2 days ("I've paid" on a phone), is this one: the
      // guesses below about a regular payment paid differently or late don't come into it)
      var f0 = t.amount > 0 ? p : partnerId, t0 = t.amount > 0 ? partnerId : p, a0 = Math.round(Math.abs(t.amount) * 100) / 100;
      // (taken for regular payments paid together on an earlier read: it still is, whatever it's close to)
      if (togetherBefore(t)) return true;
      // (one already on a settlement, from an earlier read of this payment, is that settlement: the guesses below don't come into it)
      var tag0 = p + ":" + t.id, sid0 = "bk-" + provider + "-" + t.id;
      var onSet0 = setAll().some(function (s) { return !bankTrue_(s.deleted) && ((s.from === p && s.to === partnerId) || (s.from === partnerId && s.to === p)) && (s.id === sid0 || setTags(s).indexOf(tag0) >= 0); });
      var logged0 = onSet0 || setAll().some(function (s) { var d = D.parseDate(s.date); return !bankTrue_(s.deleted) && !setTaken[s.id] && s.from === f0 && s.to === t0 && (near(+s.amount, a0) || lastLogged(s, a0)) && d && Math.abs(D.diff(d, t.date)) <= 2 && !setTags(s).some(function (x) { return x.indexOf(p + ":") === 0; }); });
      if (!logged0 && nearPlanned(f0, t0, a0, t.date) && !exactPlanned(f0, t0, a0, t.date)) return false;
      // (a late regular payment, unless that much is owed between you for something else: then it's settling that)
      var net0 = D.between(db, p, t.date).net, owes0 = t.amount > 0 ? Math.max(0, -net0) : Math.max(0, net0);
      if (!logged0 && owes0 < Math.abs(t.amount) - 0.0105 && latePlanned(f0, t0, Math.abs(t.amount), t.date)) return false;
      if (mine) {
        if (mine.person !== p) return false;
        // dismissed on your phone: it stays as it is
        if (bankTrue_(mine.deleted) && String(mine.by) !== "bank") return false;
        // A payment the bank brought in before this release (one row of yours, with nothing said about it: no budget,
        // split or link) becomes the settlement. One you gave a budget or split stays your payment.
        if (!bankTrue_(mine.deleted) && !(/^bk-/.test(String(mine.id)) && !mine.budget && !mine.split && !mine.billId && !mine.refundOf && !mine.loanItem && !mine.planId)) return false;
      }
      // a hold: settled up once the bank has it
      if (t.pending) return true;
      if (mine && !bankTrue_(mine.deleted)) update("transactions", mine.id, {deleted: true});
      var out = t.amount > 0, from = out ? p : partnerId, to = out ? partnerId : p, amt = Math.round(Math.abs(t.amount) * 100) / 100;
      var tag = p + ":" + t.id, sid = "bk-" + provider + "-" + t.id, acc = accOf(t.acc, true), side = out ? "fromAccount" : "toAccount";
      var ours = function (s) { return (s.from === p && s.to === partnerId) || (s.from === partnerId && s.to === p); };
      // the one it already is
      var linked = setAll().filter(function (s) { return ours(s) && (s.id === sid || setTags(s).indexOf(tag) >= 0); })[0];
      if (linked) {
        setTaken[linked.id] = true;
        // (one either of you took off stays off; one the bank feed took off, for a payment the bank had reversed, comes back)
        if (bankTrue_(linked.deleted) && String(linked.by) === "bank") update("settlements", linked.id, {deleted: false, bankId: setTags(linked).indexOf(tag) >= 0 ? linked.bankId : setTags(linked).concat(tag).join(",")});
        return true;
      }
      // one already there: logged on a phone ("I've paid", "it's arrived"), or made by your partner's bank feed from their side
      // (the same two of you, the same amount, 2 days either way, and not already one of your own bank payments)
      // (a loan repayment due within a few days comes first; then part of a regular payment; then the rest of a loan)
      // the money lent itself, going from the lender to the borrower about when it was lent: that's the loan, not money
      // owed back (the same from either side's bank feed, in either order)
      var lent0 = db.loans.filter(function (l) { return l.lender === from && l.borrower === to && near(+l.amount, amt) && D.isIso(String(l.date || "")) && Math.abs(D.diff(l.date, t.date)) <= 3; })[0];
      if (lent0) {
        var lk = "loan:" + lent0.id + ":out", lr = setAll().filter(function (s) { return !bankTrue_(s.deleted) && s.key === lk && !setTaken[s.id]; })[0];
        if (lr) { setTaken[lr.id] = true; if (setTags(lr).indexOf(tag) < 0) update("settlements", lr.id, {bankId: setTags(lr).concat(tag).join(",")}); return true; }
        var lrow = {id: sid, date: t.date, from: from, to: to, amount: amt, fromAccount: "", toAccount: "", loan: lent0.id, key: lk, note: (lent0.name || "Loan") + " (lent)", bankId: tag};
        if (acc && acc !== main) lrow[side] = acc;
        create("settlements", lrow); setTaken[sid] = true; return true;
      }
        // (already taken as regular payments paid together, on an earlier read)
      if (db.exceptions.some(function (x) { return /-bankpaid-/.test(String(x.id)) && String(x.bankId) === String(t.id) && !bankTrue_(x.deleted); })) return true;
      // An IOU repayment due now and one or two regular payments between you, paid in one go (the bills share and this
      // month's IOU together): the regular payments are marked paid and only the repayment counts against the IOU, so
      // the IOU isn't paid ahead by the bills share and the bills share left looking unpaid. Seen from either side's
      // bank feed, in either order: the second finds the first's settlement and the payments it marked paid.
      var withShares = (function () {
        // (the other side's feed got there first)
        var seen = theirLoanSplit(from, to, amt, t.date);
        if (seen) {
          setTaken[seen.s.id] = true; update("settlements", seen.s.id, {bankId: setTags(seen.s).concat(tag).join(",")});
          seen.parts.forEach(function (x) { usedOcc[x.item + "@" + x.date] = true; paidMark(x.item, x.date, t.id); });
          return true;
        }
        // (the repayment is looked for directly, so the last one, when this is more than all that's still owed, counts too)
        var due = dueWithShares(from, to, amt, t.date); if (!due) return null;
        var sh = due.sh;
        sh.forEach(function (h) { usedOcc[h.occ.key] = true; usedOcc["in:" + h.occ.key] = true; paidMark(h.item.id, h.occ.orig, t.id); });
        var lrow = {id: sid, date: t.date, from: from, to: to, amount: Math.round(due.part * 100) / 100, fromAccount: "", toAccount: "", loan: due.l.id, key: due.r.key,
          note: (due.l.name || "IOU") + ", paid with " + sh.map(function (h) { return h.item.name || "a regular payment"; }).join(" and ") + " (" + D.money(amt) + " in all)", bankId: tag};
        if (acc && acc !== main) lrow[side] = acc;
        create("settlements", lrow); setTaken[sid] = true; return true;
      })();
      if (withShares) return true;
      var theirs = theirShares(from, to, amt, t.date);
      if (theirs) { theirs.parts.forEach(function (x) { usedOcc[x.item + "@" + x.date] = true; paidMark(x.item, x.date, t.id); }); setTaken[sid] = true; return true; }
      var together =loanDueFor(from, to, amt, t.date); together = together && together.tier === 1 ? null : sharesTogether(from, to, amt, t.date);
      if (together) { together.forEach(function (h) { usedOcc[h.occ.key] = true; usedOcc["in:" + h.occ.key] = true; paidMark(h.item.id, h.occ.orig, t.id); }); setTaken[sid] = true; return true; }
      var loan = loanDueFor(from, to, amt, t.date); if (loan && loan.tier > 1 && owes0 >= amt - 0.0105) loan = null;   // (that much owed for something else: it's settling that)
      var share = loan && loan.tier === 1 ? null : shareFor(from, to, amt, t.date); if (share) loan = null;
      var cands = setAll().filter(function (s) {
        var d = D.parseDate(s.date);
        return !bankTrue_(s.deleted) && !setTaken[s.id] && s.from === from && s.to === to && (near(+s.amount, amt) || lastLogged(s, amt)) && d && Math.abs(D.diff(d, t.date)) <= 2 && !setTags(s).some(function (x) { return x.indexOf(p + ":") === 0; });
      }).map(function (s) {
        var theirs = setTags(s).some(function (x) { return x.indexOf(partnerId + ":") === 0; }), loanFit = loan ? s.loan === loan.l.id : !s.loan;
        return {s: s, score: (theirs ? 0 : 2) + (loanFit ? 0 : 4) + Math.abs(D.diff(D.parseDate(s.date), t.date)) + Math.abs((+s.amount || 0) - amt)};
      }).sort(function (a, b) { return a.score - b.score; });
      if (cands.length) {
        var s0 = cands[0].s, f = {bankId: setTags(s0).concat(tag).join(",")}; setTaken[s0.id] = true;
        // (the last repayment ticked on a phone for what was left, paid at the usual amount: the bank's amount is what went)
        if (!near(+s0.amount, amt) && !/^bk-/.test(String(s0.id))) f.amount = amt;
        if (acc && acc !== main && !s0[side]) f[side] = acc;
        update("settlements", s0.id, f);
        // (the last part of your share that your partner's bank feed saw first: the share's paid once the parts add up)
        var km = /^share:(.+)@(\d{4}-\d{2}-\d{2})$/.exec(String(s0.key || "")), ktr = km ? db.byId[km[1]] : null;
        if (ktr && from === p && db.transfers.indexOf(ktr) >= 0) {
          var kGot = setAll().filter(function (x) { return !bankTrue_(x.deleted) && x.key === s0.key; }).reduce(function (n, x) { return n + (+x.amount || 0); }, 0);
          var kOcc = D.occurrencesAll(db, ktr, D.addDays(km[2], -1), D.addDays(km[2], 2)).filter(function (o) { return (o.orig || o.date) === km[2]; })[0];
          if (kOcc && !kOcc.paid && kGot >= kOcc.amount - 0.0105) paidMark(ktr.id, km[2], t.id);
        }
        return true;
      }
      var row = {id: sid, date: t.date, from: from, to: to, amount: amt, fromAccount: "", toAccount: "", loan: loan ? loan.l.id : "", key: loan ? loan.r.key : share ? share.key : "", note: loan ? loan.l.name : share ? (share.tr.name || "Regular payment") : String(t.name || ""), bankId: tag};
      if (share) { sharePaid[share.key] = Math.round((share.got + amt) * 100) / 100; if (sharePaid[share.key] >= share.o.amount - 0.0105 && from === p) paidMark(share.tr.id, share.o.orig || share.o.date, t.id); }
      if (acc && acc !== main) row[side] = acc;
      create("settlements", row); setTaken[sid] = true;
      return true;
    };
    // a payment between you two whose bank name doesn't say who it's to or from ("MISS S EXAMPLE", not your partner's
    // Budgie id): when your partner's bank feed has already taken it as settling up between you (the same two of you,
    // the same amount, 2 days either way, from their side, and not yet one of yours), it's the same payment seen from
    // here, so it's that, not other money in to check or spending. Only their bank feed's own record counts (a phone
    // can't write one), so nothing your partner logs can turn one of your payments into settling up.
    var theirFirst = function (t) {
      if (!partnerId || t.card) return false;
      var from = t.amount > 0 ? p : partnerId, to = t.amount > 0 ? partnerId : p, amt = Math.round(Math.abs(t.amount) * 100) / 100;
      var theirTag = function (x) { return x.indexOf(partnerId + ":") === 0; }, mineTag = function (x) { return x.indexOf(p + ":") === 0; };
      // (one an earlier read already linked it to is still that)
      var tag = p + ":" + t.id, sid = "bk-" + provider + "-" + t.id;
      if (setAll().some(function (s) { return ((s.from === p && s.to === partnerId) || (s.from === partnerId && s.to === p)) && (s.id === sid || setTags(s).indexOf(tag) >= 0); })) return true;
      return setAll().some(function (s) { var d = D.parseDate(s.date); return !bankTrue_(s.deleted) && !setTaken[s.id] && s.from === from && s.to === to && (near(+s.amount, amt) || lastLogged(s, amt)) && d && Math.abs(D.diff(d, t.date)) <= 2 && setTags(s).some(theirTag) && !setTags(s).some(mineTag); }) ||
        !!theirLoanSplit(from, to, amt, t.date) || !!theirShares(from, to, amt, t.date);
    };
    // ----- money moved from one pot to another: the bank shows it as two moves through the account at the same moment,
    // out of one pot and into the other for the same amount. That's one move, pot to pot (so To do's "Move £x from Food
    // pot to Flex pot" is ticked by it). One to one, within 10 minutes, the closest first; a bill's pot withdrawal never.
    var potTwin = Object.create(null);
    (function () {
      var mv = txList.filter(function (t) { return t.pot && t.amount && t.at && !t.declined && !t.reversed && !potPaid[t.id] && t.trigger !== "committed_spending" && !!accOf(t.pot, false); }), pairs = [];
      mv.forEach(function (o) { if (o.amount > 0) return; mv.forEach(function (i) { if (!(i.amount > 0) || i.pot === o.pot || i.acc !== o.acc || !same(i.amount, -o.amount)) return; var d = Math.abs(i.at - o.at); if (d <= 600000) pairs.push({o: o, i: i, d: d}); }); });
      pairs.sort(function (a, b) { return a.d - b.d; });
      pairs.forEach(function (x) { if (potTwin[x.o.id] || potTwin[x.i.id]) return; potTwin[x.o.id] = {t: x.i, out: true}; potTwin[x.i.id] = {t: x.o, out: false}; });
    })();
    txList.forEach(function (t) {
      if (!t.date) return;
      seen[t.id] = true;
      var mine = byBank[t.id] || byIdRow["bk-" + provider + "-" + t.id];
      // a row with the bank's id that isn't this person's (typed into the sheet by someone else): left alone
      if (mine && mine.person !== p) { Logger.log("Bank feed skipped transactions " + mine.id + ": it isn't " + p + "'s."); return; }
      // a pending hold that went to nothing, or a payment refused or reversed: drop the row the bank added
      if (t.declined || t.reversed || (!t.amount && t.pending !== undefined && (t.pending || pending[t.id]))) {
        delete pending[t.id];
        // (a payment you logged yourself that the hold was linked to is still yours: it's let go of the hold, to link to
        // the real charge when it comes, and marked to check. A card that was refused may have been paid another way)
        if (mine && !/^bk-/.test(mine.id) && mine.bankId && !bankTrue_(mine.deleted) && !t.reversed) update("transactions", mine.id, {bankId: "", review: true});
        // (a refused payment never took the money, whether or not it had been checked or filed by a rule while it was a hold)
        else if (mine && (mine.bankId || /^bk-/.test(mine.id)) && !bankTrue_(mine.deleted) && (t.reversed || t.declined || !t.amount || bankTrue_(mine.review))) update("transactions", mine.id, {deleted: true});
        db.exceptions.forEach(function (x) { var it = db.byId[x.item] || {}; if (String(x.bankId || "") === String(t.id) && /-bank(paid|day)?-/.test(String(x.id)) && (it.person === p || it.from === p) && !activeOccurrence(x.item, x.date)) update("exceptions", x.id, {deleted: true}); });
        // Older releases did not save the bank reference. Migrate an unambiguous cancelled match only;
        // another live payment assigned to the occurrence always takes precedence.
        var legacy = {}, words = bankMerchantKey_(t.name).split(" ").filter(function (w) { return w.length > 2; });
        db.exceptions.forEach(function (x) {
          if (x.bankId || x.by !== "bank" || !/-bank(paid|day)?-/.test(String(x.id))) return;
          var item = db.byId[x.item]; if (!item || !(item.person === p || item.from === p) || Math.abs(D.diff(x.newDate || x.date, t.date)) > 3) return;
          var names = bankMerchantKey_(item.name).split(" "), nameHit = words.some(function (w) { return names.indexOf(w) >= 0; });
          var expected = D.amountAt(db, item, x.date), actual = (db.byItem.exceptions[item.id] || []).filter(function (e) { return e.date === x.date && e.action === "amount" && /-bank-/.test(e.id); })[0];
          if (t.amount ? !near(Math.abs(t.amount), actual ? +actual.amount : expected) : !nameHit) return;
          var k = x.item + "|" + x.date, group = legacy[k] = legacy[k] || {rows: [], item: x.item, date: x.date, score: nameHit ? 0 : 1}; group.rows.push(x);
        });
        var groups = Object.keys(legacy).map(function (k) { return legacy[k]; }).sort(function (a, b) { return a.score - b.score; });
        if (groups.length && (groups.length === 1 || groups[0].score < groups[1].score)) {
          var group = groups[0], replacement = activeOccurrence(group.item, group.date);
          if (!replacement) group.rows.forEach(function (x) { update("exceptions", x.id, {deleted: true}); });
        }
        // and a pot, Space or Moneybox move the bank feed made from it (money that went back never reached the LISA)
        var moveBase = "bk-" + provider + "-" + t.id;
        Object.keys(moveRows).forEach(function (id) { var mv0 = moveRows[id]; if ((id === moveBase || id.indexOf(moveBase + "~") === 0) && mv0.person === p && !bankTrue_(mv0.deleted)) update("moves", mv0.id, {deleted: true}); });
        // and settling up between you that it stood for: the one this feed made is taken off (it comes back if the bank
        // shows the payment again); on one logged otherwise, it's only no longer listed as this payment
        var tagX = p + ":" + t.id;
        setAll().forEach(function (s) {
          if (!(s.from === p || s.to === p) || bankTrue_(s.deleted)) return;
          var tags = setTags(s); if (s.id !== moveBase && tags.indexOf(tagX) < 0) return;
          if (s.id === moveBase && tags.filter(function (x) { return x !== tagX; }).length === 0) update("settlements", s.id, {deleted: true});
          else update("settlements", s.id, {bankId: tags.filter(function (x) { return x !== tagX; }).join(",")});
        });
        return;
      }
      if (!t.amount) return;
      // only recent holds are watched (a later read only looks back 35 days, and the status has to stay small)
      if (t.pending && D.diff(t.date, today) < BANK_RECENT_DAYS_) pending[t.id] = {date: t.date, acc: t.acc}; else delete pending[t.id];
      var ext = t.acc;
      // one bank payment is a payment or a move, never both. One read as a payment before it could be a move (a
      // Moneybox payment before there was a LISA to put it in) becomes the move if nobody has checked it yet; one
      // that's been checked stays a payment. And a move stays a move.
      var asMove = function () {
        if (!mine || bankTrue_(mine.deleted)) return true;
        if (!(/^bk-/.test(mine.id) && bankTrue_(mine.review))) return false;
        update("transactions", mine.id, {deleted: true}); return true;
      };
      var mvEx = moveRows["bk-" + provider + "-" + t.id];
      var isMove = !!mvEx && mvEx.person === p && !bankTrue_(mvEx.deleted);
      // money between the current account and Flex (a repayment): one move, never spending, from whichever side the bank
      // has shown first (the current account's when both are in this read). (One from before you started is history, as before.)
      if (t.flexRepay && t.date >= st) {
        var creditA = flexCreditOf(t); if (!creditA) return;   // Flex not mapped yet (or set to be ignored): as for a pot
        var twin = flexTwin[t.id] ? byTx[flexTwin[t.id]] : null, cashSide = t.credit ? twin : t;
        var cashA = cashSide ? (paidFrom[cashSide.id] || accOf(cashSide.acc, true)) : accOf(primary, false); if (!cashA) return;
        var intoCredit = t.credit ? t.amount < 0 : t.amount > 0, amtF = Math.abs(t.amount);
        var liveMv = function (id) { var m = moveRows["bk-" + provider + "-" + id]; return m && m.person === p && !bankTrue_(m.deleted) ? m : null; };
        // the current-account side's own row: a payment you'd checked stays that payment (one bank payment is one thing);
        // one not checked yet is taken off, as the move stands for it
        var mineLive = !t.credit && mine && mine.person === p && !bankTrue_(mine.deleted), mineChecked = mineLive && !(/^bk-/.test(String(mine.id)) && bankTrue_(mine.review));
        var dropMine = function () { if (mineLive && !mineChecked) update("transactions", mine.id, {deleted: true}); };
        if (mineChecked) return;
        if (!liveMv(t.id)) {
          if (twin && liveMv(twin.id)) { dropMine(); return; }   // its other side's move (read first) stands for it
          if (t.credit && twin) return;                           // the current-account side, read now too, makes it
          if (!twin && flexCovered(t, creditA, cashA, amtF, intoCredit)) { dropMine(); return; }
          var sp = intoCredit ? stmtPick(t, creditA, amtF) : null;
          if (sp) {
            dropMine(); usedOcc[sp.occ.key] = true;
            if (!same(amtF, sp.occ.amount) || byId_("exceptions", "x-" + sp.item.id + "-" + sp.occ.orig + "-bank-" + p)) exception(sp.item.id, sp.occ.orig, amtF, "from " + label, t.id);
            dayChange(sp.occ, t.date, t.id); paidMark(sp.item.id, sp.occ.orig, t.id);
            return;
          }
        }
        dropMine();
        ownMove(t, intoCredit ? cashA : creditA, intoCredit ? creditA : cashA, amtF, null, intoCredit ? "Flex repayment" : "From Flex");
        return;
      }
      // a move between the account and a pot or Space
      if (t.pot) {
        var potAcc = accOf(t.pot, false), mainAcc = accOf(ext, false);
        if (!potAcc || !mainAcc) return;   // not mapped yet: it's listed in the status so it can be
        // (the pot's side of a bill paid from it: the bill is the payment, so this isn't a move too)
        if (potPaid[t.id]) { var pm0 = moveRows["bk-" + provider + "-" + t.id]; if (pm0 && pm0.person === p && !bankTrue_(pm0.deleted)) update("moves", pm0.id, {deleted: true}); return; }
        if (!asMove()) return;
        // (money moved from one pot straight to another: one move, pot to pot, made by its withdrawal's side)
        var tw = potTwin[t.id];
        if (tw) {
          var otherAcc = accOf(tw.t.pot, false), r0 = moveRows["bk-" + provider + "-" + t.id];
          if (!tw.out || otherAcc === potAcc) { if (r0 && r0.person === p && !bankTrue_(r0.deleted)) update("moves", r0.id, {deleted: true}); return; }
          ownMove(t, potAcc, otherAcc, Math.abs(t.amount), null, "");
          return;
        }
        var into = t.amount > 0, from = into ? mainAcc : potAcc, to = into ? potAcc : mainAcc, amt = Math.abs(t.amount);
        ownMove(t, from, to, amt, into ? paydayMatch(to, amt, t.date) : null);
        return;
      }
      var acc = paidFrom[t.id] || accOf(ext, true); if (!acc) return;   // an account set to be ignored
      if (t.amount > 0) {
        // money going out: Moneybox, a planned bill or transfer, or a payment
        if (/moneybox/i.test(t.name)) {
          var lisaB = null; db.budgets.forEach(function (b) { if (!lisaB && b.person === p && b.mode === "saving" && /lisa/.test(String((db.byId[b.account] || {}).kind))) lisaB = b; });
          var pmx = paydayMatch(null, t.amount, t.date, /lisa|isa/);
          var target = lisaB && near(D.amountAt(db, lisaB, t.date), t.amount) && lisaAcc ? lisaAcc : (isaAcc || lisaAcc);
          if ((pmx || target) && asMove()) {
            if (pmx) putMove(t, acc, pmx.to, t.amount, pmx.key, false, t.name); else putMove(t, acc, target.id, t.amount, "bank:" + t.id, true, t.name);
            return;
          }
        }
        if (isMove) return;
        {
          var po = mine ? null : plannedOut(t);
          // (a repayment to someone outside Budgie, unless a bill of the same amount has its name too)
          if (!(po && po.score < 10) && outsideRepay(t, mine, acc)) return;
          if (po) {
            usedOcc[po.occ.key] = true;
            if (po.kind === "bill" && (!same(t.amount, po.occ.amount) || byId_("exceptions", "x-" + po.item.id + "-" + po.occ.orig + "-bank-" + p))) exception(po.item.id, po.occ.orig, t.amount, "from " + label, t.id);
            if (po.kind === "bill" || po.kind === "transfer") { dayChange(po.occ, t.date, t.id); if (po.occ.item && po.occ.item.id) paidMark(po.occ.item.id, po.occ.orig, t.id); }
            return;
          }
        }
        // a payment to your partner that isn't a regular one (your half of something, paying them back): settling up
        // between you, never spending (unless you logged it yourself as a payment, which it's then linked to)
        if (!t.card && (namesPartner(t) || theirFirst(t)) && t.date >= st && !linkPick[t.id] && settleUp(t, mine)) return;
      } else {
        // money coming in: a refund counts against its budget; your pay is checked against what was expected
        if (!t.card) {
          // money in that's really a move into this account: from Moneybox (your Cash ISA or LISA), or one already in
          // Budgie as a move (logged in the app, or the bank's) of the same amount within 3 days
          var inAmt0 = -t.amount, boxIn = /moneybox/i.test(t.name) ? (isaAcc || lisaAcc) : null, myId = "bk-" + provider + "-" + t.id;
          var movedIn = function () { return Object.keys(moveRows).some(function (k) { var m = moveRows[k]; return m && m.id !== myId && m.person === p && !bankTrue_(m.deleted) && m.to === acc && near(+m.amount, inAmt0) && Math.abs(D.diff(m.date, t.date)) <= 3; }); };
          // (a money-in row an earlier read kept for one of those is taken off, and a Moneybox one becomes the move)
          if (mine && /^bk-/.test(mine.id) && !bankTrue_(mine.deleted) && +mine.amount < 0 && !mine.budget && (boxIn || movedIn())) {
            update("transactions", mine.id, {deleted: true});
            if (boxIn && !movedIn()) putMove(t, boxIn.id, acc, inAmt0, "bank:" + t.id, true, t.name);
            return;
          }
          // money from your partner is never your pay, however much it is. A regular payment from them (their rent share)
          // is in the plan already; anything else is them settling up with you
          if (!mine && namesPartner(t) && t.date >= st && !partnerPlanned(t) && settleUp(t, null)) return;
          // (one your partner's bank feed took as settling up, under a name that isn't theirs: that, even when an earlier
          // read kept it as other money in, unless you've said what it is since)
          if (!namesPartner(t) && t.date >= st && theirFirst(t) && settleUp(t, mine)) return;
          if (mine || namesPartner(t)) return;
          var pi = payIn(t);
          if (pi) { usedOcc[pi.o.key] = true; if (!same(-t.amount, pi.o.amount)) exception(pi.i.id, pi.o.orig, -t.amount, "from " + label, t.id); if (!pi.i.isPay) dayChange(pi.o, t.date, t.id); paidMark(pi.i.id, pi.o.orig, t.id); }
          // other money in that isn't planned (selling something, a friend paying you back, interest): kept as a payment of
          // less than nothing, for no budget, so it shows up in Recent and in the account it went into, and spends nothing.
          // Money that matches a planned income or a regular payment to you (Sophie's share of the rent) is already in the plan.
          var inAmt = -t.amount, plannedIn = false;
          var inWin = function (item) { return D.occurrences(db, item, D.addDays(t.date, -10), D.addDays(t.date, 11)).filter(function (o) { var d = planDay(o); return d >= D.addDays(t.date, -3) && d < D.addDays(t.date, 4); }); };
          // (anything pay-sized near a payday is left for the pay check, which might not have seen that payday yet when a first read comes in parts)
          if (pi) plannedIn = true;
          db.transfers.forEach(function (tr) { if (tr.to === p) inWin(tr).forEach(function (o) { if (near(inAmt, o.amount)) plannedIn = true; }); });
          if (plannedIn || movedIn()) return;
          // (money in already marked as a planned income's receipt, the pay say, naming this bank payment, is that income:
          // never brought in again as other money in, even once a later read no longer takes it for the pay)
          if (db.exceptions.some(function (x) { return x.bankId === t.id && !bankTrue_(x.deleted) && /paid/i.test(String(x.action || "")) && db.income.some(function (i) { return i.id === x.item && i.person === p; }); })) return;
          if (boxIn) { putMove(t, boxIn.id, acc, inAmt, "bank:" + t.id, true, t.name); return; }
          // (or money back from one of your own accounts, by a name you've said that of before: that move again)
          var mvIn = bankMoveRule_(db, p, t.name, acc);
          create("transactions", {id: "bk-" + provider + "-" + t.id, date: t.date, person: p, amount: t.amount, budget: mvIn, account: acc, split: "", splitHint: "", note: t.name, source: provider, bankId: t.id, review: !mvIn && t.date >= st});
          return;
        }
      }
      // a payment (or card refund)
      // One the bank brought in first that you then logged yourself as well (by hand after paying, or a Peckish shop
      // posted later) and haven't checked yet: the one you logged is linked to it and the bank's copy is taken off, so it
      // isn't counted twice. (The same rules as linking one you logged before the bank saw it, and it has to name the
      // same shop.)
      // A Peckish shop posted after you'd already checked the bank's copy as food is the same shop too (Peckish posts
      // when you log the shop there, whether or not you've checked it in Budgie yet): it's linked the same way, and
      // keeps what you said the payment was for. One you log by hand after checking the bank's copy is left as its own
      // payment (more likely cash).
      // (which ones qualify is worked out with the pairs above)
      if (mine && /^bk-/.test(mine.id) && !bankTrue_(mine.deleted) && t.amount > 0) {
        var later = findDupe(t);
        if (later) { linkDupe(t, later, bankTrue_(mine.review) ? null : mine); update("transactions", mine.id, {deleted: true}); return; }
      }
      // one payment, one row: the bank's own copy of one that's linked to a row you logged (left by a write the sheet
      // couldn't make, between linking the one you logged and taking the bank's copy off) is taken off
      var twin = byIdRow["bk-" + provider + "-" + t.id];
      if (mine && !/^bk-/.test(mine.id) && !bankTrue_(mine.deleted) && twin && twin !== mine && twin.person === p && String(twin.bankId) === String(t.id) && !bankTrue_(twin.deleted)) update("transactions", twin.id, {deleted: true});
      if (mine) {
        var f = {}, confirmed = !bankTrue_(mine.review);
        // dismissed on a phone: it stays dismissed. Taken off by the bank feed itself (a hold that seemed to have gone):
        // the bank shows it again, so it comes back
        if (bankTrue_(mine.deleted)) { if (!(String(mine.by) === "bank" && (mine.bankId || /^bk-/.test(mine.id)))) return; f.deleted = false; }
        if (!same(+mine.amount, t.amount)) f.amount = t.amount;      // a pending payment settled at a different amount
        // A hold the bank names differently once it settles ("AMZN MKTP UK*AB12" as Amazon): the bank's own copy takes its
        // new name when its note is still the name the bank gave it, and one nobody has checked yet is filed again by it
        // (a rule for Amazon, say), as if it had come in with that name
        var renamed = /^bk-/.test(String(mine.id)) && !!t.name && !!mine.bankName && String(mine.note || "") === String(mine.bankName) && t.name !== mine.bankName;
        if (renamed) {
          f.note = t.name; f.bankName = t.name;
          if (!confirmed && !mine.split && !mine.parts && !mine.billId && !mine.refundOf && !mine.loanItem && !mine.planId) {
            var gr = bankGuess_(db, p, t.name, t.category, t.date, t.card && t.amount > 0 && (acc === main || (accRow[acc] || {}).kind === "credit"), acc);
            if (gr.budget) { f.budget = gr.budget; f.splitHint = gr.splitHint || ""; f.review = t.date >= st && !gr.pool && !gr.rule; }
          }
        }
        // (the bank's name, kept when the note says something else: a payment you logged, or a note you changed)
        else if (t.name && bankMerchantKey_(t.name) && bankMerchantKey_(t.name) !== bankMerchantKey_(mine.note) && mine.bankName !== t.name) f.bankName = t.name;
        if (paidFrom[t.id] && confirmed && mine.account !== acc && /^bk-/.test(mine.id)) f.account = acc;   // paid from a bills pot
        if (!confirmed) { if (mine.account !== acc && /^bk-/.test(mine.id)) f.account = acc;   // the account was mapped since
          // (it turned out to be paid from a pot, a bills pot say: Budgie's guess from when it looked like a card payment
          // from Main no longer holds, so it guesses again for where it was really paid from)
          if (f.account && !(acc === main || (accRow[acc] || {}).kind === "credit") && mine.budget && !mine.split) { var g1 = bankGuess_(db, p, t.name, t.category, t.date, false, acc); f.budget = g1.budget; if (g1.pool) f.review = false; }
          if (!mine.note && t.name) f.note = t.name; if (!mine.budget) { var g0 = bankGuess_(db, p, t.name, t.category, t.date, t.card && t.amount > 0 && (acc === main || (accRow[acc] || {}).kind === "credit"), acc); if (g0.budget) { f.budget = g0.budget; if (!mine.split && g0.splitHint) f.splitHint = g0.splitHint; if (g0.pool) f.review = false; } } }
        if (Object.keys(f).length) update("transactions", mine.id, f);
        return;
      }
      // the same payment logged by hand (to the penny, within 2 days, best if the name matches) or by Peckish (a shop's
      // estimate: the shop's name, within 15% or £5, within 3 days): link it instead of adding it twice
      var eid = "bk-" + provider + "-" + t.id, dupe = t.amount ? findDupe(t) : null;
      if (dupe) { linkDupe(t, dupe); return; }
      // (only a card payment from your main account or Flex falls back to everyday spending: one from a bills pot is a bill)
      var g = bankGuess_(db, p, t.name, t.category, t.date, t.card && t.amount > 0 && (acc === main || (accRow[acc] || {}).kind === "credit"), acc);
      // review: a guess Budgie made (history, the bank's category, your everyday budget), counted straight away and
      // shown on Home so it can be changed in one tap. A shop you've set a rule for isn't a guess.
      var row = {id: eid, date: t.date, person: p, amount: t.amount, budget: g.budget, account: acc, split: "", splitHint: g.splitHint || "", note: t.name, bankName: t.name, source: provider, bankId: t.id,
        review: t.date >= st && !g.pool && !g.rule};   // payments from before you started Budgie are history, nothing to check
      // a card refund of the whole of a payment at the same shop in the last 60 days (an order that failed, say): it's
      // that payment's refund, for the same budget and split, so it puts back what the payment took and needs no check
      if (t.card && t.amount < 0) { var orig = refundFor(t); if (orig) { row.refundOf = orig.id; row.budget = orig.budget || row.budget; row.split = orig.split || ""; row.splitHint = ""; row.review = false; refunded[orig.id] = true; } }
      create("transactions", row);
      // (one the bank listed before its payment, the same day say: looked for again once the whole read is in)
      if (t.card && t.amount < 0 && !row.refundOf) lateRefunds.push({t: t, row: row});
    });
    // a card refund the bank listed before the payment it gives back (a failed order refunded the same day): its payment
    // is in this read too, so it's that payment's refund, as it would have been the other way round
    lateRefunds.forEach(function (lr) {
      var orig = refundFor(lr.t), row = lr.row; if (!orig || orig.id === row.id) return;
      row.refundOf = orig.id; row.budget = orig.budget || row.budget; row.split = orig.split || ""; row.splitHint = ""; row.review = false; refunded[orig.id] = true;
    });

    // one balance per mapped account per day
    var valNow = {};
    data.accounts.forEach(function (a) {
      var acc = accOf(a.extId, false); if (!acc || a.balance === null || a.balance === undefined || isNaN(+a.balance)) return;   // no balance given: nothing saved, never £0
      valNow["bk-" + a.extId + "-" + today] = true;
      // (Flex's balance is already what Budgie keeps for a credit account: negative is owed; above nothing is money in hand)
      var id = "bk-" + a.extId + "-" + today, ex = byId_("valuations", id), amount = +a.balance;
      if (ex && (byId_("accounts", ex.account) || {}).owner !== p) { Logger.log("Bank feed skipped valuations " + id + ": it isn't " + p + "'s."); return; }
      if (ex) { if (!same(+ex.amount, amount) || ex.account !== acc) update("valuations", id, {amount: amount, account: acc}); }
      else create("valuations", {id: id, account: acc, date: today, amount: amount, note: "from " + label});
    });
    // (today's balance from a pot no longer brought in, set to ignore or closed since this morning, comes off: it
    // isn't part of that account any more)
    if (data.accounts.length) readTable_("valuations").rows.forEach(function (v) {
      var id = String(v.id || ""); if (!/^bk-/.test(id) || id.slice(-today.length - 1) !== "-" + today || valNow[id] || bankTrue_(v.deleted) || D.parseDate(v.date) !== today) return;
      if ((byId_("accounts", v.account) || {}).owner !== p) return;
      update("valuations", id, {deleted: true});
    });

    // a pending payment this read should have seen but didn't, more than a week old: the hold was dropped
    Object.keys(pending).forEach(function (id) {
      var x = pending[id]; if (seen[id] || !x || !x.date) return;
      if (windowFrom && x.date < windowFrom) return;   // older than this read: can't tell
      if (unseen(x)) return;   // its pot's feed couldn't be read this time: can't tell
      if (D.diff(x.date, today) <= BANK_PENDING_DROP_DAYS_) return;
      var row = byBank[id] || byIdRow["bk-" + provider + "-" + id];
      if (row && row.person === p && /^bk-/.test(row.id) && !bankTrue_(row.deleted)) { update("transactions", row.id, {deleted: true}); updates[updates.length - 1].pend = {id: id, x: x}; }
      // (one you logged yourself is let go of the dropped hold instead, so it can link to the real charge)
      else if (row && row.person === p && !used[row.id] && !bankTrue_(row.deleted) && String(row.bankId || "") === String(id)) { update("transactions", row.id, {bankId: "", review: true}); updates[updates.length - 1].pend = {id: id, x: x}; }
      delete pending[id];
    });
    Object.keys(pending).forEach(function (id) { if (!pending[id] || !pending[id].date || D.diff(pending[id].date, today) >= BANK_RECENT_DAYS_) delete pending[id]; });

    // New rows first, in one write per tab, so what was read is kept even if this run runs short of time. Then the
    // changes, every row on its own (one that can't be written is skipped and logged, and the rest go on). Each is a
    // write of its own, and a first import can link hundreds of rows you logged by hand, so they stop in good time
    // (Apps Script stops a run at 6 minutes and would lose the lot): the rest are made on the next run, which finds
    // the rows already written and only does what's left.
    var now = Date.now(), added = 0, updated = 0, failed = 0, stopAt = BANK_T0_ ? BANK_T0_ + BANK_APPLY_STOP_ : 0, stopped = false;
    Object.keys(newRows).forEach(function (t) { added += bankAppend_(p, t, newRows[t], now); });
    SpreadsheetApp.flush();
    for (var ui = 0; ui < updates.length; ui++) {
      var u = updates[ui];
      if (stopAt && Date.now() > stopAt) { stopped = true; if (u.pend) pending[u.pend.id] = u.pend.x; continue; }   // a hold not taken off yet is still watched
      try { applyOne_(p, {op: "put", table: u.t, row: u.row}, now, "bank", {sys: true}); updated++; }
      // (a hold that couldn't be taken off is still watched, and the next read doesn't skip saving, so it's tried again)
      catch (e) { failed++; if (u.pend) pending[u.pend.id] = u.pend.x; Logger.log("Bank feed skipped " + u.t + " " + u.row.id + ": " + (e && e.message || e)); }
    }
    SpreadsheetApp.flush();
    var s1 = bankStatus_(p); s1.pending = pending; delete s1.peers;
    // (the older pairs left as they were, for as long as a wide read could see them again)
    var oldKeep = {}, oldFrom = D.addDays(today, -120); Object.keys(potOld).forEach(function (id) { if (String(potOld[id]) >= oldFrom) oldKeep[id] = potOld[id]; });
    if (Object.keys(oldKeep).length) s1.potOld = oldKeep; else delete s1.potOld;
    bankSaveStatus_(p, s1);
    return {added: added, updated: updated, stopped: stopped, failed: failed};
  } finally { lock.releaseLock(); }
}
// new rows in one write per tab (a first import can be thousands of payments), checked like any other change
function bankAppend_(p, t, rows, now) {
  var tab = readTable_(t), sh = tab.sheet || ensureTab_(ss_(), t), head = tab.head.length ? tab.head : SCHEMA[t].concat(COMMON), seenId = {};
  rows = rows.filter(function (row) {
    var who = owner_(t, row);
    if (who !== null && who.indexOf(p) < 0) { Logger.log("Bank feed skipped " + t + " " + row.id + ": not " + p + "'s."); return false; }
    if (byId_(t, row.id) || seenId[row.id]) { Logger.log("Bank feed skipped " + t + " " + row.id + ": that id is already used."); return false; }
    seenId[row.id] = true; return true;
  });
  if (!rows.length) return 0;
  rows.forEach(function (row) {
    row.updated = now; row.by = "bank";
    Object.keys(row).forEach(function (k) { if (head.indexOf(k) < 0 && (SCHEMA[t].indexOf(k) >= 0 || COMMON.indexOf(k) >= 0)) { sh.getRange(1, head.length + 1).setValue(k); head.push(k); } });
  });
  tab.head = head;
  var first = sh.getLastRow() + 1, lines = rows.map(function (row) { return head.map(function (h) { return cell_(row[h]); }); });
  sh.getRange(first, 1, lines.length, head.length).setValues(lines);
  var idx = index_(t);
  rows.forEach(function (row, i) { var r = {_row: first + i}; Object.keys(row).forEach(function (k) { r[k] = row[k]; }); tab.rows.push(r); idx[row.id] = r; });
  return rows.length;
}

// ---------- disconnecting ----------
// why: shown in the status afterwards (when Budgie disconnected it itself)
// from the phone: waits for any read or sign-in in progress, so a token refreshed at that moment can't come back
function bankDisconnectLocked_(me, why) {
  var lock = bankLock_();
  if (!lock.tryLock(30000)) return {ok: false, error: "The bank is being read right now. Try again in a minute."};
  try { return bankDisconnect_(me, why); } finally { lock.releaseLock(); }
}
// Monzo: ends the session at Monzo too. An expired token is refreshed first, so the log-out really happens.
function monzoLogout_(me, tok) {
  var out = function (t) { try { return bankHttp_("post", MONZO_API_ + "/oauth2/logout", {headers: {Authorization: "Bearer " + t.access}}).code; } catch (e) { return 0; } };
  var code = tok.access ? out(tok) : 401;
  if (code === 401 || code === 403) { try { var fresh = monzoRefresh_(me, tok); code = out(fresh); } catch (e) {} }
  return code >= 200 && code < 300;
}
// call with the bank lock held (bankDisconnectLocked_), or from inside bankRun_
function bankDisconnect_(me, why) {
  var tok = bankGet_(bankKey_("TOKEN", me)), had = !!tok || !!bankGet_(bankKey_("CLIENT", me));
  // first, so a token refreshed at this moment is dropped as soon as it's saved (bankGone_)
  var conn = bankConnId_(tok || bankGet_(bankKey_("TOKEN_NEXT", me))); if (conn) bankSet_(bankKey_("GONE", me), conn);
  if (tok && tok.provider === "monzo") { var gone = monzoLogout_(me, tok); if (!gone) Logger.log("Monzo log-out didn't go through; Budgie has forgotten its key. To be sure, delete the client in the Monzo developer portal."); }
  bankDel_(bankKey_("TOKEN", me)); bankDel_(bankKey_("TOKEN_NEXT", me)); bankDel_(bankKey_("CLIENT", me));
  bankStates_().forEach(function (x) { if (!x.v || x.v.person === me) bankDel_(x.k); });
  bankSaveStatus_(me, {provider: "", accounts: [], lastSync: 0, lastError: why || ""});
  if (had) bankNotify_(me, why ? "Budgie disconnected the bank (" + why + ")" : "the bank was disconnected");
  return {ok: true};
}

// ---------- polling (no webhooks) ----------
function bankPeople_() { return readTable_("people").rows.map(function (r) { return r.id; }).filter(function (id) { return id && bankGet_(bankKey_("TOKEN", id)); }); }
function bankPoll() {
  CACHE_ = {}; bankStart_(); bankMoveSecrets_();
  try { if (typeof healTriggers_ === "function") healTriggers_(false); } catch (e) {}
  // a first import still coming in (which can take most of a run) goes last, so the other one of you is still read
  var people = bankPeople_(), done = {}; people.forEach(function (p) { done[p] = !!bankStatus_(p).fullDone; });
  people.sort(function (a, b) { return (done[a] ? 0 : 1) - (done[b] ? 0 : 1); });
  people.forEach(function (p) {
    var s = bankStatus_(p);
    if (s.needsReconnect || (s.backoffUntil && s.backoffUntil > Date.now())) return;
    if (Date.now() - BANK_T0_ > BANK_READ_BUDGET_ / 2) return;   // the next poll reads the rest, well inside the 6 minutes
    try { bankRun_(p); } catch (e) {}
  });
}
// runs every minute only while a new Monzo connection waits to be approved, or a first read of your history has
// more to bring in, then removes itself
function bankPendingImports() {
  CACHE_ = {}; bankStart_(); bankMoveSecrets_();
  var waiting = 0;
  bankPeople_().forEach(function (p) {
    var s = bankStatus_(p), more = (s.again || (s.cursor && !s.fullDone)) && !s.needsReconnect; if (!s.waiting && !more) return;
    // (runs cut off at 6 minutes count too, so they can't go on every minute either)
    if (!s.waiting && (+s.minuteFails || 0) >= BANK_MINUTE_TRIES_) return;
    if (s.waiting && !(s.firstUntil > Date.now())) { s.waiting = false; s.needsReconnect = true; s.lastError = "Budgie wasn't approved in the Monzo app in time. Reconnect and approve it there."; bankSaveStatus_(p, s); return; }
    if (Date.now() - BANK_T0_ > BANK_READ_BUDGET_ / 2) { waiting++; return; }   // the next minute
    var res = bankRun_(p), s2 = bankStatus_(p);
    // a history that keeps failing to come in (not just waiting for the approval) stops being tried every minute
    // after a few goes, so it can't use up the owner's daily allowance of trigger time; the 15-minute read carries on
    // with it, and the next one that works starts the minute runs again
    var fails = res.ok || s2.waiting ? 0 : (+s2.minuteFails || 0) + 1;
    if (fails !== (+s2.minuteFails || 0)) { if (fails) s2.minuteFails = fails; else delete s2.minuteFails; bankSaveStatus_(p, s2); }
    if (s2.waiting || ((s2.again || (s2.cursor && !s2.fullDone)) && !s2.needsReconnect && fails < BANK_MINUTE_TRIES_)) waiting++;
  });
  if (!waiting) ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "bankPendingImports") ScriptApp.deleteTrigger(t); });
}
function bankEnsureMinuteTrigger_() {
  if (ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === "bankPendingImports"; })) return;
  ScriptApp.newTrigger("bankPendingImports").timeBased().everyMinutes(1).create();
}
function installBankTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "bankPoll") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("bankPoll").timeBased().everyMinutes(15).create();
  if (typeof wantTriggers_ === "function") wantTriggers_(["bankPoll"]);
  Logger.log("Bank feeds are read every 15 minutes.");
}
