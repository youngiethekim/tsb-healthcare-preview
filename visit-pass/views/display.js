/* Slot IQ Arrive: waiting room display. Calls numbers, never names. The
   patient keeps the same number all day. Runs well on its own on a TV:
   index.html?only=display */
(function (VP) {
var K = VP.kit, S = K.S, E = K.E, U = K.U, CFG = K.CFG, store = K.store, TYPES = K.TYPES, ORDER = K.ORDER, COL = K.COL, COLD = K.COLD, CNAME = K.CNAME, SHORT = K.SHORT, LEVEL = K.LEVEL;
var $ = K.$, ic = K.ic, btn = K.btn, names = K.names, plural = K.plural, toast = K.toast, say = K.say, qr = K.qr, chip = K.chip, hsh = K.hsh, esc = K.esc, fmt = K.fmt, mins = K.mins, stepOf = K.stepOf, patient = K.patient, room = K.room, lockReason = K.lockReason, eligible = K.eligible, estWait = K.estWait, etas = K.etas, refOf = K.refOf;
var SITE = esc(CFG.site.name), FIRST = esc(CFG.demo.patientName.split(" ")[0]);
function meCall(){return S.me?S.me.call:CFG.demo.patientCall;}
/* Labels and colours come from config.display, so each site's screen matches
   its own signage (for example bilingual Welsh and English). */
var DC=CFG.display||{};
var L=Object.assign({calling:"Now calling",goTo:"Please go to",deck:"On deck",deckHint:"Get ready, you are next",nextFor:"Next for",then:"then",next:"Up next",inOrder:"In order. Your number moves up as people are called.",
  waiting:"waiting",about:"about",idle:"Please take a seat. We will call your number here.",none:"Nobody else is waiting",powered:"Powered by Slot IQ"},DC.labels||{});
/* Board colours: the simulation's navy by default; a site can set its own (Cardiff: NHS blues). */
var TH=Object.assign({board:"#0a2740",board2:"#0c3450",panel:"rgba(255,255,255,.06)",line:"rgba(255,255,255,.14)",text:"#ffffff",muted:"#bccbe6",tile:"#ffffff",tileText:"#0a2740",accent:"#13b5b1",fresh:"#ffc83d",freshText:"#3a2a00",logo:"#13b5b1"},DC.theme||{});
function themeVars(){return Object.keys(TH).map(function(k){return "--d-"+k+":"+TH[k];}).join(";");}
function area(t){var w=TYPES[t].where.split(", ");return w[1]||w[0];}

function screen(){
  var calls=S.rooms.filter(function(r){return r.state==='called';}).sort(function(a,b){return b.since-a.since;});
  var decks=S.rooms.filter(function(r){return r.deck;});
  var note=S.announcement||'';
  var w=S.patients.filter(function(p){return p.state==='waiting'&&!p.deck;}).sort(function(a,b){return a.arrivedAt-b.arrivedAt;});
  var hr=Math.floor(S.now/60),GR=DC.greetings||['Good morning','Good afternoon','Good evening'],greet=hr<12?GR[0]:hr<17?GR[1]:GR[2];
  var avg=w.length?Math.round(w.reduce(function(a,p){var o=p.steps.filter(function(x){return eligible(p,x.type);})[0];return a+(o?estWait(p,o.type):0);},0)/w.length):0;
  // live calls first, then the last few minutes of calls, as a calling board does
  var shown={},list=calls.map(function(r){var p=patient(r.pid);shown[p.call+r.name]=1;return {p:p,call:p.call,room:r,me:p.isMe,live:true};});
  S.log.forEach(function(l){var r=S.rooms.filter(function(x){return x.name===l.room;})[0];if(r&&!shown[l.call+l.room]&&S.now-l.t<=(DC.keepMinutes||6)){shown[l.call+l.room]=1;list.push({p:null,call:l.call,room:r,me:l.me,live:false});}});
  function then(p,r){if(!p)return '';var o=p.steps.filter(function(x){return x.status==='todo';})[0];return o?'<small>'+esc(L.then)+' '+esc(TYPES[o.type].name)+'</small>':'';}
  var callTiles=list.slice(0,DC.rows||4).map(function(c){
    return '<div class="dct'+(c.live?' live':'')+(c.me?' me':'')+'" style="--rc:'+COLD[c.room.type]+'"><b>'+c.call+'</b><span>'+ic('arrow')+esc(c.room.name)+'</span>'+(c.live?then(c.p,c.room):'<small>'+esc(area(c.room.type))+'</small>')+'</div>';}).join('');
  var deckTiles=decks.map(function(r){var p=patient(r.deck);return '<div class="ddt'+(p.isMe?' me':'')+'" style="--rc:'+COLD[r.type]+'"><b>'+p.call+'</b><span>'+esc(L.nextFor)+' '+esc(r.name)+'</span></div>';}).join('');
  var up=w.slice(0,10),more=w.length-up.length;
  var h='<div class="dtv" style="'+themeVars()+'">'+
    '<header class="dhead"><span class="dlogo" aria-hidden="true"><i></i><i></i></span><div class="dname"><b>'+(DC.title?esc(DC.title):SITE)+'</b><small>'+esc(greet)+(DC.subtitle?' · '+esc(DC.subtitle):'')+'</small></div>'+
      '<div class="dstats"><span><b>'+w.length+'</b> '+esc(L.waiting)+'</span>'+(w.length?'<span>'+esc(L.about)+' <b>'+avg+'</b> min</span>':'')+'<b class="dclock">'+fmt(S.now)+'</b></div></header>'+
    (note?'<div class="dbanner">'+esc(note)+'</div>':'')+
    '<div class="dpanels"><section class="dpanel dnow"><h3><i class="dlive" aria-hidden="true"></i>'+esc(L.calling)+' <small>'+esc(L.goTo)+'</small></h3><div class="dcts">'+(callTiles||'<p class="didle">'+esc(L.idle)+'</p>')+'</div></section>'+
    (CFG.onDeck?'<section class="dpanel ddeck"><h3>'+esc(L.deck)+' <small>'+esc(L.deckHint)+'</small></h3><div class="ddts">'+(deckTiles||'<p class="didle">—</p>')+'</div></section>':'')+'</div>'+
    '<section class="dpanel dup"><h3>'+esc(L.next)+' <small>'+esc(L.inOrder)+'</small></h3><div class="dchips">'+(up.length?up.map(function(p){return '<span class="'+(p.isMe?'me':'')+'">'+p.call+'</span>';}).join('')+(more>0?'<span class="mr">+'+more+'</span>':''):'<p class="didle">'+esc(L.none)+'</p>')+'</div></section>'+
    '<footer class="dfoot"><span>'+esc(CFG.content.screenNotes[Math.floor(S.now/4)%CFG.content.screenNotes.length])+'</span><b>'+esc(L.powered)+'</b></footer></div>';
  return h+'<div class="card"><h3>Announcements</h3><p class="sub" style="margin-bottom:10px">Each call is announced on the screen. Staff can also post a message for the whole waiting room.</p><div class="chips">'+
    CFG.content.announcements.map(function(p,i){return btn('annc','Post: '+esc(p),S.announcement===p?'on':'',String(i));}).join('')+(S.announcement?btn('annc','Clear staff message','',''):'')+btn('sound',ic('sound')+(U.soundOn?'Voice is on for '+meCall():'Turn on voice for '+meCall()),U.soundOn?'on':'','')+'</div></div>';
}
VP.component({
  id: "display", order: 50, staff: true, name: "Waiting room display", product: "Slot IQ Arrive", icon: "screen", title: "Waiting room display",
  blurb: "Calls numbers, never names. Shows who is on deck at each room. The patient’s number stays the same all day.",
  render: screen,
  actions: {
    annc: function (v) { store.announce(v === "" ? "" : CFG.content.announcements[+v]); },
    sound: function () { U.soundOn = !U.soundOn; if (U.soundOn) say("Voice announcements are on."); }
  }
});
})(window.VP);
