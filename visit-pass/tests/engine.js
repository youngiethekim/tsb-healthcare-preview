/* Engine unit tests. No browser, no dependencies:
     node visit-pass/tests/engine.js
   These are the behaviours the server must keep when the engine is ported. */
const path = require("path");
global.window = {};
require(path.join(__dirname, "..", "config.js"));
const cfg = window.VISIT_PASS_CONFIG;
// Most tests check the plain pooled queue; the on-deck tests below switch it on.
const E = require(path.join(__dirname, "..", "engine.js")).create(Object.assign({}, cfg, { onDeck: false }));
const ED = require(path.join(__dirname, "..", "engine.js")).create(Object.assign({}, cfg, { onDeck: true }));
const Sim = require(path.join(__dirname, "..", "demo-sim.js"));

let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

function floor(now) { return E.newState(now || 540); }
function visit(S, id, types, arrive) {
  const p = E.addVisit(S, { id, name: id, call: "B-" + id, types, token: "T" + id });
  if (arrive != null) { S.now = arrive; E.checkIn(S, id); }
  return p;
}
function finish(S, roomId) { E.roomNext(S, roomId); E.roomNext(S, roomId); } // arrived, then check out

// --- one pooled queue ---
{
  const S = floor(540);
  visit(S, "a", ["blood"], 540); visit(S, "b", ["blood"], 541); visit(S, "c", ["blood"], 542);
  ok(E.patient(S, "a").cur === "b1" && E.patient(S, "b").cur === "b2", "two blood rooms call the first two arrivals");
  ok(E.patient(S, "c").state === "waiting", "third patient waits");
  finish(S, "b2");
  ok(E.patient(S, "c").cur === "b2", "freed room calls the longest-waiting open patient");
  ok(S.log[0].call === "B-c" && S.log[0].room === "Blood test 2", "call is logged for the display");
}
// --- patient goes to whichever of their rooms is free first ---
{
  const S = floor(540);
  visit(S, "x", ["blood"], 540); visit(S, "y", ["blood"], 540);
  const p = visit(S, "p", ["blood", "xray"], 541);
  ok(p.cur === "x1", "blood rooms busy, so the patient is called to X-ray first");
}
// --- rule: before (Cardiogram before Echo) ---
{
  const S = floor(540);
  const p = visit(S, "p", ["ecg", "echo"], 540);
  ok(p.cur === "e1", "called to cardiogram");
  ok(E.lockReason(S, p, "echo") === "After Cardiogram", "echo on hold until cardiogram is done");
  finish(S, "e1");
  ok(p.cur === "h1", "echo called once cardiogram is done");
}
// --- rule: last (Cardiologist comes last) ---
{
  const S = floor(540);
  const p = visit(S, "p", ["xray", "consult"], 540);
  ok(p.cur === "x1" && E.lockReason(S, p, "consult") === "After your tests", "consult waits for the tests");
  finish(S, "x1");
  ok(p.cur === "c1", "consult called after the last test");
}
// --- rule: gap (20 minutes after the blood test) ---
{
  const S = floor(540);
  const p = visit(S, "p", ["blood", "consult"], 540);
  S.now = 545; finish(S, "b1");
  ok(p.state === "waiting" && /^Opens 9:25 \(lab needs 20 min\)$/.test(E.lockReason(S, p, "consult")), "consult opens 20 min after blood: " + E.lockReason(S, p, "consult"));
  E.setNow(S, 564); ok(p.state === "waiting", "still waiting at 9:24");
  E.setNow(S, 565); ok(p.cur === "c1", "called at 9:25 when the gap ends");
}
// --- switching a rule off changes the calls live ---
{
  const S = floor(540);
  const p = visit(S, "p", ["blood", "consult"], 540);
  S.now = 545; finish(S, "b1");
  E.setRule(S, "hold", false);
  ok(p.cur === "c1", "hold switched off: consult called straight away");
}
// --- staff bump ---
{
  const S = floor(540);
  visit(S, "busy", ["xray"], 540);
  visit(S, "a", ["xray"], 541); const b = visit(S, "b", ["xray"], 542);
  let r = E.bump(S, "b", "xray");
  ok(r.ok && b.bump === "xray" && r.msg === "B-b is next for X-ray", "bump puts a waiting patient next: " + r.msg);
  finish(S, "x1");
  ok(b.cur === "x1" && E.patient(S, "a").state === "waiting", "bumped patient is called before an earlier arrival");
  r = E.bump(S, "a", "echo");
  ok(!r.ok && /has no Echocardiogram/.test(r.msg), "bump refuses a type not on the visit");
  const c = visit(S, "c", ["blood", "consult"], 543);
  finish(S, c.cur); // blood done: consult is now held by the 20 minute gap
  r = E.bump(S, "c", "consult");
  ok(!r.ok && /on hold/.test(r.msg), "bump refuses a step on hold");
}
// --- door scanner ---
{
  const S = floor(540);
  const p = visit(S, "p", ["xray"], 540);
  let r = E.scanDoor(S, "p", "b1");
  ok(!r.ok && r.reason === "wrong-door" && r.room === "x1" && p.state === "called", "wrong door changes nothing and names the right room");
  r = E.scanDoor(S, "p", "x1");
  ok(r.ok && p.state === "in", "right door: patient is in the room");
  E.roomNext(S, "x1");
  ok(p.state === "finished" && p.finishedAt === S.now, "last check-out finishes the visit");
}
// --- estimates ---
{
  const S = floor(540);
  visit(S, "a", ["echo"], 540);            // in the echo room for 25 min
  const p = visit(S, "p", ["echo"], 541);
  ok(E.estWait(S, p, "echo") === 26, "wait estimate counts the patient in the room: " + E.estWait(S, p, "echo"));
  const q = E.addVisit(S, { id: "q", call: "B-q", types: ["blood", "consult"] });
  const e = E.etas(S, q, "9:00");
  ok(e.blood === 540 && e.consult === 565, "before arrival: blood at 9:00, consult after the 20 min gap: " + JSON.stringify(e));
}
// --- itinerary from the booking clerk ---
{
  const S = floor(540);
  const p = E.addVisit(S, { id: "p", call: "B-p", types: ["blood"], dueAt: 540 });
  const it = { arrive: 600, strict: true, note: "Bring your inhaler", steps: [{ type: "xray", start: 610, end: 620 }, { type: "ecg", start: 625, end: 635 }, { type: "consult", start: 640, end: 655 }] };
  ok(E.setItinerary(S, "p", it) && p.steps.map(s => s.type).join() === "ecg,xray,consult" && p.arriveBy === "10:00" && p.dueAt === 600, "itinerary replaces the steps and sets the arrival time");
  S.now = 600; E.checkIn(S, "p");
  ok(p.cur === "x1" && E.lockReason(S, p, "ecg") === "After X-ray (your itinerary)", "fixed order: called to the first step; the next waits for it");
  ok(!E.setItinerary(S, "p", it), "no itinerary changes after check-in");
  const q = E.addVisit(S, { id: "q", call: "B-q", types: ["xray"], dueAt: 600 });
  E.setItinerary(S, "q", { arrive: 600, strict: false, steps: [{ type: "ecg", start: 610, end: 620 }, { type: "xray", start: 625, end: 635 }] });
  E.checkIn(S, "q");
  ok(q.cur === "e1", "flexible order: called to whatever is free first (X-ray busy, so ECG)");
  ok(E.lockReason(S, q, "xray") === "", "flexible order puts no hold on later steps");
}

