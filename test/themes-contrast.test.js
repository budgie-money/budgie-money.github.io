// Every look Budgie offers, checked for contrast the way the screens actually use its colours:
// text 4.5:1 (WCAG AA), bars, lines, icons and state marks 3:1. Made-up nothing: colours only.
const fs = require("fs"), vm = require("vm"), path = require("path");
let vars = {};
const ctx = {document: {documentElement: {style: {setProperty: (k, v) => { vars[k.replace(/^--/, "")] = v; }}}, body: {classList: {toggle() {}}}, querySelector() { return null; }}, matchMedia: () => ({matches: false})};
ctx.window = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, "../themes.js"), "utf8"), ctx);
const T = ctx.BudgieThemes;
const rgb = h => { h = h.replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&"); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const hex = c => "#" + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const mix = (a, b, w) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v * w + y[i] * (1 - w))); };   // color-mix(in srgb, a w, b)
const lum = h => rgb(h).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
// how different two colours look (CIE76 distance in Lab): about 2 is just noticeable, 20 clearly a different colour
const lab = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
const apart = (a, b) => { const x = lab(a), y = lab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
let checks = 0, fails = [];
// [what, foreground, background, minimum] using the look's colours (v) the way the CSS combines them
const PAIRS = v => [
  // words
  ["text on a card", v.ink, v.card, 4.5], ["text on the page", v.ink, v.bg, 4.5], ["quiet text on a card", v.muted, v.card, 4.5], ["quiet text on the page", v.muted, v.bg, 4.5],
  ["links and the current tab", v.accent, v.card, 4.5], ["dashed Add buttons on the page", v.accent, v.bg, 4.5], ["button words", v["accent-ink"], v.accent, 4.5], ["hero words", v["hero-ink"], v.hero, 4.5],
  ["enough", v.good, v.card, 4.5], ["getting tight", v.warn, v.card, 4.5], ["short or over", v.bad, v.card, 4.5],
  ["money in", v["k-in"], v.card, 4.5], ["bills", v["k-bill"], v.card, 4.5], ["spending", v["k-spend"], v.card, 4.5], ["saving", v["k-save"], v.card, 4.5],
  ["text on a tint", v.ink, v.soft, 4.5], ["quiet text on a tint", v.muted, v.soft, 4.5], ["a toast", v.bg, v.ink, 4.5],
  // Home's status card: tinted with the theme colour, green when OK, amber when a bit fast (the bars' colour for it), red when over
  ["status words (theme)", v.ink, mix(v.accent, v.card, 0.13), 4.5], ["status words (OK)", v.ink, mix(v.good, v.card, 0.13), 4.5], ["status words (a bit fast)", v.ink, mix(v.warn, v.card, 0.13), 4.5], ["status words (over)", v.ink, mix(v.bad, v.card, 0.13), 4.5],
  ["status quiet words (theme)", v.muted, mix(v.accent, v.card, 0.13), 4.5], ["status quiet words (OK)", v.muted, mix(v.good, v.card, 0.13), 4.5], ["status quiet words (a bit fast)", v.muted, mix(v.warn, v.card, 0.13), 4.5], ["status quiet words (over)", v.muted, mix(v.bad, v.card, 0.13), 4.5],
  // little tags and answers
  ["on track tag", v.good, mix(v.good, v.card, 0.16), 4.5], ["behind tag", v.bad, mix(v.bad, v.card, 0.16), 4.5], ["paid tag", v.good, mix(v.good, v.card, 0.14), 4.5], ["late tag", v.bad, mix(v.bad, v.card, 0.12), 4.5],
  ["not counted yet tag", v.ink, mix(v.warn, v.card, 0.18), 4.5], ["a no answer", v.ink, mix(v.bad, v.card, 0.14), 4.5], ["a picked detail", v.ink, mix(v.accent, v.card, 0.22), 4.5],
  // bars, lines and marks
  ["enough bar", v.good, v.track, 3], ["tight bar", v.warn, v.track, 3], ["over bar", v.bad, v.track, 3], ["theme bar", v.accent, v.track, 3],
  ["chart line", v.accent, v.card, 3], ["pace marker on the track", v.ink, v.track, 3], ["switch words on the track", v.ink, v.track, 4.5], ["a tick on enough", v["accent-ink"], v.good, 3],
  ["money in mark", v["k-in"], mix(v["k-in"], v.card, 0.16), 3], ["bills mark", v["k-bill"], mix(v["k-bill"], v.card, 0.16), 3], ["spending mark", v["k-spend"], mix(v["k-spend"], v.card, 0.16), 3], ["saving mark", v["k-save"], mix(v["k-save"], v.card, 0.16), 3]
];
const check = (label, prefs) => {
  vars = {}; T.apply(prefs); const v = Object.assign({}, vars);
  for (const k of ["bg", "card", "ink", "muted", "line", "track", "accent", "accent-ink", "soft", "hero", "hero-ink", "good", "warn", "bad", "k-in", "k-bill", "k-spend", "k-save"]) if (!/^#[0-9a-f]{6}$/i.test(v[k] || "")) fails.push(label + ": " + k + " isn't a colour (" + v[k] + ")");
  for (const [what, fg, bg, min] of PAIRS(v)) { checks++; const r = ratio(fg, bg); if (r < min) fails.push(label + ": " + what + " " + r.toFixed(2) + " < " + min + " (" + fg + " on " + bg + ")"); }
  // "enough", "a bit fast" and "over" look clearly different from each other, and neither warning looks like the theme
  // colour (an amber theme's "a bit fast", or a red theme's "over", would read as just the theme)
  for (const [a, b] of [["good", "warn"], ["warn", "bad"], ["good", "bad"], ["accent", "warn"], ["accent", "bad"]]) { checks++; const d = apart(v[a], v[b]); if (d < 20) fails.push(label + ": " + a + " and " + b + " look alike (" + d.toFixed(0) + ", " + v[a] + " and " + v[b] + ")"); }
  // the three states must look different from each other on the track
  checks++; if (ratio(v.good, v.bad) < 1.25 && Math.abs(lum(v.good) - lum(v.bad)) < 0.05 && v.good.toLowerCase() === v.bad.toLowerCase()) fails.push(label + ": enough and over look the same");
};
for (const k of Object.keys(T.COLOURS)) for (const mode of ["light", "dark"]) check("colour " + k + " " + mode, {colour: k, mode});
for (const h of T.PALETTE) for (const mode of ["light", "dark"]) check("swatch " + h + " " + mode, {colour: h, mode});
for (const k of Object.keys(T.SPECIAL)) for (const easy of [false, true]) check("theme " + k + (easy ? " (easy read)" : ""), {special: k, easy});
// colours picked by hand: hues all the way round at three strengths, light and dark
const hx = (h, s, l) => { const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2, r = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6]; return hex(r.map(v => (v + m) * 255)); };
for (let h = 0; h < 360; h += 10) for (const [s, l] of [[0.9, 0.5], [0.5, 0.35], [0.15, 0.6], [0.7, 0.8]]) for (const mode of ["light", "dark"]) check("picked " + hx(h, s, l) + " " + mode, {colour: hx(h, s, l), mode});
// every theme and swatch has a plain name (no abbreviations), and none repeat
const names = Object.keys(T.SPECIAL).map(k => T.SPECIAL[k].name).concat(T.PALETTE.map(h => T.nameOf ? T.nameOf(h) : ""));
checks++; if (new Set(names).size !== names.length) fails.push("names repeat: " + names.filter((n, i) => names.indexOf(n) !== i).join(", "));
for (const n of names) { checks++; if (!n || /\b[A-Z]{2,}\b|\.|&|\d/.test(n)) fails.push("name not plain: " + JSON.stringify(n)); }
for (const k of Object.keys(T.SPECIAL)) { checks++; if (!T.SPECIAL[k].group) fails.push("theme " + k + " has no group"); }
// each group fills the picker's grid of two, with no card left on its own at the end
for (const [g] of T.GROUPS) { checks++; const n = Object.keys(T.SPECIAL).filter(k => T.SPECIAL[k].group === g).length; if (n % 2) fails.push("the " + g + " group has " + n + " themes, so its last card is on its own"); }
if (fails.length) { console.log(fails.slice(0, 80).join("\n")); console.log(fails.length + " contrast problems in " + checks + " checks"); process.exit(1); }
console.log("All " + checks + " contrast checks passed: " + Object.keys(T.SPECIAL).length + " themes, " + T.PALETTE.length + " colours light and dark, and 288 picked colours.");
