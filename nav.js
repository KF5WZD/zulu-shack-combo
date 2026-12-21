/* Zulu Shack navigation: grouped tabs, first-run chooser, Features card, text size.
   Loaded after the main script; uses window.ZS. */
(function(){
"use strict";
var Z=window.ZS;if(!Z)return;
var D=Z.D,$=Z.$,save=Z.save;

var FEATS=[
 {id:"spots",name:"Live spots",desc:"See who is on the air right now, on a list and a map."},
 {id:"log",name:"Logging contacts",desc:"Keep a logbook of your contacts."},
 {id:"pota",name:"Parks on the Air",desc:"Find parks, and log your own park activations."},
 {id:"sat",name:"Satellites",desc:"When satellites pass over you."},
 {id:"air",name:"Aircraft",desc:"Planes overhead, for aircraft scatter."},
 {id:"morse",name:"Morse code",desc:"Decode code from your radio, and practice sending and copying."},
 {id:"tx",name:"Radio control (advanced)",desc:"Tune your radio from the computer, watch a waterfall, and send Morse. Needs Chrome or Edge on a computer. Pixie-style radios can use the waterfall only.",needs:"serial"},
 {id:"data",name:"Data modes",desc:"Send and receive PSK31, PSK63, PSK125 and RTTY through your radio, like FLDIGI. Needs Chrome or Edge on a computer.",needs:"audio"},
 {id:"mesh",name:"Mesh radio",desc:"Text with Meshtastic and MeshCore mesh radios, see nearby mesh stations on a map, and spot yourself over the mesh. Connects by USB or Bluetooth. Needs Chrome or Edge on a computer, or Chrome on Android.",needs:"mesh"},
 {id:"msgs",name:"Messages",desc:"Text messages sent by sound between radios.",soon:true}
];
var TABF={prop:"spots",log:"log",act:"pota",park:"pota",sat:"sat",air:"air",cw:"morse",tr:"morse",tx:"tx",dt:"data",mh:"mesh",msg:"msgs"};
var PRESET={
 simple:{spots:1,log:1,pota:0,sat:0,air:0,morse:0,tx:0,data:0,mesh:0,msgs:0},
 all:{spots:1,log:1,pota:1,sat:1,air:1,morse:1,tx:0,data:0,mesh:0,msgs:0}
};
var SUBN={log:"Logbook",act:"Activate",park:"Parks",sat:"Satellites",air:"Planes",cw:"Decoder",tr:"Practice",tx:"Radio",dt:"Data",mh:"Mesh",msg:"Messages"};
var ICON={
 home:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
 pin:'<path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.500 7 12 7 12z"/><circle cx="12" cy="9" r="2.500"/>',
 book:'<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
 sky:'<circle cx="12" cy="12" r="3"/><path d="M4 12a8 8 0 0 1 16 0M2 12h2m16 0h2M12 2v2m0 16v2"/>',
 code:'<path d="M3 12h3l2-6 3 12 3-9 2 3h5"/>',
 msg:'<path d="M4 5h16v11H9l-5 4V5z"/>',
 dots:'<circle cx="5" cy="12" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="19" cy="12" r="1.600"/>'
};
var GROUPS=[
 {g:"home",label:"Home",icon:"home",tabs:["main"]},
 {g:"spots",label:"Spots",icon:"pin",tabs:["prop"]},
 {g:"log",label:"Log",icon:"book",tabs:["log","act","park"]},
 {g:"sky",label:"Sky",icon:"sky",tabs:["sat","air"]},
 {g:"code",label:"Code",icon:"code",tabs:["cw","tr","tx","dt"]},
 {g:"msgs",label:"Messages",icon:"msg",tabs:["mh","msg"]},
 {g:"more",label:"More",icon:"dots",tabs:["more"]}
];
function featList(){return FEATS.filter(function(f){return (f.needs!=="serial"||!!navigator.serial)&&(f.needs!=="audio"||!!window.AudioContext)&&(f.needs!=="mesh"||!!(navigator.serial||navigator.bluetooth))})}
var NAV=window.NAV={entered:entered,allow:allow,sync:sync,open:openChooser,vis:vis};

/* dev override: ?msgs=on / ?msgs=off */
try{var q=location.search.match(/[?&]msgs=(on|off)/);if(q){D.devMsgs=q[1]==="on";save();
 if(window.history&&history.replaceState)history.replaceState(null,"",location.pathname+location.hash)}}catch(e){}

function feat(id){
 if(!D.feat)return true;                       /* not chosen yet: show all */
 if(id==="msgs")return !!D.devMsgs;
 if(id==="data"&&D.feat.data==null)return !!D.feat.tx;   /* older setups: follow Radio control */
 return !!D.feat[id]}
function vis(t){var f=TABF[t];return f?feat(f):true}
function allow(t){return vis(t)}
function groupTabs(G){return G.tabs.filter(vis)}
function groupOf(t){for(var i=0;i<GROUPS.length;i++)if(GROUPS[i].tabs.indexOf(t)>=0)return GROUPS[i]}

/* ---------- text size ---------- */
var TS=[1,1.2,1.4],TSN=["Normal","Large","Extra large"];
function applyTS(){document.documentElement.style.setProperty("--ts",TS[D.ts||0]||1)}

/* ---------- styles ---------- */
var css=document.createElement("style");css.textContent=
"#tabs{display:flex;gap:6px;overflow:visible!important}"+
"#tabs button.ng{flex:1;display:flex;flex-direction:row;align-items:center;justify-content:center;gap:7px;padding:10px 6px;white-space:nowrap}"+
"#tabs button.ng svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.800;stroke-linecap:round;stroke-linejoin:round;flex:none}"+
"#subtabs{grid-column:1/-1;order:-1;display:flex;gap:6px;flex-wrap:wrap}"+
"#subtabs:empty{display:none}"+
"#subtabs button{padding:7px 14px;border-radius:999px;font-weight:600;font-size:calc(14px*var(--ts,1))}"+
"#app>#tabs{order:-2}"+
"@media(max-width:700px){"+
"#tabs{position:fixed;left:0;right:0;bottom:0;z-index:25;gap:0;margin:0;background:var(--card);border-top:1px solid var(--line);padding:4px 4px calc(4px + env(safe-area-inset-bottom,0px))}"+
"#tabs button.ng{flex-direction:column;gap:2px;padding:6px 2px;border:0;background:transparent;border-radius:10px;font-size:calc(11px*var(--ts,1));font-weight:600;min-width:0}"+
"#tabs button.ng.on{background:var(--acc);color:#10202f}"+
"#tabs button.ng svg{width:24px;height:24px}"+
"#app{padding-bottom:88px}"+
"#upd,#lg_t,#ft_t{bottom:calc(84px + env(safe-area-inset-bottom,0px))!important}"+
"}"+
"#app>.card[data-k=feat]{order:0;grid-column:1/-1}"+
".nf-row{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--line)}"+
".nf-row input{width:24px;height:24px;flex:none;margin-top:2px}"+
".nf-row b{display:block}.nf-row small{color:var(--dim);display:block;line-height:1.35}"+
".nf-row.soon{opacity:.5}"+
".nf-pre{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.nf-pre button{flex:1 1 140px;padding:12px}"+
".nf-ts{display:flex;gap:8px;margin-top:8px}.nf-ts button{flex:1;padding:12px 6px}"+
"#navfirst{position:fixed;inset:0;z-index:80;background:var(--bg);overflow-y:auto;padding:20px 16px calc(24px + env(safe-area-inset-bottom,0px))}"+
"#navfirst .nfw{max-width:560px;margin:0 auto}"+
"#navfirst h1{font-size:calc(24px*var(--ts,1));margin:6px 0 4px}"+
"#navfirst p{color:var(--dim);margin:4px 0 14px}"+
".nf-card{display:block;width:100%;text-align:left;padding:16px;margin:0 0 12px;border-radius:14px;line-height:1.35}"+
".nf-card b{display:block;font-size:calc(19px*var(--ts,1));margin-bottom:3px}"+
".nf-card span{color:var(--dim);display:block}"+
".nf-card.sel{border-color:var(--acc);box-shadow:0 0 0 2px var(--acc) inset}"+
"#navfirst .nf-go{width:100%;padding:14px;font-weight:700;background:var(--acc);color:#10202f;border-color:var(--acc);margin-top:6px}";
document.head.appendChild(css);

/* ---------- tab bar ---------- */
function svg(n){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+ICON[n]+'</svg>'}
var tabs=$("tabs"),sub=document.createElement("div");sub.id="subtabs";
tabs.parentNode.insertBefore(sub,tabs.nextSibling);
function buildBar(){
 var h="";GROUPS.forEach(function(G){if(!groupTabs(G).length)return;
  h+='<button class="ng" data-g="'+G.g+'">'+svg(G.icon)+'<span>'+G.label+'</span></button>'});
 tabs.innerHTML=h;if(window.MH&&MH.badge)MH.badge()}
tabs.addEventListener("click",function(e){
 var b=e.target.closest&&e.target.closest("button[data-g]");if(!b)return;
 e.stopPropagation();
 var G=GROUPS.filter(function(x){return x.g===b.dataset.g})[0],ts=groupTabs(G);if(!ts.length)return;
 var want=(D.sub&&D.sub[G.g]);Z.showTab(ts.indexOf(want)>=0?want:ts[0])},true);
sub.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("button[data-t]");if(b)Z.showTab(b.dataset.t)});

