/* Room plan shared by "Play a day" (live floor) and the Set-up modeller.
 * Add or remove rooms; both screens then run the same simulation on the new plan.
 * Bookings stay with the site's original diary: an added room adds capacity, and a
 * removed room's appointments move to the other rooms of the same kind (labsim.js).
 * Not a component of its own: it only adds VP.rooms and three actions.
 */
(function (VP) {
var K = VP.kit, CFG = K.CFG, esc = K.esc;
var SIM = window.SlotIQLabSim, SITES = window.SlotIQLabSites;
if (!SIM || !SITES || !CFG.labsim) return;
var SITE = SITES[CFG.labsim];
var NAMES = SITE.roomNames || {}, KINDS = SITE.roomKinds || {}, MAX = SITE.maxRooms || 12;
var rooms = SITE.stations.map(copy), seq = 0, subs = [];
function copy(s) { var o = {}; Object.keys(s).forEach(function (k) { o[k] = s[k]; }); return o; }

/* One "add" option per kind of room in the original plan. */
function kinds() {
  var seen = {}, out = [];
  SITE.stations.forEach(function (s) {
    var k = (s.clinic ? "c:" : "") + s.main; if (seen[k]) return; seen[k] = 1;
    out.push({ main: s.main, like: s.id, clinic: !!s.clinic, label: KINDS[s.main] || SITE.types[s.main].name + " room" });
  });
  return out;
}
function nextName(k) {
  var pre = NAMES[k.main] || SITE.types[k.main].name + " room";
  var nums = rooms.filter(function (r) { return r.main === k.main && !!r.clinic === k.clinic; }).map(function (r) { var m = /(\d+)\s*$/.exec(r.name); return m ? +m[1] : 1; });
  return pre + " " + (nums.length ? Math.max.apply(null, nums) + 1 : 1);
}
function changed() { return rooms.length !== SITE.stations.length || rooms.some(function (r, i) { return r.id !== SITE.stations[i].id; }); }
function site() { return changed() ? SIM.withRooms(SITE, rooms) : SITE; }
function sig() { return changed() ? rooms.map(function (r) { return r.id; }).join(",") : "base"; }
function tell(msg) { subs.forEach(function (f) { f(msg); }); if (K.toast && msg) K.toast("<span>" + esc(msg) + "</span>"); }

function add(i, row) {
  var k = kinds()[+i]; if (!k) return false;
  if (rooms.length >= MAX) { tell("This plan holds up to " + MAX + " rooms."); return false; }
  var r = { id: "x" + (++seq), name: nextName(k), main: k.main, like: k.like, added: true };
  if (k.clinic) r.clinic = true;
  // keep rooms of a kind together, after the last one of that kind
  var at = -1; rooms.forEach(function (x, j) { if (x.main === k.main && !!x.clinic === k.clinic) at = j; });
  rooms.splice(at < 0 ? rooms.length : at + 1, 0, r);
  tell(r.name + " added. The day starts again with " + rooms.length + " rooms.");
  return r;
}
function remove(id) {
  if (rooms.length <= 1) { tell("Keep at least one room."); return false; }
  var r = rooms.filter(function (x) { return x.id === id; })[0]; if (!r) return false;
  rooms = rooms.filter(function (x) { return x !== r; });
  tell(r.name + " removed. The day starts again with " + rooms.length + " rooms.");
  return true;
}
function reset() { rooms = SITE.stations.map(copy); tell("Back to the original " + rooms.length + " rooms."); }

/* Tests no room can do under this layout: those patients get sent elsewhere. */
function gaps(layout) { return SIM.gaps(site(), layout).map(function (t) { return SITE.types[t].name; }); }

/* The room editor card. opts: { layout, floor: true when shown beside the floor } */
function card(opts) {
  opts = opts || {};
  var col = function (r) { return (SITE.types[r.main] || {}).color || "#178099"; };
  var g = gaps(opts.layout), named = SITE.id === "cop";
  var h = '<div class="card rmcard"><div class="rmh"><h3>Rooms</h3><span>' + rooms.length + " room" + (rooms.length === 1 ? "" : "s") + (changed() ? " · changed" : "") + "</span></div>" +
    '<div class="rmlist">' + rooms.map(function (r) {
      return '<span class="rmchip' + (r.added ? " new" : "") + '" style="--c:' + col(r) + '"><i></i>' + esc(r.name) +
        '<button data-a="rmdel" data-v="' + r.id + '" aria-label="Remove ' + esc(r.name) + '"' + (rooms.length <= 1 ? " disabled" : "") + ">×</button></span>";
    }).join("") + "</div>" +
    '<div class="rmadd">' + kinds().map(function (k, i) { return '<button class="btn sm" data-a="rmadd" data-v="' + i + '"' + (rooms.length >= MAX ? " disabled" : "") + ">+ " + esc(k.label) + "</button>"; }).join("") + "</div>";
  if (g.length) h += '<p class="rmwarn">No room can do ' + esc(g.join(" or ")) + " now. Those patients are sent elsewhere and counted.</p>";
  h += '<p class="sub rmnote">Bookings stay the same: an extra room adds capacity, and a removed room’s appointments move to the other rooms of that kind.' +
    (named ? " With a named clinician, an extra consulting room only helps patients who can see the next free clinician." : "") + "</p>";
  if (changed()) h += '<button class="link" data-a="rmreset" data-v="">Back to the original ' + SITE.stations.length + " rooms</button>";
  return h + "</div>";
}

Object.assign(VP.act, {
  rmadd: function (v) { add(v); },
  rmdel: function (v) { remove(v); },
  rmreset: function () { reset(); }
});
VP.rooms = { site: site, sig: sig, changed: changed, list: function () { return rooms; }, kinds: kinds, add: add, remove: remove, reset: reset, gaps: gaps, card: card, base: SITE,
  onChange: function (f) { subs.push(f); } };
})(window.VP);