// --- on deck: one patient waiting at each busy room ---
{
  const S = ED.newState(540), v = (id, types, t) => { const p = ED.addVisit(S, { id, call: "B-" + id, types }); S.now = t; ED.checkIn(S, id); return p; };
  v("a", ["blood"], 540); v("b", ["blood"], 540);
  const c = v("c", ["blood"], 541), d = v("d", ["blood"], 542), e = v("e", ["blood"], 543);
  ok(c.deck && d.deck && c.deck !== d.deck && !e.deck, "each busy room gets exactly one patient on deck; the rest wait in the queue");
  const deckRoom = ED.room(S, c.deck);
  ok(deckRoom.deck === "c" && c.state === "waiting", "the on-deck patient is still waiting, linked to that room");
  ok(ED.estWait(S, c, "blood") >= 1 && ED.estWait(S, c, "blood") <= 6, "on-deck wait is the time left in that room (" + ED.estWait(S, c, "blood") + " min)");
  ED.roomNext(S, deckRoom.id); ED.roomNext(S, deckRoom.id); // that room's patient arrives, then checks out
  ok(c.cur === deckRoom.id && c.state === "called", "when the room frees, its on-deck patient is called in");
  ok(ED.room(S, deckRoom.id).deck === "e" && e.deck === deckRoom.id, "the next in the queue takes the deck");
}
{
  const S = ED.newState(540), v = (id, types, t) => { const p = ED.addVisit(S, { id, call: "B-" + id, types }); S.now = t; ED.checkIn(S, id); return p; };
  v("a", ["xray"], 540); const b = v("b", ["xray"], 541);
  ok(b.deck === "x1", "one X-ray room: second patient on deck");
  ED.roomNext(S, "x1"); ED.roomNext(S, "x1");
  ok(b.cur === "x1" && !b.deck && !ED.room(S, "x1").deck, "on deck goes straight in; nobody left to put on deck");
}
{
  const S = ED.newState(540), v = (id, types, t) => { const p = ED.addVisit(S, { id, call: "B-" + id, types }); S.now = t; ED.checkIn(S, id); return p; };
  v("a", ["blood"], 540); v("b", ["blood"], 540); const c = v("c", ["blood"], 541);
  const other = ["b1", "b2"].find(id => id !== c.deck);
  ED.roomNext(S, other); ED.roomNext(S, other);
  ok(c.cur === other, "a room that frees with no deck takes the patient on deck at the other room of that type");
}
{
  const S = ED.newState(540), v = (id, types, t) => { const p = ED.addVisit(S, { id, call: "B-" + id, types }); S.now = t; ED.checkIn(S, id); return p; };
  v("a", ["xray"], 540); const b = v("b", ["blood", "consult"], 541);
  S.now = 545; ED.roomNext(S, b.cur); ED.roomNext(S, b.cur); // blood done; consult on hold (gap rule)
  v("c", ["consult"], 546); // takes the consult room
  ok(!b.deck, "a patient on hold by a rule is not put on deck");
}
{
  const sim = Sim.create(ED, cfg); const S = sim.reset(); sim.bookMe(ED.ORDER.slice()); sim.auto = true;
  ED.checkIn(S, "me"); let bad = 0;
  for (let i = 0; i < 2400; i++) {
    sim.tick(0.25);
    const decks = S.rooms.filter(r => r.deck);
    if (new Set(decks.map(r => r.deck)).size !== decks.length) bad++;
    decks.forEach(r => { const p = ED.patient(S, r.deck); if (!p || p.state !== "waiting" || p.deck !== r.id) bad++; });
    S.rooms.forEach(r => { if (r.state === "free" && r.deck) bad++; });
  }
  ok(bad === 0, "a full day with on deck: never two decks for one patient, never a deck at a free room");
  ok(S.patients.every(p => p.state === "finished"), "every patient still finishes with on deck");
}