function sync(t){
 var G=groupOf(t);if(!G)return;
 if(!D.sub)D.sub={};if(G.tabs.length>1&&D.sub[G.g]!==t){D.sub[G.g]=t;save()}
 [].forEach.call(tabs.children,function(b){b.classList.toggle("on",b.dataset.g===G.g)});
 var ts=groupTabs(G);
 sub.innerHTML=ts.length>1?ts.map(function(x){return '<button data-t="'+x+'" class="'+(x===t?"on":"")+'">'+SUBN[x]+'</button>'}).join(""):""}

/* ---------- Features card in More ---------- */
function ensureCard(){
 var c=$("feat_card");if(c)return c;
 c=document.createElement("div");c.className="card";c.id="feat_card";c.dataset.tab="more";c.dataset.k="feat";c.style.display="none";
 $("app").appendChild(c);return c}
function rowHTML(f,idp){
 var on=f.soon?false:!!(D.feat&&feat(f.id));
 return '<label class="nf-row'+(f.soon?' soon':'')+'"><input type="checkbox" data-f="'+f.id+'"'+(on?' checked':'')+(f.soon?' disabled':'')+'><span><b>'+f.name+(f.soon?' (coming later)':'')+'</b><small>'+f.desc+(f.soon?' This feature is not ready yet.':'')+'</small></span></label>'}
