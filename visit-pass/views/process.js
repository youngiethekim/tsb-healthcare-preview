/* Your process: the site's patient journey today, step by step, next to what
   Slot IQ does instead, with a button to see each part working.

   Steps come from config.process. Each step has `today`, `slotiq`, and
   optionally `icon` (for today), `see` (the component that does it, which
   also sets the colour and icon of the Slot IQ bubble), `same` (unchanged)
   and `stage` (an id from config.process.stages, to group steps).
   A site without config.process does not show this screen. */
(function (VP) {
var K = VP.kit, CFG = K.CFG, ic = K.ic, btn = K.btn, esc = K.esc;
var P = CFG.process;
if (!P) return;

/* Colour and icon for each Slot IQ component a step points to. */
var LOOK = {
  pass:     { c: "#178099", i: "phone",  n: "Digital Visit Pass" },
  kiosk:    { c: "#3a6fd0", i: "kiosk",  n: "Kiosk check-in" },
  display:  { c: "#8350c4", i: "screen", n: "Waiting room display" },
  stations: { c: "#d98a14", i: "tech",   n: "Station hub" },
  journeys: { c: "#0e877e", i: "route",  n: "Patients" },
  rules:    { c: "#c94a48", i: "queue",  n: "Visit rules" },
  flow:     { c: "#0a2740", i: "board",  n: "Slot IQ Flow" },
  insight:  { c: "#12805c", i: "stats",  n: "Analytics" },
  itinerary:{ c: "#d4537e", i: "route",  n: "Itinerary" }
};
var SAME = { c: "#6b7f8c", i: "check", n: "Stays the same" };

function step(s, n) {
  var L = s.same ? SAME : LOOK[s.see] || { c: "#178099", i: "spark", n: "Slot IQ" };
  var see = s.see && !s.same && VP.enabled(s.see) ? '<button class="btn prsee" data-a="see" data-v="' + s.see + '">See it ' + ic("arrow") + "</button>" : "";
  return '<li class="prstep' + (s.same ? " same" : "") + '" style="--pc:' + L.c + '">' +
    '<span class="prnum" aria-hidden="true">' + n + "</span>" +
    '<div class="prtoday"><span class="pri">' + ic(s.icon || "people") + '</span><div><small>Today</small><p>' + esc(s.today) + "</p></div></div>" +
    '<span class="prarrow" aria-hidden="true">' + ic("arrow") + "</span>" +
    '<div class="prslot"><span class="pri">' + ic(L.i) + "</span><div><small>" + (s.same ? "Stays the same" : "With Slot IQ · " + L.n) + "</small><p>" + esc(s.slotiq) + "</p>" + see + "</div></div></li>";
}

function render() {
  var n = 0, stages = P.stages || [{ id: "", label: "" }];
  var groups = stages.map(function (g) {
    var list = P.steps.filter(function (s) { return (s.stage || "") === g.id || (!P.stages && true); });
    if (!list.length) return "";
    return '<section class="prstage">' + (g.label ? '<h4><span class="pri">' + ic(g.icon || "route") + "</span>" + esc(g.label) + "</h4>" : "") +
      '<ol class="prsteps">' + list.map(function (s) { n++; return step(s, n); }).join("") + "</ol></section>";
  }).join("");
  var facts = (P.facts || []).map(function (f, i) {
    return '<div class="prfact" style="--pc:' + (f[2] || ["#4ccbe8", "#ffc83d", "#7fe0bd", "#ff8f7a"][i % 4]) + '"><span class="pri">' + ic(f[3] || "spark") + "</span><b>" + esc(f[0]) + "</b><span>" + esc(f[1]) + "</span></div>";
  }).join("");
  var changed = P.steps.filter(function (s) { return !s.same; }).length;
  return '<div class="prhero"><div class="prhero-t"><small>' + esc(P.kicker || "Your patient journey") + "</small><b>" + changed + " of " + P.steps.length + " steps get easier. Booking and outcomes stay in your systems.</b>" +
      (P.intro ? "<p>" + esc(P.intro) + "</p>" : "") + "</div>" + (facts ? '<div class="prfacts">' + facts + "</div>" : "") + "</div>" +
    '<div class="prkey"><span><i style="background:#eef2f4"></i>Today</span><span><i style="background:var(--brand-soft)"></i>With Slot IQ (colour shows which part)</span><span><i style="background:#e9edf0;border:1.5px dashed #9fb1bd"></i>No change</span></div>' +
    groups +
    (P.source ? '<p class="sub prsrc">' + esc(P.source) + "</p>" : "") +
    (P.questions && P.questions.length ? '<section class="prqs"><h4><span class="pri">' + ic("ask") + "</span>To confirm with you</h4>" +
      P.questions.map(function (q) { return '<div class="prq"><span class="prqa" aria-hidden="true">?</span><p>' + esc(q) + "</p></div>"; }).join("") + "</section>" : "");
}

VP.component({
  id: "process", order: 1, staff: true, name: "Your process", product: "Slot IQ", icon: "route", title: P.heading || "Your process, step by step",
  blurb: P.blurb || "How a visit runs today, and what Slot IQ changes at each step.",
  render: render
});
})(window.VP);
