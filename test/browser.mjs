// Plays the whole game in Chromium: npm run test:browser
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { serve } from "../tools/serve.mjs";
import { HOLES } from "../site/js/course.js";

const server = await serve(8090);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
page.on("pageerror", (error) => errors.push(error.message));
const began = Date.now();
await page.goto("http://127.0.0.1:8090/");
await page.waitForSelector("#game:not([hidden])", { timeout: 30000 });
console.log("ready in", Date.now() - began, "ms");
await page.screenshot({ path: "shots/desktop-first.png" });

const shoot = async (sql) => {
  await page.fill("#sql", sql);
  await page.click("#shot button");
  await page.waitForTimeout(80);
  return page.evaluate(() => ({ strokes: document.querySelector("#strokes").textContent, score: document.querySelector("#score").textContent, message: document.querySelector("#message").textContent, lesson: !document.querySelector("#lesson").hidden }));
};
assert.match((await shoot("DROP TABLE loans")).message, /Only CREATE INDEX/);
assert.match((await shoot("CREATE INDEX a ON loans(nope)")).message, /SQLite says/);
assert.match((await shoot("CREATE INDEX a ON loans(member_id); CREATE INDEX b ON loans(due_on)")).message, /one index/);
for (let i = 0; i < HOLES.length; i += 1) {
  const result = await shoot(HOLES[i].best.join(";\n"));
  console.log(i + 1, HOLES[i].name, result.strokes, result.score);
  assert.equal(result.message, "");
  assert.match(result.score, /^Birdie/, `hole ${i + 1}`);
  assert.ok(result.lesson);
  if (i === 1) {
    await page.waitForTimeout(900);
    await page.screenshot({ path: "shots/desktop-hole2.png" });
  }
  if (i < HOLES.length - 1) await page.click("#next");
}
assert.match(await page.textContent("#total"), /−9 after 9 holes/);
await page.click("#range-form button");
assert.match(await page.textContent("#range-result"), /strokes without your index/);
await page.fill("#range-setup", "CREATE TABLE t(a); WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n) INSERT INTO t SELECT i FROM n;");
const stopped = Date.now();
await page.click("#range-form button");
assert.match(await page.textContent("#range-result"), /too long/);
console.log("runaway stopped in", Date.now() - stopped, "ms");

await page.setViewportSize({ width: 390, height: 844 });
await page.reload();
await page.waitForSelector("#game:not([hidden])");
await page.waitForTimeout(400);
await page.screenshot({ path: "shots/phone.png" });
assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390, "no sideways scroll on a phone");
assert.match(await page.textContent("#total"), /after 9 holes/, "scorecard survives a reload");
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("browser test passed");
