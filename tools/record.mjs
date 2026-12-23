// Records a captioned walkthrough to docs/demo.mp4: node tools/record.mjs
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { serve } from "./serve.mjs";

const server = await serve(8091);
const browser = await chromium.launch();
const size = { width: 1280, height: 720 };
const dir = mkdtempSync(`${tmpdir()}/golf-`);
const context = await browser.newContext({ viewport: size, recordVideo: { dir, size } });
const page = await context.newPage();
const wait = (seconds) => page.waitForTimeout(seconds * 1000);
const say = (text, seconds = 4) => page.evaluate((text) => {
  let box = document.querySelector("#caption");
  if (!box) {
    box = Object.assign(document.createElement("div"), { id: "caption" });
    box.style.cssText = "position:fixed;left:50%;bottom:20px;transform:translateX(-50%);width:max-content;max-width:88%;z-index:9;background:#10291f;color:#fff;padding:12px 22px;border-radius:10px;font:600 22px/1.4 Familjen,sans-serif;text-align:center;box-shadow:0 4px 20px #0006";
    document.body.append(box);
  }
  box.textContent = text;
}, text).then(() => wait(seconds));
const see = (selector, offset = 0) => page.evaluate(([selector, offset]) => window.scrollTo({ top: document.querySelector(selector).getBoundingClientRect().top + scrollY - offset, behavior: "smooth" }), [selector, offset]).then(() => wait(1));
const shoot = async (sql) => {
  await see("nav", 6);
  await page.fill("#sql", "");
  await page.locator("#sql").pressSequentially(sql, { delay: 35 });
  await wait(0.5);
  await page.click("#shot button");
  await wait(1.5);
};
const hole = (number) => page.locator("#card button").nth(number - 1).click().then(() => wait(1));

await page.goto("http://127.0.0.1:8091/");
await page.waitForSelector("#game:not([hidden])");
await say("Database courses explain indexes. It is hard to feel what one does.", 4);
await say("Index Golf: nine slow queries on a real SQLite database, running in this tab.", 4);
await say("This one reads all 60,000 loans to find one person's. Each dot is work.", 5);
await say("Write an index. Every step SQLite takes is a stroke.", 1);
await shoot("CREATE INDEX a ON loans(member_id)");
await say("From 180,039 strokes to 64.", 4);
await see("#lesson", 300);
await say("The real query plan, in plain words, then why it worked.", 5);
await hole(6);
await say("Hole 6: sign-in lowercases every email. The obvious index does nothing.", 4);
await shoot("CREATE INDEX a ON members(email)");
await say("The score does not move. You find out by trying.", 4);
await shoot("CREATE INDEX a ON members(lower(email))");
await say("Index the expression the query uses, and it is solved.", 4);
await hole(7);
await say("Some holes limit the disk space your index may take.", 3);
await shoot("CREATE INDEX a ON loans(due_on, member_id)");
await say("A full index is refused here.", 4);
await shoot("CREATE INDEX a ON loans(due_on, member_id) WHERE returned_on IS NULL");
await say("A partial index holds only the overdue rows, and fits.", 4);
await see("#range", 10);
await say("The driving range: bring your own tables and query from an assignment.", 3);
await page.click("#range-form button");
await see("#range-form", -120);
await say("Before, after, and the plan. Nothing is uploaded.", 5);
await see("header", 0);
await say("Same count on every computer, so friends can compare scorecards.", 5);
await context.close();
const video = await page.video().path();
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "0.8", "-i", video, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-movflags", "+faststart", "docs/demo.mp4"]);
await browser.close();
server.close();
console.log("docs/demo.mp4 written");