function tsHTML(){return '<div class="nf-ts">'+TSN.map(function(n,i){return '<button data-ts="'+i+'" class="'+((D.ts||0)===i?"on":"")+'">'+n+'</button>'}).join("")+'</div>'}
function renderCard(){
 var c=ensureCard();
 c.innerHTML='<h2 style="margin:0 0 4px">Features</h2><div class="dim" style="color:var(--dim)">Choose what you want to see. You can change this any time.</div>'+
  '<div class="nf-pre"><button data-pre="simple">Simple<br><small>Spots and logbook</small></button><button data-pre="all">Everything<br><small>All features</small></button></div>'+
  featList().map(rowHTML).join("")+
  '<h3 style="margin:14px 0 0">Text size</h3>'+tsHTML()+
  '<label class="nf-row"><input type="checkbox" data-hlp="1"'+(D.hlpOff?'':' checked')+'><span><b>Show help the first time I open each screen</b><small>A short note in plain words. The ? Help button is always there.</small></span></label>';
 bindCommon(c,true)}
function setFeat(id,v){if(!D.feat)D.feat=JSON.parse(JSON.stringify(PRESET.all));D.feat[id]=v?1:0;save()}
function setPreset(n){D.feat=JSON.parse(JSON.stringify(PRESET[n]));save()}
function refresh(stay){
 buildBar();var t=D.tab||"main";if(!vis(t))t="main";Z.showTab(t)}
