// Feeds the app a fake live bus that stands still at a stop (via a mocked relay), and prints what the UI shows.
// Use it to test the "standing bus" logic without waiting for a real bus to stop.
// Usage: node tools/mock-standing-bus.js [url]   (default http://localhost:8765/)
// Expected after ~10-20 s: callout "עומד בתחנה <stop> כבר N שנ׳", row "כאן · עומד N שנ׳", rail chip class "standing".
const { chromium } = require("playwright");
const url = process.argv[2] || "http://localhost:8765/";

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
  await ctx.addInitScript(() => {
    localStorage.setItem("ka.mode", '"plan"');
    localStorage.setItem("ka.lines", '["22"]');
    localStorage.setItem("ka.primary", '"22"');
    localStorage.setItem("ka.dir", '"to"');
    if (!localStorage.getItem("ka.mine")) localStorage.setItem("ka.mine", "{}");
  });
  const p = await ctx.newPage();
  await p.goto(url);
  await p.waitForTimeout(1000);
  const info = await p.evaluate(() => {
    const d = window.KA_DATA.lines.find(l => l.id === "22").dirs.to;
    return { ref: d.line_ref, s: d.stops[12], mine: d.stops[20][0] };
  });
  await p.evaluate(c => localStorage.setItem("ka.mine", JSON.stringify({ "22|to": c })), info.mine);
  const iso = ms => new Date(ms + 2 * 3600e3).toISOString().slice(0, 19).replace("T", " ") + "+02:00"; // Israel winter time
  const depMs = Date.now() - info.s[4] * 1000;
  await p.route(/workers\.dev/, route => {
    const now = Date.now();
    route.fulfill({
      contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ at: new Date(now).toISOString(), errors: [], visits: [{
        stop: "x", line: String(info.ref), line_name: "22", dest: "test", trip: "T1", vehicle: "V1",
        departed: iso(Math.round(depMs / 60000) * 60000), eta: iso(now + 600e3), fix: iso(now - 8000), lat: info.s[2], lon: info.s[3],
      }] }),
    });
  });
  await p.reload();
  await p.waitForTimeout(1000);
  await p.click(".sp-go").catch(() => {});
  for (let i = 0; i < 5; i++) {
    await p.waitForTimeout(6000);
    console.log(JSON.stringify(await p.evaluate(() => ({
      callout: (document.querySelector(".veh:not(.minor) .veh-text") || {}).textContent,
      note: (document.querySelector(".live-text") || {}).textContent,
      rows: [...document.querySelectorAll(".tl-row")].map(r => r.querySelector(".tl-name").textContent + ": " + r.querySelector(".tl-eta").textContent).filter(t => /עומד|כאן/.test(t)),
      chipStanding: !!document.querySelector(".tl-bus.standing"),
    }))));
  }
  console.log("fake bus stands at:", info.s[1]);
  await b.close();
})();
