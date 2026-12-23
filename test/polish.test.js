const fs=require('fs'),vm=require('vm'),assert=require('assert');
let vars={};const c={window:{},document:{documentElement:{style:{setProperty:(k,v)=>vars[k]=v}},body:{classList:{toggle(){}}},querySelector(){return null}},matchMedia:()=>({matches:false})};c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync('themes.js','utf8'),c);
const T=c.BudgieThemes;
const mix=(a,b,w)=>'#'+[0,1,2].map(i=>Math.round(parseInt(a.slice(1+i*2,3+i*2),16)*w+parseInt(b.slice(1+i*2,3+i*2),16)*(1-w)).toString(16).padStart(2,'0')).join('');
const lum=h=>{const a=h.replace('#','').match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return a[0]*.2126+a[1]*.7152+a[2]*.0722;};
const ratio=(a,b)=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
let checks=0;
for(const theme of [...Object.keys(T.COLOURS).flatMap(colour=>['light','dark'].map(mode=>({colour,mode}))),...Object.keys(T.SPECIAL).map(special=>({special}))]){
 vars={};T.apply(theme);
 assert(ratio(vars['--hero-ink'],mix(vars['--hero-ink'],vars['--hero'],.04))>=4.5,'guide tile contrast '+JSON.stringify(theme));checks++;
 for(const [fg,bg]of[['ink','card'],['muted','card'],['hero-ink','hero'],['accent-ink','accent'],['warn','card'],['bad','card'],['ink','soft']]){const r=ratio(vars['--'+fg],vars['--'+bg]);assert(r>=4.5,JSON.stringify(theme)+' '+fg+'/'+bg+' contrast '+r.toFixed(2));checks++;}
}
// any colour picked by hand: the palette, and hues all round the wheel at three strengths, light and dark
const hx=(h,s,l)=>{const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2,r=[[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][Math.floor(h/60)%6];return '#'+r.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('');};
const picks=[...T.PALETTE];for(let h=0;h<360;h+=15)for(const [sa,l] of [[.9,.5],[.5,.35],[.15,.6]])picks.push(hx(h,sa,l));picks.push('#000000','#FFFFFF','#FFFF00','#00FF00');
const hue=h=>{const [r,g,b]=h.slice(1).match(/../g).map(x=>parseInt(x,16)/255),mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;if(!d)return -1;let k=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;return (k*60+360)%360;};
for(const colour of picks)for(const mode of ['light','dark']){vars={};T.apply({colour,mode});
 for(const [fg,bg]of[['ink','card'],['ink','bg'],['muted','card'],['accent','card'],['accent-ink','accent'],['hero-ink','hero'],['good','card'],['warn','card'],['bad','card'],['ink','soft'],['k-save','card'],['k-in','card']]){const r=ratio(vars['--'+fg],vars['--'+bg]);assert(r>=4.5,colour+' '+mode+' '+fg+'/'+bg+' contrast '+r.toFixed(2));checks++;}
 const sat=h=>{const c=h.slice(1).match(/../g).map(x=>parseInt(x,16)/255),mx=Math.max(...c),mn=Math.min(...c),l=(mx+mn)/2;return mx===mn?0:(mx-mn)/(1-Math.abs(2*l-1));};const a=hue(vars['--accent']),b=hue(vars['--bad']);if(a>=0&&b>=0&&sat(vars['--accent'])>.3){const d=Math.abs(((a-b)%360+540)%360-180);assert(d>=25||Math.abs(lum(vars['--accent'])-lum(vars['--bad']))>.15,colour+' '+mode+' short looks like the theme colour '+vars['--accent']+' '+vars['--bad']);checks++;}}
assert(T.SPECIAL.dragon.vars.bg==='#0C0C0E'&&T.SPECIAL.dragon.vars.accent==='#E2BC61');
assert(T.SPECIAL.hyperspace&&T.SPECIAL.winter&&T.SPECIAL.nebula);
console.log('All '+checks+' theme contrast checks passed: every named colour light and dark, '+Object.keys(T.SPECIAL).length+' themes, and '+picks.length+' hand-picked colours.');
