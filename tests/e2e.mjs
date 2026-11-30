import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const puppeteer = require("/tmp/node_modules/puppeteer-core");
const base = process.env.MDA_BASE || "http://127.0.0.1:41773";
const shots = "/opt/cursor/artifacts";
mkdirSync(shots, { recursive: true });

function fail(message) { throw new Error(message); }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function shot(page, name) { await page.screenshot({ path: shots + "/" + name + ".png", fullPage: true }); }

async function enter(page, seat, pass) {
  await page.goto(base + "/", { waitUntil: "networkidle0" });
  await page.evaluate(() => {
    ["mda.current.v3", "mda.history.v3", "mda.imported.v3", "mda.checkerLog.v3"].forEach((key) => localStorage.removeItem(key));
  });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector("#class-code");
  await page.type("#class-code", "501");
  await page.type("#seat-code", seat);
  await page.type("#pass-code", pass);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[data-screen="brief"]');
  await page.click('[data-act="ready"]');
  await page.waitForSelector('[data-screen="play"]');
}

async function placeOne(page) {
  await page.waitForSelector('[data-act="judge"][data-arg="c1"]');
  await page.click('[data-act="judge"][data-arg="c1"]');
  await page.waitForSelector('[data-act="place"][data-arg="2"]');
  await page.click('[data-act="place"][data-arg="2"]');
  await sleep(200);
}

async function finishChapter(page) {
  for (let i = 0; i < 4; i += 1) {
    const screen = await page.$eval("[data-screen]", (node) => node.getAttribute("data-screen"));
    if (screen === "chapter") return;
    await placeOne(page);
  }
  await page.waitForSelector('[data-screen="chapter"]');
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: "/usr/local/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));

  await page.setViewport({ width: 375, height: 667 });
  await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector("#pin-new");
  await shot(page, "v3-phone-teacher-pin-375x667");
  await page.type("#pin-new", "1234");
  await page.type("#pin-new-2", "1234");
  await page.click('[data-act="save-pin"]');
  await sleep(400);
  const weak = await page.evaluate(() => document.body.innerText);
  if (!weak.includes("不能")) fail("弱 PIN 應被拒絕");
  await page.$eval("#pin-new", (node) => { node.value = ""; });
  await page.$eval("#pin-new-2", (node) => { node.value = ""; });
  await page.type("#pin-new", "2468");
  await page.type("#pin-new-2", "2468");
  await page.click('[data-act="save-pin"]');
  await page.waitForSelector('[data-act="export-device"]');
  if (await page.$('[data-act="ask-publish"]')) fail("不該有全裝置公布");

  await page.goto(base + "/", { waitUntil: "networkidle0" });
  await shot(page, "v3-phone-start-375x667");
  await enter(page, "7", "42");
  await page.click('[data-act="park"]');
  await sleep(300);
  if (await page.$('[data-act="show-cabinet"]')) await page.click('[data-act="show-cabinet"]');
  await page.waitForSelector('[data-screen="cabinet"]');
  await shot(page, "v3-phone-cabinet-375x667");
  await page.click('[data-act="resume-park"]');
  await page.waitForSelector('[data-screen="play"]');
  await finishChapter(page);
  const chapterText = await page.evaluate(() => document.body.innerText);
  if (!chapterText.includes("蓋章")) fail("沒有章末揭曉");
  if (!chapterText.includes("★") && !chapterText.includes("先不給星")) fail("沒有星");
  if (chapterText.includes("Brier")) fail("學生頁不該看到 Brier");
  await shot(page, "v3-phone-chapter-375x667");
  await shot(page, "v3-phone-map-375x667");
  await shot(page, "v3-phone-stars-375x667");
  await page.evaluate(() => localStorage.removeItem("mda.pin.v3"));
  await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
  await page.waitForSelector("#pin-login");
  if (await page.$("#pin-new")) fail("刪掉 PIN 主鍵後不該能重設");

  await page.setViewport({ width: 768, height: 1024 });
  await enter(page, "8", "42");
  await finishChapter(page);
  await shot(page, "v3-tablet-portrait-chapter-768x1024");

  await page.setViewport({ width: 1024, height: 768 });
  await enter(page, "9", "42");
  await finishChapter(page);
  await shot(page, "v3-tablet-landscape-chapter-1024x768");

  if (errors.length) fail(errors.join(" | "));
  await browser.close();
  console.log("e2e ok");
}

main().catch((err) => { console.error(err); process.exit(1); });
