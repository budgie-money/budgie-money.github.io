// Serves the app and a stand-in for the Apps Script web app, loaded with the test household.
const http = require("http"), fs = require("fs"), path = require("path");
// tests only: the sheet's own clock can be set, so a test that fixes the page's date gets the partner summary and the
// emails worked out for that day too, not for the real one. BUDGIE_TODAY=YYYY-MM-DD at start, or GET /clock?d=YYYY-MM-DD
// (midday London; time then flows on from there)
const RealDate = Date; let clockOffset = 0;
class TestDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + clockOffset); } static now() { return RealDate.now() + clockOffset; } }
const setClock = d => { clockOffset = /^\d{4}-\d{2}-\d{2}$/.test(d || "") ? new RealDate(d + "T12:00:00Z").getTime() - RealDate.now() : 0; };
global.Date = TestDate; setClock(process.env.BUDGIE_TODAY);
const makeEnv = require("./fake-gas.js"), fixture = require(process.env.FIX || "./fixture.js");
const env = makeEnv(), c = env.ctx;
c.setup();
const fx = fixture();
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
c.CACHE_ = {}; c.setup();
const ROOT = path.join(__dirname, ".."), PORT = +process.env.PORT || 8790;
const link = who => "http://localhost:" + PORT + "/#connect=" + Buffer.from(JSON.stringify({u: "http://localhost:" + PORT + "/exec", k: env.props["KEY_" + who]})).toString("base64url");
fs.writeFileSync(path.join(__dirname, ".links.json"), JSON.stringify({ethan: link("ethan"), sophie: link("sophie")}));
const types = {".html": "text/html", ".js": "text/javascript", ".webmanifest": "application/manifest+json", ".png": "image/png", ".json": "application/json"};
http.createServer((req, res) => {
  if (req.url.startsWith("/exec")) { let b = ""; req.on("data", d => b += d); req.on("end", () => { c.CACHE_ = {}; let body = {}; try { body = JSON.parse(b || "{}"); } catch (e) {} const out = c.handle_(body); res.writeHead(200, {"Content-Type": "application/json", "Access-Control-Allow-Origin": "*"}); res.end(out.text); }); return; }
  // tests only: give a person a new Budgie key (or put back the one given), and answer with its connect link
  if (req.url.startsWith("/rekey")) { const q = new URLSearchParams(req.url.split("?")[1] || ""), who = q.get("who"); const old = env.props["KEY_" + who]; env.props["KEY_" + who] = q.get("k") || c.makeKey_(); c.keysChanged_(); res.end(JSON.stringify({link: link(who), old})); return; }
  if (req.url.startsWith("/clock")) { setClock(new URLSearchParams(req.url.split("?")[1] || "").get("d")); res.end(JSON.stringify({now: new Date().toISOString()})); return; }
  if (req.url.startsWith("/dump")) { const t = decodeURIComponent(req.url.split("?")[1] || "transactions"); c.CACHE_ = {}; res.end(JSON.stringify(c.readTable_(t).rows)); return; }
  let p = req.url.split("?")[0].split("#")[0]; if (p === "/") p = "/index.html";
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, {"Content-Type": types[path.extname(f)] || "application/octet-stream"}); fs.createReadStream(f).pipe(res);
}).listen(PORT, () => console.log("listening " + PORT));
