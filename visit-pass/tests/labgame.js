/* Browser test for the Lab day game (visit-pass/lab/).
     node visit-pass/tests/labgame.js   (needs playwright)
   Plays a whole morning with a simple greedy player and checks the score card. */
const { chromium } = require("playwright");
const path = require("path");
const URL = "file://" + path.resolve(__dirname, "..", "lab", "index.html");
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const click = (p, sel) => p.$eval(sel, e => e.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const shown = (p, sel) => p.$eval(sel, e => !e.hidden && getComputedStyle(e).display !== "none");

(async () => {
  const browser = await chromium.launch();
  const errs = [];
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  p.on("pageerror", e => errs.push(e.message));
  await p.goto(URL);
  await p.waitForSelector("#ov .card");
  ok(/Run the lab/.test(await p.textContent("#ov")), "intro card explains the game");
  ok(/fictional|synthetic/i.test(await p.textContent("body")), "page says patients are fictional");
  await click(p, "#ov [data-start]");
  ok(!(await shown(p, "#ov")), "intro closes on Start");

  // let patients arrive, then open a person's menu
  await p.evaluate(() => { SlotIQLab.U.playing = false; SlotIQLab.tick(15); SlotIQLab.draw(); });
  ok((await p.$$(".pp.need")).length > 0, "someone shows a green diamond");
  await click(p, ".pp.need");
  ok(await shown(p, "#menu"), "clicking a person opens their menu");
  const opts = await p.$$eval("#menu button.opt:not([disabled])", bs => bs.map(b => b.querySelector("b").textContent));
  ok(opts.length >= 1 && opts.length <= 4, "menu offers a few big actions: " + opts.join(" | "));
  await click(p, "#menu button.opt:not([disabled])");
  await p.keyboard.press("Escape");
  ok(!(await shown(p, "#menu")), "Escape closes the menu");

  await click(p, '[data-bay="L3"]');
  ok(await p.evaluate(() => SlotIQLab.state.stations.L3.open), "clicking Chair 3 opens it");

  // greedy player: always take the first option until the day ends
  const res = await p.evaluate(() => {
    const L = SlotIQLab;
    for (let i = 0; i < 2000 && !L.U.end; i++) {
      const S = L.state;
      Object.keys(S.appts).forEach(id => { const o = L.options(L.state.appts[id]).filter(x => !x.disabled)[0]; if (o) o.go(); });
      L.tick(1);
    }
    L.draw();
    return { end: L.U.end, served: Object.values(L.state.appts).filter(a => a.status === "completed").length };
  });
  ok(res.end, "the day ends once everyone is served");
  ok(res.served === 21, "all 21 patients served (" + res.served + ")");
  ok(await p.$(".stars"), "score card shows stars");
  ok(/patients served/i.test(await p.textContent("#ov")), "score card shows patients served");

  const m = await browser.newPage({ viewport: { width: 390, height: 844 } });
  m.on("pageerror", e => errs.push(e.message));
  await m.goto(URL);
  ok(await m.evaluate(() => document.documentElement.scrollWidth) <= 390, "no horizontal scroll at 390px");
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join("; ") : ""));
  await browser.close();
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})();
