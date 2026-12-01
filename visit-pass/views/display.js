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
var L=Object.assign({calling:"Now calling",deck:"On deck",deckHint:"Please wait by the door. You are next.",next:"Up next",waiting:"waiting",recent:"Just called",
  idle:"Please take a seat. We will call your number here.",none:"Nobody waiting",staff:"From our staff",info:"Good to know"},DC.labels||{});
var TH=Object.assign({bg:"#eef4f7",head:"#0a2740",headText:"#ffffff",accent:"#178099",panel:"#ffffff",text:"#112a3a",muted:"#4b6373",fresh:"#ffc83d",freshText:"#3a2a00",line:"#d4e2e8"},DC.theme||{});
function themeVars(){return Object.keys(TH).map(function(k){return "--d-"+k+":"+TH[k];}).join(";");}
function area(t){var w=TYPES[t].where.split(", ");return w[1]||w[0];}

function screen(){
  var calls=S.rooms.filter(function(r){return r.state==='called';}).sort(function(a,b){return b.since-a.since;});
  var decks=S.rooms.filter(function(r){return r.deck;});
  var note=S.announcement||CFG.content.screenNotes[Math.floor(S.now/4)%CFG.content.screenNotes.length];
  var w=S.patients.filter(function(p){return p.state==='waiting'&&!p.deck;}).sort(function(a,b){return a.arrivedAt-b.arrivedAt;});
  var hr=Math.floor(S.now/60),GR=DC.greetings||['Good morning','Good afternoon','Good evening'],greet=hr<12?GR[0]:hr<17?GR[1]:GR[2];
  var up=w.slice(0,8),more=w.length-up.length,d=new Date();d.setDate(d.getDate()+(S.day||0));
  // Live calls first (highlighted), then the last few minutes of calls, as a calling board does.
  var shown={},list=calls.map(function(r){var p=patient(r.pid);shown[p.call+r.name]=1;return {call:p.call,room:r,me:p.isMe,live:true};});
  S.log.forEach(function(l){var r=S.rooms.filter(function(x){return x.name===l.room;})[0];if(r&&!shown[l.call+l.room]&&S.now-l.t<=(DC.keepMinutes||6)){shown[l.call+l.room]=1;list.push({call:l.call,room:r,me:l.me,live:false});}});
  var callRows=list.slice(0,DC.rows||5).map(function(c){
    return '<div class="drow'+(c.live?' fresh':' past')+(c.me?' me':'')+'" style="--rc:'+COLD[c.room.type]+'"><span class="dnum">'+c.call+'</span><span class="darr" aria-hidden="true">→</span><span class="droom"><b>'+esc(c.room.name)+'</b><small>'+esc(area(c.room.type))+'</small></span></div>';}).join('');
  var deckRows=decks.map(function(r){var p=patient(r.deck);return '<li class="'+(p.isMe?'me':'')+'" style="--rc:'+COLD[r.type]+'"><span>'+esc(r.name)+'</span><b>'+p.call+'</b></li>';}).join('');
  var h='<div class="dtv" style="'+themeVars()+'">'+
    '<header class="dhead"><div><b>'+(DC.title?esc(DC.title):SITE)+'</b><span>'+esc(greet)+(DC.subtitle?' · '+esc(DC.subtitle):'')+'</span></div><div class="dclock"><b>'+fmt(S.now)+'</b><small>'+d.toLocaleDateString(CFG.locale||'en-CA',{weekday:'long',day:'numeric',month:'long'})+'</small></div></header>'+
    '<div class="dmain"><section class="dcall"><h3>'+esc(L.calling)+'</h3>'+(callRows||'<p class="didle">'+esc(L.idle)+'</p>')+'</section>'+
    (CFG.onDeck?'<section class="ddeck"><h3>'+esc(L.deck)+'</h3><p class="dhint">'+esc(L.deckHint)+'</p>'+(deckRows?'<ul class="'+(decks.length>6?'two':'')+'">'+deckRows+'</ul>':'<p class="didle">—</p>')+'</section>':'')+'</div>'+
    '<footer class="dfoot"><div class="dnext"><h3>'+esc(L.next)+' <i>'+w.length+' '+esc(L.waiting)+'</i></h3><div>'+(up.length?up.map(function(p){return '<span class="'+(p.isMe?'me':'')+'">'+p.call+'</span>';}).join('')+(more>0?'<span class="mr">+'+more+'</span>':''):'<span class="mr">'+esc(L.none)+'</span>')+'</div></div>'+
    '<div class="dnote">'+ic('sound')+'<div><small>'+esc(S.announcement?L.staff:L.info)+'</small>'+esc(note)+'</div></div></footer></div>';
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
