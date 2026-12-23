/* Budgie themes: light, dark, a choice of colour, and a few special looks. */
(function () {
  // Budgie 2: night royal blue, with lime for "enough" and magenta for "short" (the app icons' colours)
  var LIGHT = {bg: "#EEF1FA", card: "#FFFFFF", ink: "#121A3A", muted: "#525D86", line: "#D6DCF0", line2: "#E7EBF7", track: "#E1E6F5", good: "#3F7A00", warn: "#9A5800", bad: "#B5165F", "accent-ink": "#FFFFFF", "hero-ink": "#FFFFFF",
    // each kind of money has its own colour everywhere it shows: coming in, bills, spending, saving (the same whatever the theme colour)
    "k-in": "#3F7A00", "k-bill": "#7A3FC2", "k-spend": "#2F4FD8", "k-save": "#A86A00"};
  var DARK = {bg: "#0D1530", card: "#162048", ink: "#EEF2FF", muted: "#A9B3DA", line: "#29356E", line2: "#1F2A5A", track: "#25306A", good: "#A6E04A", warn: "#F5B54A", bad: "#F25FA6", "accent-ink": "#0D1530", "hero-ink": "#0D1530",
    "k-in": "#A6E04A", "k-bill": "#C3A6FF", "k-spend": "#8DA4FF", "k-save": "#F5C661"};
  var COLOURS = {
    blue: {name: "Royal blue", light: "#2F4FD8", dark: "#8DA4FF", softL: "#E4E9FC", softD: "#1E2A5E"},
    green: {name: "Green", light: "#2F7D6D", dark: "#6CC4AE", softL: "#E2F1ED", softD: "#1F3631"},
    purple: {name: "Purple", light: "#5E43A0", dark: "#B7A2E8", softL: "#ECE7F7", softD: "#2A2340"},
    orange: {name: "Orange", light: "#A84C08", dark: "#F2A766", softL: "#F8EBDF", softD: "#3A2A1C"},
    pink: {name: "Pink", light: "#A3346A", dark: "#F09BC2", softL: "#F7E5EE", softD: "#3A2130"},
    teal: {name: "Teal", light: "#00766E", dark: "#42D6C3", softL: "#DCF3EE", softD: "#123A34"},
    slate: {name: "Slate", light: "#3D4A5C", dark: "#AEB9C7", softL: "#E6E9EE", softD: "#262E39"}
  };
  var svg = function (s) { return "url(\"data:image/svg+xml," + encodeURIComponent(s) + "\")"; };
  var SPECIAL = {
    dreamland: {name: "Dreamland", note: "Inspired by Disenchantment: royal purple, gold and parchment",
      vars: {bg: "#F4EAD5", card: "#FFF8EA", ink: "#2B1B3D", muted: "#6A5878", line: "#E3D5B8", line2: "#EFE4CD", track: "#E8DCC3", accent: "#6B3FA0", "accent-ink": "#FFF8EA", soft: "#EDE1F3", hero: "#3E2465", "hero-ink": "#F5C451", good: "#2E6B3A", warn: "#8F4A00", bad: "#9E2626", "k-in": "#2E6B3A", "k-bill": "#8A3F8F", "k-spend": "#2F5E9E", "k-save": "#A8790A",
        font: "'Plus Jakarta Sans', system-ui, sans-serif", head: "'Fredoka', 'Plus Jakarta Sans', sans-serif", radius: "20px",
        pattern: svg("<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><g fill='#C9A64D' opacity='.22'><path d='M20 14l2 5 5 2-5 2-2 5-2-5-5-2 5-2z'/><path d='M84 66l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z'/><circle cx='60' cy='30' r='1.6'/><circle cx='100' cy='100' r='1.6'/><circle cx='30' cy='90' r='1.2'/></g></svg>")}},
    hunter: {name: "Monster hunter", note: "Inspired by The Witcher: dark steel, silver and amber",
      vars: {bg: "#121314", card: "#1C1E21", ink: "#E7E3DA", muted: "#A39E93", line: "#2E3136", line2: "#26292D", track: "#2E3136", accent: "#C9A24A", "accent-ink": "#121314", soft: "#2B2720", hero: "#3A1C18", "hero-ink": "#F0E6D2", good: "#8FC79A", warn: "#E3B067", bad: "#E07A6E", "k-in": "#8FC79A", "k-bill": "#B9A0D8", "k-spend": "#8FB4DD", "k-save": "#D9B45E",
        font: "'Plus Jakarta Sans', system-ui, sans-serif", head: "'Cinzel', Georgia, serif", radius: "10px",
        pattern: svg("<svg xmlns='http://www.w3.org/2000/svg' width='90' height='90'><path d='M0 45h90M45 0v90' stroke='#FFFFFF' stroke-opacity='.025'/></svg>")}},
    dragon: {name: "Dragon rider", note: "Inspired by Fourth Wing: black, gold and dragon scales",
      vars: {bg: "#0C0C0E", card: "#19181B", ink: "#F6EEDC", muted: "#BFB39A", line: "#48402E", line2: "#302C25", track: "#353027", accent: "#E2BC61", "accent-ink": "#181205", soft: "#332C1D", hero: "#292215", "hero-ink": "#FFE3A0", good: "#7FE0AE", warn: "#E9C46A", bad: "#FF8F80", "k-in": "#7FE0AE", "k-bill": "#C4A8F0", "k-spend": "#8CC1F0", "k-save": "#E9C46A",
        font: "'Plus Jakarta Sans', system-ui, sans-serif", head: "'Cinzel', Georgia, serif", radius: "16px",
        pattern: svg("<svg xmlns='http://www.w3.org/2000/svg' width='40' height='20'><path d='M0 20a10 10 0 0 1 20 0M20 20a10 10 0 0 1 20 0M-10 10a10 10 0 0 1 20 0M10 10a10 10 0 0 1 20 0M30 10a10 10 0 0 1 20 0' fill='none' stroke='#E2BC61' stroke-opacity='.08'/></svg>")}}
  };
  SPECIAL.nebula = {"name":"Nebula","note":"Deep space, electric violet and distant stars","vars":{"bg":"#101024","card":"#1C1B35","ink":"#F0EEFF","muted":"#B9B4D7","line":"#3D375B","line2":"#2D2947","track":"#3D375B","accent":"#BCA1FF","accent-ink":"#190D36","soft":"#32264F","hero":"#34215C","hero-ink":"#F4EAFF","good":"#8ADBBE","warn":"#F3BC83","bad":"#FF9DAD","k-in":"#8ADBBE","k-bill":"#C9ADFF","k-spend":"#8ACBFF","k-save":"#F0D181","font":"'Plus Jakarta Sans', system-ui, sans-serif","head":"'Plus Jakarta Sans', system-ui, sans-serif","radius":"18px","pattern":"none"}};
  SPECIAL.hyperspace = {"name":"Hyperspace","note":"Inspired by Star Wars: midnight blue, starlight and blue sabres","vars":{"bg":"#080F1D","card":"#111F34","ink":"#EBF4FF","muted":"#A4BBD7","line":"#2D4566","line2":"#21334E","track":"#2B4264","accent":"#65C6FF","accent-ink":"#071725","soft":"#173653","hero":"#123F69","hero-ink":"#EBF8FF","good":"#87DBB5","warn":"#F5C46B","bad":"#FF9D97","k-in":"#87DBB5","k-bill":"#B6AFFF","k-spend":"#65C6FF","k-save":"#F5C46B","font":"'Plus Jakarta Sans', system-ui, sans-serif","head":"'Plus Jakarta Sans', system-ui, sans-serif","radius":"12px","pattern":"none"}};
  SPECIAL.winter = {"name":"Winter morning","note":"Snow, frosted pine and crisp blue skies","vars":{"bg":"#EDF5F8","card":"#FCFEFF","ink":"#173541","muted":"#4D6C78","line":"#CDDFE6","line2":"#E1EBEF","track":"#D9E6EC","accent":"#226C92","accent-ink":"#FFFFFF","soft":"#DCEEF5","hero":"#CDE7F0","hero-ink":"#153F53","good":"#20654A","warn":"#8A480D","bad":"#A52B32","k-in":"#20654A","k-bill":"#6A5196","k-spend":"#226C92","k-save":"#95600B","font":"'Plus Jakarta Sans', system-ui, sans-serif","head":"'Plus Jakarta Sans', system-ui, sans-serif","radius":"20px","pattern":"none"}};
  SPECIAL.nebula.vars.pattern = svg("<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><g fill='#BAA5F5' opacity='.12'><circle cx='18' cy='25' r='1'/><circle cx='92' cy='46' r='1.4'/><circle cx='54' cy='126' r='1'/><circle cx='142' cy='115' r='.7'/></g></svg>");
  SPECIAL.hyperspace.vars.pattern = svg("<svg xmlns='http://www.w3.org/2000/svg' width='180' height='160'><g stroke='#65C6FF' stroke-opacity='.08'><path d='M16 20l5 18M120 84l4 14M50 128l2 8M164 14l2 10'/></g></svg>");
  SPECIAL.winter.vars.pattern = svg("<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><g fill='#538CA1' opacity='.11'><circle cx='20' cy='18' r='1.5'/><circle cx='95' cy='70' r='2'/><circle cx='48' cy='112' r='1'/></g></svg>");

  // Budgie 2.1: eight more looks (each checked for contrast in test/polish.test.js)
  var J = "'Plus Jakarta Sans', system-ui, sans-serif", BG = "'Bricolage Grotesque', 'Plus Jakarta Sans', system-ui, sans-serif", FR = "'Fraunces', Georgia, serif", CP = "'Chakra Petch', 'Plus Jakarta Sans', sans-serif", FD = "'Fredoka', 'Plus Jakarta Sans', sans-serif";
  var look = function (name, note, v, font, head, radius, pattern) { return {name: name, note: note, vars: Object.assign(v, {font: font, head: head, radius: radius, pattern: pattern || "none"})}; };
  SPECIAL.cherries = look("Cherries", "Inspired by AFC Bournemouth: cherry red and black stripes",
    {bg: "#110B0C", card: "#1D1415", ink: "#F8EEEC", muted: "#C7ACA9", line: "#41292A", line2: "#2D1E1F", track: "#3B2627", accent: "#F0525B", "accent-ink": "#160809", soft: "#3E1C20", hero: "#A3121C", "hero-ink": "#FFF2F0",
      good: "#86DCA0", warn: "#F7D36B", bad: "#FFA552", "k-in": "#86DCA0", "k-bill": "#CDB0FF", "k-spend": "#93B8FF", "k-save": "#F7D36B"}, J, BG, "16px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><path d='M0 0h12v48H0zM24 0h12v48H24z' fill='#E31B23' fill-opacity='.045'/></svg>"));
  SPECIAL.arc = look("Arc reactor", "Inspired by Iron Man: hot-rod red, gold and a cyan glow",
    {bg: "#0E0F14", card: "#1A1B22", ink: "#F5F1E8", muted: "#B9B3A6", line: "#363743", line2: "#25262E", track: "#31323C", accent: "#F2C14E", "accent-ink": "#1A1200", soft: "#3A3018", hero: "#7E1A12", "hero-ink": "#FFE6A3",
      good: "#63E3F0", warn: "#FFAE5C", bad: "#FF7B7B", "k-in": "#63E3F0", "k-bill": "#D8AAFF", "k-spend": "#93B8FF", "k-save": "#F2C14E"}, J, CP, "12px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><g fill='none' stroke='#63E3F0' stroke-opacity='.05'><circle cx='80' cy='80' r='30'/><circle cx='80' cy='80' r='46'/></g></svg>"));
  SPECIAL.brick = look("Brick by brick", "Toy-brick blue, red and sunny yellow on white",
    {bg: "#FFF7D9", card: "#FFFFFF", ink: "#1B1B1B", muted: "#5E5745", line: "#EADFB3", line2: "#F4ECCB", track: "#F1E7BE", accent: "#0055BF", "accent-ink": "#FFFFFF", soft: "#E3EDFB", hero: "#C4100F", "hero-ink": "#FFF7D9",
      good: "#1F7A3E", warn: "#8A5A00", bad: "#B0005A", "k-in": "#1F7A3E", "k-bill": "#6B3FB0", "k-spend": "#0055BF", "k-save": "#8A5A00"}, J, FD, "10px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='36' height='36'><g fill='#F2CD37' fill-opacity='.22'><circle cx='9' cy='9' r='5'/><circle cx='27' cy='27' r='5'/></g></svg>"));
  SPECIAL.studio = look("Night studio", "A late-night mixing desk: charcoal, meter green and orange",
    {bg: "#131417", card: "#1E2024", ink: "#ECEDEF", muted: "#AAAEB6", line: "#35383E", line2: "#282A2F", track: "#2F3237", accent: "#FF8C2B", "accent-ink": "#1A0E00", soft: "#3A2918", hero: "#26292E", "hero-ink": "#FFB067",
      good: "#8DE36C", warn: "#F5D547", bad: "#FF6F8A", "k-in": "#8DE36C", "k-bill": "#BBA6FF", "k-spend": "#7FB9FF", "k-save": "#F5D547"}, J, BG, "14px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='40' height='24'><path d='M0 12h40' stroke='#FFFFFF' stroke-opacity='.03'/></svg>"));
  SPECIAL.blossom = look("Cherry blossom", "Soft petal pink, plum and spring leaves",
    {bg: "#FBF0F3", card: "#FFFFFF", ink: "#3A1F2B", muted: "#7A5765", line: "#F0D8E0", line2: "#F6E7EC", track: "#F3DFE6", accent: "#A8386A", "accent-ink": "#FFFFFF", soft: "#F8E2EB", hero: "#6E2C4F", "hero-ink": "#FFE9F1",
      good: "#3B7A2C", warn: "#8C5A00", bad: "#B3261E", "k-in": "#3B7A2C", "k-bill": "#6D4BB0", "k-spend": "#2F5FB8", "k-save": "#8C5A00"}, J, FR, "22px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><g fill='#E79BB8' fill-opacity='.18'><ellipse cx='22' cy='20' rx='4' ry='2.4' transform='rotate(30 22 20)'/><ellipse cx='88' cy='76' rx='3.4' ry='2' transform='rotate(-20 88 76)'/></g></svg>"));
  SPECIAL.pine = look("Pine forest", "Deep evergreen, moss and woodsmoke",
    {bg: "#0E1712", card: "#16231B", ink: "#EAF2EC", muted: "#A8BBAE", line: "#2C3E32", line2: "#213027", track: "#29392E", accent: "#9DD68B", "accent-ink": "#0E1712", soft: "#24392B", hero: "#2E5A3C", "hero-ink": "#F2F8EC",
      good: "#CDEB6E", warn: "#F2C268", bad: "#FF9494", "k-in": "#CDEB6E", "k-bill": "#C6ACF2", "k-spend": "#92C4F2", "k-save": "#F2C268"}, J, FR, "16px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><path d='M30 30l6 12h-12zM90 84l5 10h-10z' fill='#9DD68B' fill-opacity='.05'/></svg>"));
  SPECIAL.seaside = look("Seaside", "South coast sand, sea glass and beach-hut blue",
    {bg: "#F5EFE3", card: "#FFFDF8", ink: "#14303A", muted: "#4E6570", line: "#E5DAC4", line2: "#EFE7D6", track: "#EAE0CB", accent: "#0E6B88", "accent-ink": "#FFFFFF", soft: "#DCEEF1", hero: "#1F4E79", "hero-ink": "#FFF8E8",
      good: "#2D7A3B", warn: "#8A5A00", bad: "#B3263A", "k-in": "#2D7A3B", "k-bill": "#6E4AA8", "k-spend": "#1F5FBF", "k-save": "#8F6000"}, J, BG, "20px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='80' height='24'><path d='M0 12q10-6 20 0t20 0 20 0 20 0' fill='none' stroke='#0E6B88' stroke-opacity='.06'/></svg>"));
  SPECIAL.paper = look("Paper and ink", "Calm cream paper, black ink and one red pen",
    {bg: "#F6F3EC", card: "#FFFEFA", ink: "#1C1B19", muted: "#5F5B53", line: "#E2DDD1", line2: "#EDE9DF", track: "#E7E2D6", accent: "#1C1B19", "accent-ink": "#FFFEFA", soft: "#ECE8DE", hero: "#1C1B19", "hero-ink": "#FFFEFA",
      good: "#2F6B2F", warn: "#8A5A00", bad: "#B8261B", "k-in": "#2F6B2F", "k-bill": "#5B4A8A", "k-spend": "#2C4F8C", "k-save": "#8A5A00"}, J, FR, "8px");

  // ---------- colour maths: any colour you pick becomes a whole look ----------
  var hex2rgb = function (h) { h = String(h).replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&"); return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16) || 0; }); };
  var rgb2hex = function (c) { return "#" + c.map(function (x) { return Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0"); }).join("").toUpperCase(); };
  var rgb2hsl = function (c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; }
    return [h, s, l];
  };
  var hsl = function (h, s, l) {
    s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
    var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2, r = [0, 0, 0], i = Math.floor(((h % 360) + 360) % 360 / 60);
    r = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][i];
    return rgb2hex(r.map(function (v) { return (v + m) * 255; }));
  };
  var lum = function (h) { return hex2rgb(h).map(function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce(function (t, v, i) { return t + v * [0.2126, 0.7152, 0.0722][i]; }, 0); };
  var ratio = function (a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  var mix = function (a, b, w) { var x = hex2rgb(a), y = hex2rgb(b); return rgb2hex(x.map(function (v, i) { return v * w + y[i] * (1 - w); })); };
  // nudge a colour's lightness until it reads on these backgrounds (4.6:1, a touch over the 4.5 rule)
  var readable = function (hex, bgs, darker) {
    var c = rgb2hsl(hex2rgb(hex)), l = c[2], out = hex;
    for (var i = 0; i < 100; i++) { out = hsl(c[0], c[1], l); if (bgs.every(function (b) { return ratio(out, b) >= 4.6; })) return out; l += darker ? -0.01 : 0.01; }
    return darker ? "#000000" : "#FFFFFF";
  };
  // a whole palette from one colour: the backgrounds and lines take a hint of its hue, so every colour looks made for it
  function fromColour(hex, dark) {
    var c = rgb2hsl(hex2rgb(hex)), h = c[0], sat = c[1], t = Math.min(1, sat * 1.2);   // grey colours get grey backgrounds
    var hueNear = function (a, w) { var d = Math.abs(((h - a) % 360 + 540) % 360 - 180); return d < w && sat > 0.25; };
    var v = dark ? {bg: hsl(h, 0.36 * t, 0.095), card: hsl(h, 0.3 * t, 0.15), ink: hsl(h, 0.5 * t, 0.96), muted: hsl(h, 0.22 * t, 0.76), line: hsl(h, 0.26 * t, 0.28), line2: hsl(h, 0.28 * t, 0.21), track: hsl(h, 0.26 * t, 0.25)}
      : {bg: hsl(h, 0.42 * t, 0.955), card: "#FFFFFF", ink: hsl(h, 0.5 * t, 0.15), muted: hsl(h, 0.2 * t, 0.37), line: hsl(h, 0.36 * t, 0.86), line2: hsl(h, 0.36 * t, 0.92), track: hsl(h, 0.36 * t, 0.9)};
    var base = dark ? DARK : LIGHT;
    v.accent = dark ? readable(hex, [v.card, v.bg], false) : readable(hex, [v.card, "#FFFFFF"], true);
    v["accent-ink"] = dark ? v.bg : "#FFFFFF";
    if (dark && ratio(v["accent-ink"], v.accent) < 4.6) v.accent = readable(v.accent, [v.card, v["accent-ink"]], false);
    v.soft = dark ? mix(v.accent, v.card, 0.2) : mix(v.accent, "#FFFFFF", 0.12);
    v.hero = v.accent; v["hero-ink"] = v["accent-ink"];
    ["good", "warn", "bad", "k-in", "k-bill", "k-spend", "k-save"].forEach(function (k) { v[k] = base[k]; });
    // "short" mustn't look like the theme colour: pinks and reds get an orange-red for it, greens a teal for "enough"
    var far = function (opts) { var best = opts[0], bd = -1; opts.forEach(function (o) { var oh = rgb2hsl(hex2rgb(o))[0], d = Math.abs(((h - oh) % 360 + 540) % 360 - 180); if (d > bd) { bd = d; best = o; } }); return best; };
    if (hueNear(325, 50) || hueNear(0, 40)) v.bad = far(dark ? ["#F25FA6", "#FF9F5A"] : ["#B5165F", "#B23A00"]);
    if (hueNear(95, 40)) v.good = dark ? "#5FD7E8" : "#00707A";
    ["muted", "good", "warn", "bad", "k-in", "k-bill", "k-spend", "k-save"].forEach(function (k) { v[k] = readable(v[k], [v.card, v.soft], !dark); });
    return v;
  }
  // the colour choices, ready-made: the seven named ones, nine more, and any you pick yourself
  var PALETTE = ["#2F4FD8", "#2F7D6D", "#5E43A0", "#A84C08", "#A3346A", "#00766E", "#3D4A5C", "#1B6FB8", "#C2185B", "#D84315", "#B58900", "#558B2F", "#00838F", "#6A1B9A", "#8D6E63", "#263238"];
  function apply(t) {
    t = t || {};
    var mode = t.mode || "system", dark = mode === "dark" || (mode === "system" && window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
    // (only the looks listed here: a setting typed as "constructor", say, is just an unknown look)
    var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null; };
    var vars, sp = own(SPECIAL, t.special);
    if (sp) vars = Object.assign({}, sp.vars);
    else {
      // a named colour, or any colour picked by hand (#RRGGBB)
      var named = own(COLOURS, t.colour), hex = named ? (dark ? named.dark : named.light) : /^#[0-9a-f]{6}$/i.test(String(t.colour || "")) ? t.colour : COLOURS.blue.light;
      vars = t.colour === "blue" || !t.colour ? Object.assign({}, dark ? DARK : LIGHT, {accent: dark ? COLOURS.blue.dark : COLOURS.blue.light, soft: dark ? COLOURS.blue.softD : COLOURS.blue.softL, hero: dark ? COLOURS.blue.dark : COLOURS.blue.light}) : fromColour(hex, dark);
      Object.assign(vars, {font: "'Atkinson Hyperlegible Next', 'Plus Jakarta Sans', system-ui, sans-serif", head: "'Bricolage Grotesque', 'Plus Jakarta Sans', system-ui, sans-serif", radius: "18px", pattern: "none"});
    }
    vars.display = sp ? vars.head || vars.font : vars.head;
    if (t.easy) { vars.font = "'Lexend', system-ui, sans-serif"; vars.head = "'Lexend', system-ui, sans-serif"; vars.display = vars.head; }
    vars.fs = ({small: "14px", normal: "15px", large: "17px", larger: "19px"})[t.size || "normal"] || "15px";
    var root = document.documentElement;
    Object.keys(vars).forEach(function (k) { root.style.setProperty("--" + k, vars[k]); });
    root.style.colorScheme = sp ? (sp.vars.bg < "#5" ? "dark" : "light") : (dark ? "dark" : "light");
    document.body.classList.toggle("easy", !!t.easy);
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", vars.bg);
  }
  window.BudgieThemes = {COLOURS: COLOURS, SPECIAL: SPECIAL, PALETTE: PALETTE, apply: apply, fromColour: fromColour, ratio: ratio};
})();
