/* Checks the set-up simulator against the findings of the "Slot IQ queue design" review.
     node visit-pass/tests/labsim.js
   Exact minutes depend on assumptions; the order of the set-ups is what must hold. */
const SIM = require("../labsim.js"), SITES = require("../labsites.js");
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const N = 20, pct = x => (x * 100).toFixed(1) + "%", mn = x => x.toFixed(1) + " min";
function results(site) {
  const R = {};
  site.presets.forEach(p => { R[p.id] = {}; ["normal", "busy", "worst"].forEach(d => { R[p.id][d] = SIM.runDays(site, p.setup, d, N); }); });
  return R;
}

/* ---- the lab ---- */
const L = results(SITES.lab);
ok(L.alg1.normal.onTime > L.lines.normal.onTime + 0.3, "one shared queue beats a line per room for booked patients (" + pct(L.alg1.normal.onTime) + " vs " + pct(L.lines.normal.onTime) + ")");
ok(L.alg1.normal.walkAvg < L.lines.normal.walkAvg / 2, "and for walk-ins (" + mn(L.alg1.normal.walkAvg) + " vs " + mn(L.lines.normal.walkAvg) + ")");
ok(L.alg1.busy.onTime > 0.9, "Algorithm 1 keeps booked patients on time on a busy day (" + pct(L.alg1.busy.onTime) + ")");
ok(L.alg1.busy.walkP90 > 45, "...but the slowest walk-ins wait far too long (" + mn(L.alg1.busy.walkP90) + ")");
ok(L.alg3.busy.onTime < L.alg1.busy.onTime - 0.3, "Algorithm 3 alone wrecks booked times on a busy day (" + pct(L.alg3.busy.onTime) + ")");
ok(L.rec.busy.walkAvg < L.alg1.busy.walkAvg / 2, "Recommended cuts busy-day walk-in waits (" + mn(L.rec.busy.walkAvg) + " vs " + mn(L.alg1.busy.walkAvg) + ")");
ok(L.rec.busy.onTime > L.alg3.busy.onTime + 0.15, "...while keeping more booked patients on time than Algorithm 3 (" + pct(L.rec.busy.onTime) + ")");
ok(L.recf.worst.onTime > 0.85 && L.recf.worst.walkAvg < 15, "Recommended + float holds up on the worst day (" + pct(L.recf.worst.onTime) + ", walk-ins " + mn(L.recf.worst.walkAvg) + ")");
ok(L.recf.worst.onTime > L.rec.worst.onTime + 0.2, "the float station is what rescues the worst day");
ok(L.recf.worst.emergAvg < 5 && L.alg1.worst.emergAvg < 5, "emergencies are seen within 5 minutes in shared-queue set-ups");
ok(L.lines.normal.patients > 220 && L.lines.normal.patients < 290, "a normal day is about 256 patients (" + Math.round(L.lines.normal.patients) + ")");
ok(L.rec.busy.dropAvg < L.alg1.busy.dropAvg, "drop-offs skipping the line wait less (" + mn(L.rec.busy.dropAvg) + " vs " + mn(L.alg1.busy.dropAvg) + ")");

/* ---- same day, every set-up: common random numbers ---- */
const a = SIM.day(SITES.lab, SITES.lab.presets[0].setup, "busy", 7), b = SIM.day(SITES.lab, SITES.lab.presets[1].setup, "busy", 7);
const walkIns = d => d.pts.filter(p => p.kind !== "booked").map(p => p.arrive.toFixed(3)).join();
ok(walkIns(a) === walkIns(b), "every set-up sees the same walk-ins on the same day");
const n1 = SIM.day(SITES.lab, SITES.lab.presets[1].setup, "normal", 7).pts.filter(p => p.kind !== "booked").length;
ok(n1 < a.pts.filter(p => p.kind !== "booked").length, "a busy day has more walk-ins than the normal day it is built on");

/* ---- Cardiff COP ---- */
const C = results(SITES.cop);
["normal", "busy", "worst"].forEach(d => ok(C.slotiq[d].timeInDept < C.today[d].timeInDept, "Cardiff " + d + " day: Slot IQ shortens time in the department (" + mn(C.slotiq[d].timeInDept) + " vs " + mn(C.today[d].timeInDept) + ")"));
ok(C.slotiq.normal.deskWait === 0 && C.today.normal.deskWait > 0, "kiosk check-in removes the front-desk queue");
ok(C.pooled.busy.timeInDept <= C.slotiq.busy.timeInDept, "next free clinician is no slower than a named clinician");
ok(C.today.worst.overtime > C.slotiq.worst.overtime, "Slot IQ finishes the worst day earlier (" + mn(C.slotiq.worst.overtime) + " vs " + mn(C.today.worst.overtime) + " overtime)");

/* ---- manual play: the moves keep a day going to the end ---- */
const S = SIM.day(SITES.lab, Object.assign({}, SITES.lab.presets[3].setup, { manual: true }), "normal", 3);
let guard = 0;
while (!SIM.over(S) && guard++ < 6000) { SIM.tick(S); let m; let k = 0; while ((m = SIM.moves(S)).length && k++ < 20) SIM.doMove(S, m[0]); }
const ms = SIM.summarize([SIM.measure(S)]);
ok(SIM.over(S) && ms.patients > 200, "playing every move by hand finishes the day (" + Math.round(ms.patients) + " patients seen)");

/* ---- changing the rooms (views/rooms.js) ---- */
const LB = SITES.lab, rec = LB.presets[3].setup;
const plus = SIM.withRooms(LB, LB.stations.concat([{ id: "x1", name: "Room 5", main: "lab", like: "r1" }]));
const minus = SIM.withRooms(LB, LB.stations.filter(s => s.id !== "r2"));
const base = SIM.runDays(LB, rec, "busy", 10), more = SIM.runDays(plus, rec, "busy", 10), less = SIM.runDays(minus, rec, "busy", 10);
ok(more.walkAvg < base.walkAvg && less.walkAvg > base.walkAvg, "an extra room shortens walk-in waits, one fewer lengthens them (" + mn(more.walkAvg) + " < " + mn(base.walkAvg) + " < " + mn(less.walkAvg) + ")");
ok(Math.abs(more.patients - base.patients) < 1 && SIM.day(minus, rec, "busy", 1).G.P.filter(p => p.kind === "booked").length === SIM.day(LB, rec, "busy", 1).G.P.filter(p => p.kind === "booked").length, "bookings stay with the original diary when rooms change");
const noEcg = SIM.withRooms(LB, LB.stations.filter(s => s.id !== "r5"));
const D0 = SIM.run(SIM.day(noEcg, LB.presets[1].setup, "normal", 2));
ok(SIM.over(D0) && D0.noRoom > 0, "with no ECG room the day still ends; " + D0.noRoom + " ECG patients sent elsewhere");
ok(SIM.gaps(noEcg, "bytype").join() === "ecg" && SIM.gaps(LB, "bytype").length === 0, "the room editor can tell which tests no room can do");

console.log(fails ? fails + " FAILED" : "all passed");
process.exit(fails ? 1 : 0);
