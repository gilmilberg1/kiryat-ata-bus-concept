// Screenshots of the app at phone / wide / phone-landscape sizes, plus console errors.
// Usage: node tools/screens.js <url> <out-dir>
//   e.g. python3 -m http.server 8765  (in the repo)  then  node tools/screens.js http://localhost:8765/ /tmp/shots
// Needs Playwright with Chromium (require('playwright')).
const { chromium } = require("playwright");
const [url = "http://localhost:8765/", out = "."] = process.argv.slice(2);

(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [["phone", { width: 390, height: 844 }], ["wide", { width: 1280, height: 800 }], ["land", { width: 844, height: 390 }]]) {
    const ctx = await b.newContext({ viewport: vp, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
    // Example saved state: lines 21/22/26, my stop on line 21 outbound. Remove to see a first-time user.
    await ctx.addInitScript(() => {
      if (localStorage.getItem("ka.lines")) return;
      localStorage.setItem("ka.lines", JSON.stringify(["21", "22", "26"]));
      localStorage.setItem("ka.primary", '"21"');
      localStorage.setItem("ka.dir", '"to"');
      localStorage.setItem("ka.mine", JSON.stringify({ "21|to": 42513 }));
    });
    const p = await ctx.newPage();
    const errs = [];
    p.on("pageerror", e => errs.push(e.message));
    p.on("console", m => m.type() === "error" && errs.push(m.text()));
    await p.goto(url);
    await p.waitForTimeout(5000);
    await p.screenshot({ path: `${out}/${name}-splash.png` });
    await p.click(".sp-go").catch(() => {});
    await p.waitForTimeout(4000);
    await p.screenshot({ path: `${out}/${name}.png` });
    // The RTL text plugin error from unpkg is harmless (Hebrew map labels still render).
    console.log(name, "errors:", errs.filter(e => !/RTL Text Plugin/.test(e)));
    await ctx.close();
  }
  await b.close();
})();