// --- privacy: nothing clinical in the state ---
{
  const sim = Sim.create(E, cfg); const S = sim.reset(); sim.bookMe(E.ORDER.slice()); sim.advance(60);
  const keys = new Set(); JSON.stringify(S, (k, v) => { keys.add(k); return v; });
  const allowed = ["", "now", "rules", "patients", "rooms", "log", "id", "name", "call", "ref", "token", "isMe", "steps", "state", "dueAt", "arrivedAt", "cur", "finishedAt", "bump", "f", "type", "status", "room", "calledAt", "start", "end", "d", "level", "pid", "since", "t", "me", "day", "arriveBy", "plan", "arrive", "deck"].concat(cfg.rules.map(r => r.id)).concat(Object.keys(Array(200).fill(0)));
  const extra = [...keys].filter(k => !allowed.includes(k));
  ok(extra.length === 0, "state holds only name, number, place and time fields" + (extra.length ? ": " + extra : ""));
}
// --- a full demo day runs to the end ---
{
  const sim = Sim.create(E, cfg); const S = sim.reset(); sim.bookMe(E.ORDER.slice()); sim.auto = true;
  E.checkIn(S, "me"); sim.advance(600); // the one cardiologist room is the bottleneck
  ok(sim.me.state === "finished", "demo patient finishes all " + sim.me.steps.length + " appointments");
  ok(S.patients.every(p => p.state === "finished"), "every patient of the day finishes");
  ok(S.rooms.every(r => r.state === "free"), "every room is free at the end");
}

console.log(fails ? fails + " failed" : "All engine tests passed");
process.exit(fails ? 1 : 0);
