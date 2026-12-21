const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");

async function check() {
  const browser = await chromium.launch({channel:"chrome", headless:true});
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({viewport:{width, height:900}});
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      page.on("request", req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
      await page.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
      const text = selector => page.locator(selector).textContent();
      assert.equal(await text("#score"), "23 / 24 correct");
      await page.locator("#k").press("Home");
      assert.equal(await text("#score"), "24 / 24 correct");
      await page.getByRole("button", {name:"Bell", exact:true}).click();
      await page.click("#play");
      await page.waitForFunction(() => !document.querySelector("#head").hidden);
      await page.click("#play");
      await page.click("form button");
      assert.equal(await text("#size"), "25 examples");
      await page.click("form button");
      assert.match(await text("#notice"), /duplicate/);
      const saved = page.waitForEvent("download");
      await page.click("#save");
      const file = await (await saved).path();
      await page.click("#clear");
      await page.setInputFiles("#json", file);
      await page.waitForFunction(() => document.querySelector("#size").textContent === "25 examples");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      console.log("Local interaction and layout passed at " + width + "px");
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
