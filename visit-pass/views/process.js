/* Your process: the site's patient journey today, step by step, next to what
   Slot IQ does instead, with a button to see each part working. The steps
   come from config.process, written from what the site told us. A site
   without config.process does not show this screen. */
(function (VP) {
var K = VP.kit, CFG = K.CFG, S = K.S, ic = K.ic, btn = K.btn, esc = K.esc;
var P = CFG.process;
if (!P) return;

function render() {
  var rows = P.steps.map(function (s, i) {
    var see = s.see && VP.enabled(s.see) ? btn("see", "See it ›", "", s.see) : "";
    return '<li class="pr' + (s.same ? " same" : "") + '"><span class="prn">' + (i + 1) + '</span>' +
      '<div class="prt"><small>Today</small><p>' + esc(s.today) + "</p></div>" +
      '<div class="prs"><small>' + (s.same ? "Stays the same" : "With Slot IQ") + "</small><p>" + esc(s.slotiq) + "</p>" + see + "</div></li>";
  }).join("");
  var facts = (P.facts || []).map(function (f) { return '<div class="tile"><div class="n">' + esc(f[0]) + "</div><span>" + esc(f[1]) + "</span></div>"; }).join("");
  return (P.intro ? '<div class="card"><p class="sub" style="margin:0">' + esc(P.intro) + "</p></div>" : "") +
    (facts ? '<div class="grid tiles">' + facts + "</div>" : "") +
    '<div class="card"><h3>' + esc(P.title || "Your patient journey") + '</h3><ol class="prl">' + rows + "</ol>" +
    (P.source ? '<p class="sub" style="margin-top:10px">' + esc(P.source) + "</p>" : "") + "</div>" +
    (P.questions && P.questions.length ? '<div class="card"><h3>To confirm with you</h3><ul class="prq">' + P.questions.map(function (q) { return "<li>" + esc(q) + "</li>"; }).join("") + "</ul></div>" : "");
}

VP.component({
  id: "process", order: 1, staff: true, name: "Your process", product: "Slot IQ", icon: "list", title: P.heading || "Your process, step by step",
  blurb: P.blurb || "How a visit runs today, and what Slot IQ changes at each step.",
  render: render
});
})(window.VP);