function bindCommon(root,live){
 root.onclick=function(e){
  var p=e.target.closest("[data-pre]"),s=e.target.closest("[data-ts]");
  if(p){setPreset(p.dataset.pre);if(live){renderCard();refresh()}else renderChooser()}
  else if(s){D.ts=+s.dataset.ts;save();applyTS();if(live)renderCard();else renderChooser()}};
 root.onchange=function(e){if(e.target.dataset&&e.target.dataset.hlp){D.hlpOff=!e.target.checked;if(e.target.checked)D.hlp={};save();return}var f=e.target.dataset&&e.target.dataset.f;if(!f)return;
  if(live){setFeat(f,e.target.checked);refresh()}else{if(!D.feat)D.feat=JSON.parse(JSON.stringify(PRESET.simple));D.feat[f]=e.target.checked?1:0}}}

/* ---------- first-run chooser ---------- */
var pick="simple";
function openChooser(){
 var o=$("navfirst");if(!o){o=document.createElement("div");o.id="navfirst";document.body.appendChild(o)}
 pick="simple";D.feat=JSON.parse(JSON.stringify(PRESET.simple));renderChooser()}
function renderChooser(){
 var o=$("navfirst");
 o.innerHTML='<div class="nfw"><h1>How would you like to start?</h1><p>Pick what suits you. You can change this later in More, under Features.</p>'+
  '<button class="nf-card'+(pick==="simple"?' sel':'')+'" data-pick="simple"><b>Simple</b><span>Home, live spots and your logbook. Easy and uncluttered.</span></button>'+
  '<button class="nf-card'+(pick==="all"?' sel':'')+'" data-pick="all"><b>Everything</b><span>All the features: parks, satellites, aircraft and Morse code.</span></button>'+
  '<button class="nf-card'+(pick==="choose"?' sel':'')+'" data-pick="choose"><b>Let me choose</b><span>Tick just the things you want.</span></button>'+
  (pick==="choose"?'<div style="margin:0 0 12px">'+featList().map(rowHTML).join("")+'</div>':'')+
  '<h3 style="margin:10px 0 0">Text size</h3>'+tsHTML()+
  '<button class="nf-go" data-go="1">Continue</button></div>';
 o.onclick=function(e){
  var k=e.target.closest("[data-pick]"),s=e.target.closest("[data-ts]"),g=e.target.closest("[data-go]");
  if(k){pick=k.dataset.pick;if(pick!=="choose")D.feat=JSON.parse(JSON.stringify(PRESET[pick]));renderChooser()}
  else if(s){D.ts=+s.dataset.ts;applyTS();renderChooser()}
  else if(g){save();o.remove();refresh()}};
 o.onchange=function(e){var f=e.target.dataset&&e.target.dataset.f;if(f){D.feat[f]=e.target.checked?1:0}}}


