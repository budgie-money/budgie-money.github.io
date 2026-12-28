/* Budgie themes: light, dark, a choice of colour, and a few special looks. */
(function () {
  // Budgie 2: night royal blue, with lime for "enough" and magenta for "short" (the app icons' colours)
  var LIGHT = {bg: "#EEF1FA", card: "#FFFFFF", ink: "#121A3A", muted: "#525D86", line: "#D6DCF0", line2: "#E7EBF7", track: "#E1E6F5", good: "#3A7000", warn: "#9A5800", bad: "#B5165F", "accent-ink": "#FFFFFF", "hero-ink": "#FFFFFF",
    // each kind of money has its own colour everywhere it shows: coming in, bills, spending, saving (the same whatever the theme colour)
    "k-in": "#3F7A00", "k-bill": "#7A3FC2", "k-spend": "#2F4FD8", "k-save": "#A36700"};
  var DARK = {bg: "#0D1530", card: "#162048", ink: "#EEF2FF", muted: "#A9B3DA", line: "#29356E", line2: "#1F2A5A", track: "#25306A", good: "#A6E04A", warn: "#F5B54A", bad: "#F472B0", "accent-ink": "#0D1530", "hero-ink": "#0D1530",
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
      vars: {bg: "#F4EAD5", card: "#FFF8EA", ink: "#2B1B3D", muted: "#6A5878", line: "#E3D5B8", line2: "#EFE4CD", track: "#E8DCC3", accent: "#6B3FA0", "accent-ink": "#FFF8EA", soft: "#EDE1F3", hero: "#3E2465", "hero-ink": "#F5C451", good: "#2E6B3A", warn: "#8F4A00", bad: "#9E2626", "k-in": "#2E6B3A", "k-bill": "#8A3F8F", "k-spend": "#2F5E9E", "k-save": "#906809",
        font: "'Plus Jakarta Sans', system-ui, sans-serif", head: "'Fredoka', 'Plus Jakarta Sans', sans-serif", radius: "20px",
        pattern: svg("<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><g fill='#C9A64D' opacity='.22'><path d='M20 14l2 5 5 2-5 2-2 5-2-5-5-2 5-2z'/><path d='M84 66l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z'/><circle cx='60' cy='30' r='1.6'/><circle cx='100' cy='100' r='1.6'/><circle cx='30' cy='90' r='1.2'/></g></svg>")}},
    hunter: {name: "Monster hunter", note: "Inspired by The Witcher: dark steel, silver and amber",
      vars: {bg: "#121314", card: "#1C1E21", ink: "#E7E3DA", muted: "#A39E93", line: "#2E3136", line2: "#26292D", track: "#2E3136", accent: "#C9A24A", "accent-ink": "#121314", soft: "#2B2720", hero: "#3A1C18", "hero-ink": "#F0E6D2", good: "#8FC79A", warn: "#EE8F55", bad: "#F07D8C", "k-in": "#8FC79A", "k-bill": "#B9A0D8", "k-spend": "#8FB4DD", "k-save": "#D9B45E",
        font: "'Plus Jakarta Sans', system-ui, sans-serif", head: "'Cinzel', Georgia, serif", radius: "10px",
        pattern: svg("<svg xmlns='http://www.w3.org/2000/svg' width='90' height='90'><path d='M0 45h90M45 0v90' stroke='#FFFFFF' stroke-opacity='.025'/></svg>")}},
    dragon: {name: "Dragon rider", note: "Inspired by Fourth Wing: black, gold and dragon scales",
      vars: {bg: "#0C0C0E", card: "#19181B", ink: "#F6EEDC", muted: "#BFB39A", line: "#48402E", line2: "#302C25", track: "#353027", accent: "#E2BC61", "accent-ink": "#181205", soft: "#332C1D", hero: "#292215", "hero-ink": "#FFE3A0", good: "#7FE0AE", warn: "#F5994D", bad: "#FF8FA0", "k-in": "#7FE0AE", "k-bill": "#C4A8F0", "k-spend": "#8CC1F0", "k-save": "#E9C46A",
        font: "'Plus Jakarta Sans', system-ui, sans-serif", head: "'Cinzel', Georgia, serif", radius: "16px",
        pattern: svg("<svg xmlns='http://www.w3.org/2000/svg' width='40' height='20'><path d='M0 20a10 10 0 0 1 20 0M20 20a10 10 0 0 1 20 0M-10 10a10 10 0 0 1 20 0M10 10a10 10 0 0 1 20 0M30 10a10 10 0 0 1 20 0' fill='none' stroke='#E2BC61' stroke-opacity='.08'/></svg>")}}
  };
  SPECIAL.nebula = {"name":"Nebula","note":"Deep space, electric violet and distant stars","vars":{"bg":"#101024","card":"#1C1B35","ink":"#F0EEFF","muted":"#B9B4D7","line":"#3D375B","line2":"#2D2947","track":"#3D375B","accent":"#BCA1FF","accent-ink":"#190D36","soft":"#32264F","hero":"#34215C","hero-ink":"#F4EAFF","good":"#8ADBBE","warn":"#F3BC83","bad":"#FF9DAD","k-in":"#8ADBBE","k-bill":"#C9ADFF","k-spend":"#8ACBFF","k-save":"#F0D181","font":"'Plus Jakarta Sans', system-ui, sans-serif","head":"'Plus Jakarta Sans', system-ui, sans-serif","radius":"18px","pattern":"none"}};
  SPECIAL.hyperspace = {"name":"Hyperspace","note":"Inspired by Star Wars: midnight blue, starlight and blue sabres","vars":{"bg":"#080F1D","card":"#111F34","ink":"#EBF4FF","muted":"#A4BBD7","line":"#2D4566","line2":"#21334E","track":"#2B4264","accent":"#65C6FF","accent-ink":"#071725","soft":"#173653","hero":"#123F69","hero-ink":"#EBF8FF","good":"#87DBB5","warn":"#F5C46B","bad":"#FF9D97","k-in":"#87DBB5","k-bill":"#B6AFFF","k-spend":"#65C6FF","k-save":"#F5C46B","font":"'Plus Jakarta Sans', system-ui, sans-serif","head":"'Plus Jakarta Sans', system-ui, sans-serif","radius":"12px","pattern":"none"}};
  SPECIAL.winter = {"name":"Winter morning","note":"Snow, frosted pine and crisp blue skies","vars":{"bg":"#EDF5F8","card":"#FCFEFF","ink":"#173541","muted":"#4B6975","line":"#CDDFE6","line2":"#E1EBEF","track":"#D9E6EC","accent":"#226C92","accent-ink":"#FFFFFF","soft":"#DCEEF5","hero":"#CDE7F0","hero-ink":"#153F53","good":"#20654A","warn":"#8A480D","bad":"#A52B32","k-in":"#20654A","k-bill":"#6A5196","k-spend":"#226C92","k-save":"#95600B","font":"'Plus Jakarta Sans', system-ui, sans-serif","head":"'Plus Jakarta Sans', system-ui, sans-serif","radius":"20px","pattern":"none"}};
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
      good: "#63E3F0", warn: "#FF9447", bad: "#FF7BA8", "k-in": "#63E3F0", "k-bill": "#D8AAFF", "k-spend": "#93B8FF", "k-save": "#F2C14E"}, J, CP, "12px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><g fill='none' stroke='#63E3F0' stroke-opacity='.05'><circle cx='80' cy='80' r='30'/><circle cx='80' cy='80' r='46'/></g></svg>"));
  SPECIAL.brick = look("Brick by brick", "Toy-brick blue, red and sunny yellow on white",
    {bg: "#FFF7D9", card: "#FFFFFF", ink: "#1B1B1B", muted: "#5E5745", line: "#EADFB3", line2: "#F4ECCB", track: "#F1E7BE", accent: "#0055BF", "accent-ink": "#FFFFFF", soft: "#E3EDFB", hero: "#C4100F", "hero-ink": "#FFF7D9",
      good: "#1D723A", warn: "#8A5A00", bad: "#B0005A", "k-in": "#1F7A3E", "k-bill": "#6B3FB0", "k-spend": "#0055BF", "k-save": "#8A5A00"}, J, FD, "10px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='36' height='36'><g fill='#F2CD37' fill-opacity='.22'><circle cx='9' cy='9' r='5'/><circle cx='27' cy='27' r='5'/></g></svg>"));
  SPECIAL.studio = look("Night studio", "A late-night mixing desk: charcoal, meter green and orange",
    {bg: "#131417", card: "#1E2024", ink: "#ECEDEF", muted: "#AAAEB6", line: "#35383E", line2: "#282A2F", track: "#2F3237", accent: "#FF8C2B", "accent-ink": "#1A0E00", soft: "#3A2918", hero: "#26292E", "hero-ink": "#FFB067",
      good: "#8DE36C", warn: "#F5D547", bad: "#FF6F8A", "k-in": "#8DE36C", "k-bill": "#BBA6FF", "k-spend": "#7FB9FF", "k-save": "#F5D547"}, J, BG, "14px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='40' height='24'><path d='M0 12h40' stroke='#FFFFFF' stroke-opacity='.03'/></svg>"));
  SPECIAL.blossom = look("Cherry blossom", "Soft petal pink, plum and spring leaves",
    {bg: "#FBF0F3", card: "#FFFFFF", ink: "#3A1F2B", muted: "#7A5765", line: "#F0D8E0", line2: "#F6E7EC", track: "#F3DFE6", accent: "#A8386A", "accent-ink": "#FFFFFF", soft: "#F8E2EB", hero: "#6E2C4F", "hero-ink": "#FFE9F1",
      good: "#377329", warn: "#8C5A00", bad: "#B3261E", "k-in": "#3B7A2C", "k-bill": "#6D4BB0", "k-spend": "#2F5FB8", "k-save": "#8C5A00"}, J, FR, "22px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><g fill='#E79BB8' fill-opacity='.18'><ellipse cx='22' cy='20' rx='4' ry='2.4' transform='rotate(30 22 20)'/><ellipse cx='88' cy='76' rx='3.4' ry='2' transform='rotate(-20 88 76)'/></g></svg>"));
  SPECIAL.pine = look("Pine forest", "Deep evergreen, moss and woodsmoke",
    {bg: "#0E1712", card: "#16231B", ink: "#EAF2EC", muted: "#A8BBAE", line: "#2C3E32", line2: "#213027", track: "#29392E", accent: "#9DD68B", "accent-ink": "#0E1712", soft: "#24392B", hero: "#2E5A3C", "hero-ink": "#F2F8EC",
      good: "#CDEB6E", warn: "#F2C268", bad: "#FF9494", "k-in": "#CDEB6E", "k-bill": "#C6ACF2", "k-spend": "#92C4F2", "k-save": "#F2C268"}, J, FR, "16px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><path d='M30 30l6 12h-12zM90 84l5 10h-10z' fill='#9DD68B' fill-opacity='.05'/></svg>"));
  SPECIAL.seaside = look("Seaside", "South coast sand, sea glass and beach-hut blue",
    {bg: "#F5EFE3", card: "#FFFDF8", ink: "#14303A", muted: "#4E6570", line: "#E5DAC4", line2: "#EFE7D6", track: "#EAE0CB", accent: "#0E6B88", "accent-ink": "#FFFFFF", soft: "#DCEEF1", hero: "#1F4E79", "hero-ink": "#FFF8E8",
      good: "#296F36", warn: "#8A5A00", bad: "#B3263A", "k-in": "#2D7A3B", "k-bill": "#6E4AA8", "k-spend": "#1F5FBF", "k-save": "#8F6000"}, J, BG, "20px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='80' height='24'><path d='M0 12q10-6 20 0t20 0 20 0 20 0' fill='none' stroke='#0E6B88' stroke-opacity='.06'/></svg>"));
  SPECIAL.paper = look("Paper and ink", "Calm cream paper, black ink and one red pen",
    {bg: "#F6F3EC", card: "#FFFEFA", ink: "#1C1B19", muted: "#5F5B53", line: "#E2DDD1", line2: "#EDE9DF", track: "#E7E2D6", accent: "#1C1B19", "accent-ink": "#FFFEFA", soft: "#ECE8DE", hero: "#1C1B19", "hero-ink": "#FFFEFA",
      good: "#2F6B2F", warn: "#8A5A00", bad: "#B8261B", "k-in": "#2F6B2F", "k-bill": "#5B4A8A", "k-spend": "#2C4F8C", "k-save": "#8A5A00"}, J, FR, "8px");

  // Budgie 2.2: sixteen more looks, so there's one for every mood. Every look is checked, light text to dark, in
  // test/themes-contrast.test.js, and apply() below nudges any colour that would fall short on the screens that use it.
  var AT = "'Atkinson Hyperlegible Next', 'Plus Jakarta Sans', system-ui, sans-serif", CZ = "'Cinzel', Georgia, serif";
  SPECIAL.oat = look("Oat milk", "Warm oat, toasted coffee and cream",
    {bg: "#F3ECE2", card: "#FFFCF7", ink: "#2B2118", muted: "#6A5A4B", line: "#E4D8C8", line2: "#EEE5D8", track: "#E9DFD1", accent: "#7A4A26", "accent-ink": "#FFFCF7", soft: "#F1E4D6", hero: "#5B3A22", "hero-ink": "#FFF4E6",
      good: "#2F6B33", warn: "#8A5300", bad: "#A82E2E", "k-in": "#2F6B33", "k-bill": "#6A4A9A", "k-spend": "#2E5A99", "k-save": "#875A00"}, J, FR, "18px");
  SPECIAL.mint = look("Mint tea", "Fresh mint, garden green and a little honey",
    {bg: "#ECF5F0", card: "#FFFFFF", ink: "#14302A", muted: "#4B655D", line: "#D2E5DB", line2: "#E2EEE8", track: "#DAEAE2", accent: "#1F6F55", "accent-ink": "#FFFFFF", soft: "#DDF0E6", hero: "#1F6F55", "hero-ink": "#FFFFFF",
      good: "#2A6A1F", warn: "#8A5400", bad: "#B0293B", "k-in": "#2A6A1F", "k-bill": "#6748A6", "k-spend": "#22609E", "k-save": "#865A00"}, AT, BG, "18px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><path d='M24 30q8-10 16 0q-8 10-16 0zM84 86q7-9 14 0q-7 9-14 0z' fill='#1F6F55' fill-opacity='.05'/></svg>"));
  SPECIAL.lavender = look("Lilac", "Soft lilac, deep violet and quiet grey",
    {bg: "#F2EFF9", card: "#FFFFFF", ink: "#251E3B", muted: "#5D5675", line: "#DFD8EE", line2: "#EBE6F5", track: "#E5DFF2", accent: "#5B3FA8", "accent-ink": "#FFFFFF", soft: "#ECE5FA", hero: "#4A3390", "hero-ink": "#F7F2FF",
      good: "#2E6B3A", warn: "#875500", bad: "#B0284F", "k-in": "#2E6B3A", "k-bill": "#7A3F9E", "k-spend": "#2F57B0", "k-save": "#855900"}, J, BG, "20px");
  SPECIAL.autumn = look("Autumn leaves", "Rust, conker brown and golden leaves",
    {bg: "#F7EFE4", card: "#FFFBF5", ink: "#2E1D12", muted: "#6E5442", line: "#EAD9C5", line2: "#F2E6D6", track: "#EEE0CD", accent: "#A33F12", "accent-ink": "#FFFBF5", soft: "#F7E2D2", hero: "#7A2F0E", "hero-ink": "#FFE9C7",
      good: "#3D6B1E", warn: "#855000", bad: "#A8233A", "k-in": "#3D6B1E", "k-bill": "#6E479E", "k-spend": "#2D5A9A", "k-save": "#835500"}, J, FR, "16px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><path d='M30 26q10 2 8 14q-12-2-8-14zM104 92q9 3 6 13q-10-3-6-13z' fill='#C8701E' fill-opacity='.09'/></svg>"));
  SPECIAL.contrast = look("High contrast", "Pure white, black text and strong colours: the easiest to read",
    {bg: "#FFFFFF", card: "#FFFFFF", ink: "#000000", muted: "#333333", line: "#1A1A1A", line2: "#6B6B6B", track: "#D0D0D0", accent: "#0033B3", "accent-ink": "#FFFFFF", soft: "#E3E9FA", hero: "#000000", "hero-ink": "#FFFFFF",
      good: "#005A00", warn: "#6B3E00", bad: "#A3001B", "k-in": "#005A00", "k-bill": "#5A1F99", "k-spend": "#0033B3", "k-save": "#6B4300"}, AT, AT, "12px");
  SPECIAL.midnight = look("Midnight", "True black for night time, with a soft blue glow",
    {bg: "#000000", card: "#0E1016", ink: "#EEF1F7", muted: "#A3A9B8", line: "#262A35", line2: "#191C24", track: "#232733", accent: "#8AB4FF", "accent-ink": "#000000", soft: "#16213A", hero: "#14203A", "hero-ink": "#DCE7FF",
      good: "#7FD9A0", warn: "#F2C46D", bad: "#FF8A9A", "k-in": "#7FD9A0", "k-bill": "#C3AAFF", "k-spend": "#8AB4FF", "k-save": "#F2C46D"}, AT, BG, "16px");
  SPECIAL.ocean = look("Deep ocean", "Deep navy water, sea foam and coral",
    {bg: "#071B26", card: "#0E2633", ink: "#E6F4F7", muted: "#9DBBC4", line: "#20414F", line2: "#173342", track: "#1D3C4A", accent: "#4FD1C5", "accent-ink": "#05202A", soft: "#123B45", hero: "#0B4D5C", "hero-ink": "#E6FFFB",
      good: "#8EE3A8", warn: "#F6C86E", bad: "#FF9580", "k-in": "#8EE3A8", "k-bill": "#C4AEFF", "k-spend": "#7FC2FF", "k-save": "#F6C86E"}, J, BG, "18px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='80' height='30'><path d='M0 15q10-8 20 0t20 0 20 0 20 0' fill='none' stroke='#4FD1C5' stroke-opacity='.06'/></svg>"));
  SPECIAL.ember = look("Ember", "A fire on a cold night: charcoal, glowing orange and ash",
    {bg: "#15100D", card: "#211915", ink: "#F6ECE4", muted: "#BEAA9C", line: "#3D2F27", line2: "#2D231E", track: "#382B24", accent: "#FF9A52", "accent-ink": "#1E0E03", soft: "#3A2518", hero: "#5A2410", "hero-ink": "#FFE2CC",
      good: "#A6DB7E", warn: "#F7D06B", bad: "#FF8C8C", "k-in": "#A6DB7E", "k-bill": "#D2B2FF", "k-spend": "#8EC1FF", "k-save": "#F7D06B"}, J, FR, "14px");
  SPECIAL.moon = look("Moonlight", "Cool silver grey with a touch of lavender",
    {bg: "#16171C", card: "#212329", ink: "#ECEDF2", muted: "#A9ACB8", line: "#363944", line2: "#2A2C34", track: "#323540", accent: "#B9A8FF", "accent-ink": "#16171C", soft: "#2E2B44", hero: "#2E2B44", "hero-ink": "#ECE8FF",
      good: "#86D9A8", warn: "#EBC27A", bad: "#FF97A8", "k-in": "#86D9A8", "k-bill": "#B9A8FF", "k-spend": "#8EB8F5", "k-save": "#EBC27A"}, AT, BG, "18px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><g fill='#FFFFFF' opacity='.05'><circle cx='30' cy='30' r='1.2'/><circle cx='120' cy='60' r='1'/><circle cx='70' cy='130' r='.8'/></g></svg>"));
  SPECIAL.contrastdark = look("High contrast night", "Black, white and bright colours: the easiest to read in the dark",
    {bg: "#000000", card: "#000000", ink: "#FFFFFF", muted: "#D6D6D6", line: "#E6E6E6", line2: "#8A8A8A", track: "#3A3A3A", accent: "#FFE14D", "accent-ink": "#000000", soft: "#262200", hero: "#FFFFFF", "hero-ink": "#000000",
      good: "#5CF07A", warn: "#FF9F2E", bad: "#FF7A9E", "k-in": "#5CF07A", "k-bill": "#D9B8FF", "k-spend": "#7CC4FF", "k-save": "#FFC23D"}, AT, AT, "12px");
  SPECIAL.arcade = look("Retro arcade", "Neon pink and cyan on a dark purple screen",
    {bg: "#140A24", card: "#1F1236", ink: "#F7EEFF", muted: "#BDA9D6", line: "#3E2A63", line2: "#2D1E4B", track: "#3A2860", accent: "#FF5FCB", "accent-ink": "#1A0526", soft: "#3E1A4F", hero: "#2A1658", "hero-ink": "#6FF3FF",
      good: "#6FF3FF", warn: "#FFD84D", bad: "#FF8A5C", "k-in": "#6FF3FF", "k-bill": "#D3A8FF", "k-spend": "#8FB0FF", "k-save": "#FFD84D"}, J, CP, "6px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'><path d='M0 31h32M31 0v32' stroke='#FF5FCB' stroke-opacity='.05'/></svg>"));
  SPECIAL.sweets = look("Sweet shop", "Strawberry pink, mint and sugar paper",
    {bg: "#FFF0F5", card: "#FFFFFF", ink: "#3A1630", muted: "#7A4F6C", line: "#F6D3E2", line2: "#FBE5EE", track: "#F8DCE8", accent: "#C2185B", "accent-ink": "#FFFFFF", soft: "#FCE1EC", hero: "#0F7564", "hero-ink": "#FFFFFF",
      good: "#1E6E46", warn: "#8A5200", bad: "#B3261E", "k-in": "#1E6E46", "k-bill": "#7442B0", "k-spend": "#2A5DB5", "k-save": "#875800"}, J, FD, "24px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='90' height='90'><g fill-opacity='.14'><circle cx='15' cy='18' r='4' fill='#F48FB1'/><circle cx='62' cy='54' r='4' fill='#80CBC4'/><circle cx='40' cy='82' r='3' fill='#FFE082'/></g></svg>"));
  SPECIAL.comic = look("Comic book", "Bold black lines, red and blue on newsprint yellow",
    {bg: "#FFF6CC", card: "#FFFFFF", ink: "#111111", muted: "#4A4636", line: "#111111", line2: "#D9CF9E", track: "#EFE6B8", accent: "#D7141A", "accent-ink": "#FFFFFF", soft: "#FFE3E0", hero: "#1546B8", "hero-ink": "#FFFFFF",
      good: "#1B6E2A", warn: "#7A4A00", bad: "#A1006B", "k-in": "#1B6E2A", "k-bill": "#6A2FA8", "k-spend": "#1546B8", "k-save": "#7D5100"}, J, BG, "4px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12'><circle cx='6' cy='6' r='1.3' fill='#111111' fill-opacity='.06'/></svg>"));
  SPECIAL.sunset = look("Sunset", "Peach sky, coral and deep magenta",
    {bg: "#FFF1E8", card: "#FFFFFF", ink: "#331725", muted: "#77505F", line: "#F5D9CB", line2: "#FAE7DD", track: "#F7DFD2", accent: "#B8265E", "accent-ink": "#FFFFFF", soft: "#FBE1E6", hero: "#B8265E", "hero-ink": "#FFF1E8",
      good: "#2C6B35", warn: "#8A4E00", bad: "#B12A1C", "k-in": "#2C6B35", "k-bill": "#6E45A8", "k-spend": "#2D5BB0", "k-save": "#845600"}, J, FR, "22px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='200' height='60'><path d='M0 40h200M0 50h200' stroke='#F08A5D' stroke-opacity='.06'/></svg>"));
  SPECIAL.jungle = look("Jungle", "Dense green leaves, parrot yellow and tropical orange",
    {bg: "#0B1A10", card: "#13261A", ink: "#ECF7EE", muted: "#A6C2AD", line: "#24412D", line2: "#1B3223", track: "#21402B", accent: "#F5D547", "accent-ink": "#0B1A10", soft: "#2F3A16", hero: "#1D5A32", "hero-ink": "#FFF3B0",
      good: "#8BE08F", warn: "#FFB35C", bad: "#FF8B7A", "k-in": "#8BE08F", "k-bill": "#CFB0FF", "k-spend": "#8CC6FF", "k-save": "#F5D547"}, J, FD, "18px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><path d='M20 40q20-30 40 0q-20 10-40 0zM90 110q16-24 32 0q-16 8-32 0z' fill='#8BE08F' fill-opacity='.05'/></svg>"));
  SPECIAL.station = look("Space station", "Clean white panels, safety orange and mission blue",
    {bg: "#EEF0F2", card: "#FFFFFF", ink: "#141A22", muted: "#4F5966", line: "#D5DAE0", line2: "#E4E8EC", track: "#DDE2E7", accent: "#C24A00", "accent-ink": "#FFFFFF", soft: "#FBE6D9", hero: "#0B3D91", "hero-ink": "#FFFFFF",
      good: "#1F6B3A", warn: "#7F5200", bad: "#B0172E", "k-in": "#1F6B3A", "k-bill": "#6440A6", "k-spend": "#0B3D91", "k-save": "#7F5500"}, AT, CP, "8px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='60' height='60'><path d='M0 0h60v60' fill='none' stroke='#141A22' stroke-opacity='.035'/></svg>"));
  // eight more looks, each its own idea: three calm light ones, two dark and three bold, so every group fills its grid of two
  SPECIAL.bramble = look("Bramble", "Blackberry purple and bramble leaf green",
    {bg: "#EEF3EA", card: "#FFFFFF", ink: "#23182B", muted: "#584F60", line: "#D8E3D2", line2: "#E7EEE3", track: "#DEE7D8", accent: "#6A2C70", "accent-ink": "#FFFFFF", soft: "#F1E5F2", hero: "#3F5F2E", "hero-ink": "#F4F8EC",
      good: "#2B6A3E", warn: "#8A5400", bad: "#B0243A", "k-in": "#2B6A3E", "k-bill": "#5B47A8", "k-spend": "#2D5E9E", "k-save": "#875A00"}, J, FD, "18px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><path d='M22 30q9-12 18 0q-9 8-18 0zM86 92q8-11 16 0q-8 7-16 0z' fill='#3F5F2E' fill-opacity='.07'/><g fill='#6A2C70' fill-opacity='.09'><circle cx='76' cy='26' r='2.4'/><circle cx='80' cy='30' r='2.4'/><circle cx='75' cy='31' r='2.4'/><circle cx='30' cy='86' r='2'/><circle cx='34' cy='89' r='2'/></g></svg>"));
  SPECIAL.rosegold = look("Rose gold", "Blush pink, rose gold and charcoal",
    {bg: "#F9ECE8", card: "#FFFCFB", ink: "#2A2224", muted: "#6A585C", line: "#EBDAD5", line2: "#F2E6E2", track: "#EEDFDA", accent: "#8F4553", "accent-ink": "#FFFCFB", soft: "#F6E4DF", hero: "#2E2729", "hero-ink": "#F2C2AE",
      good: "#2E6B4A", warn: "#7F5A00", bad: "#A8234F", "k-in": "#2E6B4A", "k-bill": "#6A4A9A", "k-spend": "#2E5A99", "k-save": "#7F5A00"}, J, CZ, "14px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='90' height='90'><path d='M0 90L90 0' stroke='#C98B79' stroke-opacity='.08'/></svg>"));
  SPECIAL.racing = look("Racing green", "Cream, British racing green and polished brass",
    {bg: "#F4EEDA", card: "#FFFDF4", ink: "#16231B", muted: "#525C52", line: "#E2DABF", line2: "#ECE5CF", track: "#E7DFC6", accent: "#0F4430", "accent-ink": "#FFFDF6", soft: "#E2EDE4", hero: "#12382A", "hero-ink": "#E8CB84",
      good: "#00697A", warn: "#8A5200", bad: "#A3262E", "k-in": "#00697A", "k-bill": "#5E4596", "k-spend": "#2C5590", "k-save": "#7F5A00"}, J, CP, "10px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><path d='M26 0v64M34 0v64' stroke='#1B4D36' stroke-opacity='.035' stroke-width='3'/></svg>"));
  SPECIAL.blueprint = look("Blueprint", "Blueprint blue, white grid lines and a yellow highlighter",
    {bg: "#0B2A4A", card: "#10355C", ink: "#F2F7FF", muted: "#A9C3E0", line: "#3A5F88", line2: "#234A73", track: "#2A5480", accent: "#FFE066", "accent-ink": "#0B2A4A", soft: "#1D4670", hero: "#0E3D6B", "hero-ink": "#FFFFFF",
      good: "#8CF0B5", warn: "#FFA557", bad: "#FF9AB4", "k-in": "#8CF0B5", "k-bill": "#D2B8FF", "k-spend": "#8FD0FF", "k-save": "#FFD166"}, J, CP, "4px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='96' height='96'><path d='M0 .5h96M.5 0v96' stroke='#FFFFFF' stroke-opacity='.09'/><path d='M0 24.5h96M0 48.5h96M0 72.5h96M24.5 0v96M48.5 0v96M72.5 0v96' stroke='#FFFFFF' stroke-opacity='.035'/></svg>"));
  SPECIAL.graphite = look("Graphite", "Soft greys and white, colour only for your money",
    {bg: "#141517", card: "#1E2023", ink: "#F1F2F4", muted: "#A8ACB3", line: "#34373C", line2: "#282A2E", track: "#303338", accent: "#F1F2F4", "accent-ink": "#141517", soft: "#2A2C30", hero: "#2A2C30", "hero-ink": "#FFFFFF",
      good: "#7EDC9B", warn: "#F0B45A", bad: "#FF8A8A", "k-in": "#7EDC9B", "k-bill": "#BFA8F5", "k-spend": "#8EB8F5", "k-save": "#E8C46A"}, AT, BG, "12px");
  SPECIAL.citrus = look("Citrus", "Lemon, lime and tangerine, fresh and bright",
    {bg: "#FFFBE6", card: "#FFFFFF", ink: "#2B2A12", muted: "#625C36", line: "#F1E8B8", line2: "#F8F2D2", track: "#F3EBC2", accent: "#B93E0A", "accent-ink": "#FFFFFF", soft: "#FFEBDA", hero: "#FFE14D", "hero-ink": "#3A3000",
      good: "#376F00", warn: "#6F6400", bad: "#B0124F", "k-in": "#376F00", "k-bill": "#7442B0", "k-spend": "#1F5FBF", "k-save": "#875800"}, J, FD, "24px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><g fill='none' stroke-opacity='.16'><circle cx='30' cy='32' r='11' stroke='#F2B705'/><path d='M30 21v22M19 32h22M22 24l16 16M38 24L22 40' stroke='#F2B705'/><circle cx='104' cy='100' r='9' stroke='#8BC34A'/><path d='M104 91v18M95 100h18' stroke='#8BC34A'/></g></svg>"));
  SPECIAL.peacock = look("Peacock", "Deep emerald, sapphire blue and a flash of gold",
    {bg: "#062421", card: "#0B302C", ink: "#ECF7F3", muted: "#A3C4BC", line: "#1F4A44", line2: "#153B36", track: "#1C4741", accent: "#5CB8FF", "accent-ink": "#04201D", soft: "#123E4A", hero: "#0B5C52", "hero-ink": "#FFD873",
      good: "#9BE38F", warn: "#FFB866", bad: "#FF8FA3", "k-in": "#9BE38F", "k-bill": "#D0B3FF", "k-spend": "#8FC8FF", "k-save": "#FFD873"}, J, FR, "18px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='120' height='140'><g fill='none' stroke='#FFD873' stroke-opacity='.07'><ellipse cx='30' cy='36' rx='9' ry='13'/><ellipse cx='30' cy='38' rx='4' ry='6'/><ellipse cx='90' cy='106' rx='9' ry='13'/><ellipse cx='90' cy='108' rx='4' ry='6'/></g></svg>"));
  SPECIAL.riso = look("Risograph", "Fluorescent pink and blue ink on rough paper",
    {bg: "#F6F2EA", card: "#FFFDF8", ink: "#1E2340", muted: "#585A6E", line: "#E6DFD2", line2: "#EFE9DE", track: "#E9E2D4", accent: "#0068B5", "accent-ink": "#FFFFFF", soft: "#FFE0F0", hero: "#FF48B0", "hero-ink": "#1E2340",
      good: "#24703F", warn: "#8A5200", bad: "#B8241C", "k-in": "#24703F", "k-bill": "#7140A8", "k-spend": "#0068B5", "k-save": "#875800"}, J, BG, "6px",
    svg("<svg xmlns='http://www.w3.org/2000/svg' width='22' height='22'><circle cx='5' cy='5' r='1.6' fill='#FF48B0' fill-opacity='.16'/><circle cx='16.5' cy='16' r='1.4' fill='#0068B5' fill-opacity='.10'/></svg>"));
  // the looks in three groups on the Look and colours screen
  var GROUPS = [["light", "Light and calm"], ["dark", "Dark"], ["bold", "Bold and playful"]];
  var GROUPED = {light: ["winter", "blossom", "seaside", "paper", "oat", "mint", "lavender", "autumn", "bramble", "rosegold", "racing", "contrast"],
    dark: ["hunter", "nebula", "pine", "studio", "hyperspace", "midnight", "ocean", "ember", "moon", "blueprint", "graphite", "contrastdark"],
    bold: ["dreamland", "dragon", "cherries", "arc", "brick", "arcade", "sweets", "comic", "sunset", "jungle", "station", "citrus", "peacock", "riso"]};
  Object.keys(GROUPED).forEach(function (g) { GROUPED[g].forEach(function (k) { if (SPECIAL[k]) SPECIAL[k].group = g; }); });
  // (and the picker shows each group in this order: the two high-contrast looks last in theirs)
  SPECIAL = (function () { var o = {}; GROUPS.forEach(function (g) { GROUPED[g[0]].forEach(function (k) { if (SPECIAL[k]) o[k] = SPECIAL[k]; }); }); Object.keys(SPECIAL).forEach(function (k) { if (!o[k]) o[k] = SPECIAL[k]; }); return o; })();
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
    // and "a bit fast" mustn't look like an amber or orange theme colour: it moves round to orange-red or gold
    if (hueNear(36, 24)) v.warn = far(dark ? ["#F5B54A", "#FF8A4C", "#E8D25A"] : ["#9A5800", "#B23A00", "#7D6A00"]);
    ["muted", "good", "warn", "bad", "k-in", "k-bill", "k-spend", "k-save"].forEach(function (k) { v[k] = readable(v[k], [v.card, v.soft], !dark); });
    return v;
  }
  // the colour choices, ready-made: the seven named ones, nine more, and any you pick yourself
  // (in rainbow order, so they're easy to find; each has a plain name for screen readers and Easy read)
  var NAMED = [["#1A3A7A", "Navy"], ["#2F4FD8", "Royal blue"], ["#1B6FB8", "Ocean blue"], ["#3A8DDE", "Sky blue"], ["#3F3AA6", "Indigo"], ["#5E43A0", "Purple"], ["#8A6FD1", "Lavender"], ["#6A1B9A", "Violet"],
    ["#7B2D6B", "Plum"], ["#A3346A", "Pink"], ["#C2185B", "Raspberry"], ["#D0587E", "Rose"], ["#B71C1C", "Cherry red"], ["#E0604D", "Coral"], ["#D84315", "Tomato"], ["#B5553C", "Terracotta"],
    ["#A84C08", "Orange"], ["#D98E04", "Amber"], ["#B58900", "Mustard"], ["#6B7A1F", "Olive"], ["#558B2F", "Leaf green"], ["#1E6B3A", "Forest green"], ["#2F7D6D", "Green"], ["#3BAF8C", "Mint"],
    ["#00766E", "Teal"], ["#00838F", "Lagoon"], ["#6E8B74", "Sage"], ["#8D6E63", "Cocoa"], ["#7A7568", "Stone"], ["#3D4A5C", "Slate"], ["#263238", "Charcoal"], ["#111111", "Black"]];
  var PALETTE = NAMED.map(function (x) { return x[0]; });
  var nameOf = function (hex) { var h = String(hex || "").toUpperCase(), n = NAMED.filter(function (x) { return x[0] === h; })[0]; if (n) return n[1]; var k = Object.keys(COLOURS).filter(function (c) { return c === hex || COLOURS[c].light.toUpperCase() === h; })[0]; return k ? COLOURS[k].name : ""; };
  // Make sure every colour reads where the screens put it: words 4.6:1 (a touch over the 4.5 rule) on cards, tints and
  // Home's status card, bars and marks 3:1 on their track. A colour that falls short is nudged lighter or darker, keeping
  // its hue, so a look keeps its character and nothing is ever hard to read.
  // easy: Easy read is on, so secondary text is made clearer still (7:1, the AAA level) against the cards and the page
  function settle(v, easy) {
    var away = function (bg) { return lum(bg) > 0.18; };   // true: go darker
    var nudge = function (key, tests, darker) {
      var c = rgb2hsl(hex2rgb(v[key])), l = c[2];
      for (var i = 0; i < 101; i++) {
        var out = i ? hsl(c[0], c[1], l) : v[key], ok = tests(out).every(function (t) { return ratio(out, t[0]) >= t[1]; });
        if (ok) { v[key] = out; return; }
        l += darker ? -0.01 : 0.01;
      }
      v[key] = darker ? "#000000" : "#FFFFFF";
    };
    var tint = function (c, w) { return mix(c, v.card, w); }, dk = away(v.card);
    nudge("ink", function () { return [[v.card, 4.6], [v.bg, 4.6], [v.soft, 4.6], [tint(v.accent, 0.22), 4.6], [tint(v.good, 0.13), 4.6], [tint(v.bad, 0.14), 4.6], [tint(v.warn, 0.18), 4.6], [v.track, 3]]; }, dk);
    nudge("muted", function () { return [[v.card, 4.6], [v.bg, 4.6], [v.soft, 4.6], [tint(v.accent, 0.13), 4.6], [tint(v.good, 0.13), 4.6], [tint(v.warn, 0.13), 4.6], [tint(v.bad, 0.13), 4.6]]; }, dk);
    ["good", "bad"].forEach(function (k) { nudge(k, function (c) { return [[v.card, 4.6], [v.soft, 4.6], [tint(c, 0.16), 4.6], [tint(c, 0.12), 4.6], [v.track, 3]]; }, dk); });
    nudge("warn", function () { return [[v.card, 4.6], [v.soft, 4.6], [v.track, 3]]; }, dk);
    ["k-in", "k-bill", "k-spend", "k-save"].forEach(function (k) { nudge(k, function (c) { return [[v.card, 4.6], [tint(c, 0.16), 3]]; }, dk); });
    nudge("accent", function () { return [[v.card, 4.6], [v.bg, 4.6], [v.track, 3]]; }, dk);   // (the dashed Add buttons sit on the page)
    nudge("accent-ink", function () { return [[v.accent, 4.6], [v.good, 3]]; }, away(v.accent));
    nudge("hero-ink", function () { return [[v.hero, 4.6]]; }, away(v.hero));
    // (after the nudges, the status card's words are checked again: the states they're tinted with may have moved)
    nudge("muted", function () { return [[v.card, 4.6], [v.bg, 4.6], [v.soft, 4.6], [tint(v.accent, 0.13), 4.6], [tint(v.good, 0.13), 4.6], [tint(v.warn, 0.13), 4.6], [tint(v.bad, 0.13), 4.6]]; }, dk);
    if (easy) nudge("muted", function () { return [[v.card, 7], [v.bg, 7], [v.soft, 6], [tint(v.accent, 0.13), 6], [tint(v.good, 0.13), 6], [tint(v.warn, 0.13), 6], [tint(v.bad, 0.13), 6]]; }, dk);
  }
  // the whole look for these choices: its colours, fonts and sizes, and whether it's light or dark
  function build(t) {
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
    settle(vars, !!t.easy);
    vars.display = sp ? vars.head || vars.font : vars.head;
    if (t.easy) { vars.font = "'Lexend', system-ui, sans-serif"; vars.head = "'Lexend', system-ui, sans-serif"; vars.display = vars.head; }
    // text size: the whole screen grows or shrinks together (Budgie 2's screens set their own sizes for each kind of words,
    // so changing only the body's size reached hardly any of them), as the phone's own zoom would
    // (the older layout, kept as it was, still only changes the body's size)
    if (t.classic) { vars.fs = ({small: "14px", normal: "15px", large: "17px", larger: "19px"})[t.size || "normal"] || "15px"; vars.zoom = "1"; }
    else {
      vars.fs = "15px"; var z = ({small: 0.933, normal: 1, large: 1.133, larger: 1.267})[t.size || "normal"] || 1;
      // (but never so much that the screen has less than 290 points of room: on a very narrow phone Larger grows less)
      var w = +window.innerWidth || 412; if (z > 1) z = Math.max(1, Math.min(z, Math.floor(w / 290 * 1000) / 1000));
      vars.zoom = String(z);
    }
    return {vars: vars, scheme: sp ? (sp.vars.bg < "#5" ? "dark" : "light") : (dark ? "dark" : "light")};
  }
  var last = null;
  function apply(t) {
    t = t || {}; last = t;
    var b = build(t), vars = b.vars, root = document.documentElement;
    Object.keys(vars).forEach(function (k) { root.style.setProperty("--" + k, vars[k]); });
    root.style.colorScheme = b.scheme;
    document.body.classList.toggle("easy", !!t.easy);
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", vars.bg);
  }
  // the look as boot.js puts it on the page before the rest of Budgie has loaded: for "match your phone", both the light
  // and the dark one, so the first moment is in the phone's colours even if it has switched since
  function saved(t) {
    t = t || {};
    var one = function (mode) { var b = build(Object.assign({}, t, {mode: mode})); return {style: Object.keys(b.vars).map(function (k) { return "--" + k + ": " + b.vars[k]; }).join("; ") + "; color-scheme: " + b.scheme + ";", bg: b.vars.bg}; };
    var sys = (t.mode || "system") === "system" && !Object.prototype.hasOwnProperty.call(SPECIAL, t.special);
    var mode = t.mode === "dark" ? "dark" : "light", l = one(sys ? "light" : mode), d = sys ? one("dark") : l;
    return {v: 1, easy: !!t.easy, light: l.style, dark: d.style, bgLight: l.bg, bgDark: d.bg};
  }
  // (turning the phone, or a window made narrower, may change how much a larger text size can grow)
  if (window.addEventListener) window.addEventListener("resize", function () { if (last) apply(last); });
  window.BudgieThemes = {COLOURS: COLOURS, SPECIAL: SPECIAL, PALETTE: PALETTE, GROUPS: GROUPS, nameOf: nameOf, settle: settle, apply: apply, build: build, saved: saved, fromColour: fromColour, ratio: ratio};
})();
