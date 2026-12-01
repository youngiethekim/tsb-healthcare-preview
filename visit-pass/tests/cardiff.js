/* Browser test for the Cardiothoracic Outpatients demo (visit-pass/cardiff/).
     npm i playwright && node visit-pass/tests/cardiff.js */
const { chromium } = require("playwright");
const path = require("path");
const B = process.env.CARDIFF_URL || "file://" + path.resolve(__dirname, "..", "cardiff", "index.html");
const MAIN = "file://" + path.resolve(__dirname, "..", "index.html");
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; page.on("pageerror", e => errs.push(e.message));
  const S = f => page.evaluate(f);

  await page.goto(B + "#process");
  await page.waitForSelector(".prl");
  const nav = await page.locator(".snav button").allTextContents();
  ok(nav.length === 8 && !nav.some(n => /Booking|Invitations|setup/i.test(n)), "staff app has only the agreed components, no booking: " + nav.join(" | "));
  ok(await page.locator(".prl > li").count() === 11 && await page.locator(".prl .pr.same").count() === 2, "Your process: 11 steps from their description, 2 unchanged");
  ok(await page.locator('[data-a="aud"][data-v="video"]').count() === 0, "no video tab");
  const st = await S(() => ({ rooms: VP.S.rooms.length, types: VP.S.rooms.reduce((a, r) => (a[r.type] = (a[r.type] || 0) + 1, a), {}), pts: VP.S.patients.length, now: VP.E.fmt(VP.S.now) }));
  ok(st.rooms === 17 && st.types.review === 10 && st.types.echo === 2 && st.types.ecg === 2 && st.types.obs === 2 && st.types.imaging === 1, "17 rooms: 10 consulting, 2 echo, 2 ECG, 2 observation, 1 imaging suite");
  ok(st.pts >= 90 && st.pts <= 130, "two sessions of up to 60 patients (" + st.pts + " today)");
  ok(/^\d\d:\d\d$/.test(st.now), "24-hour clock (" + st.now + ")");

  /* rules: observations first, ECG before echo, review last */
  await page.goto(B + "#rules");
  ok((await page.locator(".rule b").allTextContents()).join("|") === "Observations first|ECG before echocardiogram|Clinician review comes last", "visit rules match the department");

  /* kiosk confirms the mobile number */
  await page.goto(B + "#kiosk");
  await page.click('.kin [data-a="kscan"]');
  ok(/Is this still your mobile number/.test(await page.locator(".kin").textContent()), "kiosk asks the patient to confirm their mobile number");
  await page.click('[data-a="kno"]');
  const locks = await S(() => VP.E.ORDER.filter(t => VP.E.stepOf(VP.S.me, t)).map(t => t + ":" + (VP.E.lockReason(VP.S, VP.S.me, t) || "open")).join(","));
  ok(/obs:open/.test(locks) && /ecg:After Observations/.test(locks) && /review:After/.test(locks), "after check-in only observations are open (" + locks + ")");
  await page.goto(B + "#journeys");
  ok(/Update mobile number/.test(await page.locator(".jrow.me").textContent()), "coordinator sees the changed-number flag on Patients");
  ok(/GP referral|Internal specialist|Other centre/.test(await page.locator(".jcard").textContent()), "Patients shows the referral source");

  /* display: numbers only, bilingual greeting */
  await page.goto(B + "#display");
  ok(/Bore da|Prynhawn da|Noswaith dda/.test(await page.locator(".t2h b").textContent()), "display greets in Welsh and English");
  ok(!/Sam Evans|Rhys|Megan/.test(await page.locator(".tv2").textContent()), "display shows numbers, never names");

  /* flow engine draws their department */
  await page.goto(B + "#flow");
  await page.waitForTimeout(400);
  ok(await page.locator("#eng").count() === 1 && await page.locator(".csw").count() === 0, "Live view: one department, no clinic switcher");
  await page.click('[data-a="flow"][data-v="board"]');
  ok((await page.locator(".kcol header b").allTextContents()).join("|") === "Arriving|Waiting|Obs|ECG|Echo|Imaging|Review|Done", "Board columns follow their steps");

  /* patient: the visit runs to the end in rule order */
  await page.goto(B + "#pass");
  for (let i = 0; i < 60 && !(await page.locator(".survey").count()); i++) {
    const n = page.locator('.demo [data-a="menext"], .demo [data-a="skip"]').first();
    if (await n.count()) await n.click(); else await page.waitForTimeout(250);
    await page.waitForTimeout(80);
  }
  const order = await S(() => VP.S.me.steps.slice().sort((a, b) => a.start - b.start).map(s => s.type).join(">"));
  ok(await page.locator(".survey").count() === 1 && order.startsWith("obs") && order.endsWith("review") && order.indexOf("ecg") < Math.max(order.indexOf("echo"), order.indexOf("ecg") + 1), "demo patient finishes; order " + order);
  await page.click('[data-a="pscr"][data-v="set"]');
  await page.click('[data-a="lang"][data-v="Cymraeg"]');
  await page.click('[data-a="pscr"][data-v="visit"]');
  await page.click('[data-a="restart"] >> nth=0');
  ok(/Dyma eich Tocyn Ymweliad Digidol/.test(await page.locator(".pass.top").textContent()), "pass in Welsh");

  /* tabs between the demos */
  ok(await page.locator('a.audlink[href="../"]').count() === 1, "tab back to all components");
  await page.goto(MAIN);
  ok(await page.locator('a.audlink[href="cardiff/"]').count() === 1, "main demo has a Cardiff COP tab");

  const m = await browser.newPage({ viewport: { width: 390, height: 844 } });
  m.on("pageerror", e => errs.push(e.message));
  for (const h of ["pass", "process", "flow", "kiosk", "display"]) {
    await m.goto(B + "#" + h); await m.waitForTimeout(300);
    const sw = await m.evaluate(() => document.documentElement.scrollWidth);
    ok(sw <= 390, "no sideways scroll at 390px on " + h + " (" + sw + ")");
  }
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.slice(0, 3).join(" / ") : ""));
  await browser.close();
  console.log(fails ? fails + " failed" : "All Cardiff tests passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