/* ---------- help notes ---------- */
var HELP={
 main:["Home","This is your starting page. It shows the time in UTC (the time hams use in their logs), today's date, and the weather where you are. Nothing here needs setting up."],
 prop:["Spots and maps","This shows who is on the air right now. Tap a station to see the details, and tap it again to log the contact. Below that you will find band conditions, a map of day and night, and the beam heading to point an antenna at a station."],
 log:["Logbook","Your list of contacts. Tap Add to log a new one, or tap a contact to change it. Use Export to save a copy of your log to keep safe. Your log is saved on this device. Turn on Sync across devices (below) to see the same log on your phone and computer."],
 act:["Activate a park","Use this when you are operating from a park for Parks on the Air. It keeps a clock, tracks the contacts you need for a valid activation, and helps with your park log."],
 park:["Parks near you","A list of Parks on the Air parks close to where you are. Tap one to see its details."],
 sat:["Satellites","Shows when amateur radio satellites pass over you, and where they are right now. Times are for your location."],
 air:["Planes","Shows aircraft flying near you, which some hams use for aircraft scatter on VHF. The list updates by itself. It needs an internet connection."],
 cw:["Morse code decoder","Turns Morse code into text. Tap Start listening, then hold your phone near the radio speaker, or plug in a cable from the radio. The text appears in the box. If it looks wrong, open Advanced settings. Always check a callsign by ear before you log it."],
 tr:["Morse practice","Learn and practice code. In Copy mode you listen and type what you hear. In Send mode you key with your own key and the app listens. The app adds a new letter only when you are ready. Take it a little at a time."],
 tx:["Radio","Pick your radio model under Radio and audio settings. Tap Connect radio, and the VFO shows its frequency. Use the buttons or tap a signal on the waterfall to tune. You can also send Morse here. Try sending into a dummy load first. Radios with no serial port, such as a Pixie, use the waterfall and decoder only."],
 dt:["Data modes","Keyboard-to-keyboard data like FLDIGI: PSK31, PSK63, PSK125 and RTTY. Pick a mode, tap Start listening, then tap a signal on the waterfall to tune to it. Tap a callsign in the received text to fill in their call. Send with the radio connected (or VOX). Try a dummy load first, and send only where your licence allows."],
 mh:["Mesh radio","Text with other mesh radios with no internet or cell service. Plug in a Meshtastic or MeshCore radio by USB, or tap Connect Bluetooth. Pick a channel or a station under Send to, type, and tap Send. Stations your radio hears appear on the map and list; tap Message to write to one, or Log to put them in your logbook. Spot yourself sends your frequency and park to the mesh. Close the Meshtastic or MeshCore phone app first, since a radio talks to one app at a time."],
 more:["More","Settings for this app: what features you see, text size, your station information, and useful links. If something looks too crowded, turn off the features you do not use."]
};
var hl=document.createElement("div");hl.id="hlp";
tabs.parentNode.insertBefore(hl,sub.nextSibling);
var hlcss=document.createElement("style");hlcss.textContent=
"#hlp{grid-column:1/-1;order:-1}#hlp:empty{display:none}"+
"#hlp .hb{display:block;margin-left:auto;padding:6px 12px;border-radius:999px;font-size:calc(13px*var(--ts,1));color:var(--dim)}"+
"#hlp .hx{background:var(--card);border:1px solid var(--acc);border-radius:12px;padding:12px 14px;line-height:1.45}"+
"#hlp .hx b{display:block;margin-bottom:4px;font-size:calc(17px*var(--ts,1))}"+
"#hlp .hx button{margin-top:8px;padding:10px 18px;font-weight:700}";
document.head.appendChild(hlcss);
var hopen=false,hcur="";
function renderHelp(t){
 var H=HELP[t];if(!H){hl.innerHTML="";return}
 if(!D.hlp)D.hlp={};
 if(t!==hcur){hcur=t;hopen=!D.hlpOff&&!D.hlp[t]}
 hl.innerHTML=hopen?'<div class="hx"><b>'+H[0]+'</b>'+H[1]+'<br><button data-hgot="1">Got it</button></div>':'<button class="hb" data-hq="1" aria-label="Show help for this screen">? Help</button>'}
hl.addEventListener("click",function(e){
 if(e.target.closest("[data-hq]")){hopen=true;renderHelp(hcur)}
 else if(e.target.closest("[data-hgot]")){hopen=false;D.hlp[hcur]=1;save();renderHelp(hcur)}});
var _sync=sync;sync=function(t){_sync(t);renderHelp(t)};
NAV.sync=function(t){sync(t)};

/* ---------- lifecycle ---------- */
function entered(){if(!D.feat)openChooser();else{buildBar();Z.showTab("main")}}

applyTS();
if(D.signed&&!D.feat){D.feat=JSON.parse(JSON.stringify(PRESET.all));D.ts=0;save()}   /* existing installs keep everything */
buildBar();renderCard();
if(D.signed&&$("app").style.display!=="none"){var t0=D.tab||"main";Z.showTab(vis(t0)?t0:"main")}
})();
