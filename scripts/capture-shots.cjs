// Screenshots every live site into data/shots. Run: npm run shots, or add -- --missing for new ones only.
const { chromium } = require("playwright"), path = require("path"), g = require("../data/graph.json"), fs = require("fs");
const file = n => path.join(__dirname, "../data/shots", n.id.replace("/", "__") + ".jpg"), missing = process.argv.includes("--missing");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  await Promise.all(g.nodes.filter(n => n.live && !(missing && fs.existsSync(file(n)))).map(async n => {
    const p = await b.newPage({ viewport: { width: 1200, height: 750 } });
    try {
      const r = await p.goto(n.live, { waitUntil: "load", timeout: 20000 });
      if (!r.ok()) throw new Error(r.status());
      await p.waitForTimeout(3000);
      await p.screenshot({ path: file(n), type: "jpeg", quality: 72 });
    } catch (e) { console.log("kept old image:", n.id, e.message.split("\n")[0]); }
    await p.close();
  }));
  await b.close();
})();
