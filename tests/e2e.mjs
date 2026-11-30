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

async function setField(page, id, value) {
  await page.$eval(id, (node, next) => { node.value = next; }, value);
}

async function enter(page, seat, pass) {
  await page.goto(base + "/", { waitUntil: "networkidle0" });
  await page.evaluate(() => {
    ["mda.current.v3", "mda.history.v3"].forEach((key) => localStorage.removeItem(key));
  });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector("#class-code");
  await setField(page, "#class-code", "501");
  await setField(page, "#seat-code", seat);
  await setField(page, "#pass-code", pass);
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
  await sleep(150);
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
  await page.type("#pin-new", "111111");
  await page.type("#pin-new-2", "111111");
  await page.click('[data-act="save-pin"]');
  await sleep(300);
  if (!(await page.evaluate(() => document.body.innerText)).includes("不能")) fail("弱 PIN 應被拒絕");
  await setField(page, "#pin-new", "");
  await setField(page, "#pin-new-2", "");
  await page.type("#pin-new", "258036");
  await page.type("#pin-new-2", "258036");
  await page.click('[data-act="save-pin"]');
  await page.waitForSelector('[data-act="add-seat"]');
  await setField(page, "#roster-class", "501");
  for (const seat of ["7", "8", "9"]) {
    await setField(page, "#roster-seat", seat);
    await page.click('[data-act="add-seat"]');
    await sleep(150);
  }
  const codes = {};
  for (const seat of ["7", "8", "9"]) {
    await page.click('[data-act="issue-code"][data-arg="' + seat + '"]');
    await sleep(200);
    codes[seat] = await page.$eval('[data-seat="' + seat + '"]', (node) => node.getAttribute("data-code"));
    if (!/^\d{2}$/.test(codes[seat] || "")) fail("座號 " + seat + " 沒有老師發的小暗號");
  }
  await page.click('[data-act="start-period"]');
  await page.waitForFunction(() => document.body.innerText.includes("這一節進行中"));
  await shot(page, "v31-phone-codes-375x667");
  await shot(page, "v3-phone-roster-session-375x667");

  await page.goto(base + "/", { waitUntil: "networkidle0" });
  await setField(page, "#class-code", "501");
  await setField(page, "#seat-code", "99");
  await setField(page, "#pass-code", codes["7"]);
  await page.click('button[type="submit"]');
  await sleep(300);
  if (!(await page.evaluate(() => document.body.innerText)).includes("不在老師的名單")) fail("名單外的座號應被拒絕");

  await enter(page, "7", codes["7"]);
  await page.click('[data-act="park"]');
  await page.click('[data-act="park"]');
  await page.click('[data-act="park"]');
  await page.waitForSelector('[data-screen="cabinet"]');
  const cabinet = await page.evaluate(() => document.body.innerText);
  if (cabinet.includes("3 / 3") || cabinet.includes("最多放 3")) fail("待查櫃不該再有 3 則上限");
  await shot(page, "v3-phone-cabinet-375x667");
  await page.click('[data-act="end-chapter"]');
  await page.waitForSelector('[data-screen="chapter"]');
  const chapterText = await page.evaluate(() => document.body.innerText);
  if (!chapterText.includes("先壓著")) fail("未處理的稿應算先壓著");
  if (chapterText.includes("Brier")) fail("學生頁不該看到 Brier");
  await shot(page, "v3-phone-chapter-375x667");
  await shot(page, "v3-phone-map-375x667");
  await shot(page, "v3-phone-stars-375x667");

  await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
  await page.waitForSelector("#pin-login");
  await page.type("#pin-login", "258036");
  await page.click('[data-act="unlock"]');
  await page.waitForSelector('[data-act="end-period"]');
  await page.click('[data-act="end-period"]');
  await page.waitForFunction(() => document.body.innerText.includes("這一節已結束"));
  await page.goto(base + "/", { waitUntil: "networkidle0" });
  await setField(page, "#class-code", "501");
  await setField(page, "#seat-code", "7");
  await setField(page, "#pass-code", codes["7"]);
  await page.click('button[type="submit"]');
  await sleep(300);
  const endedText = await page.evaluate(() => document.body.innerText);
  if (!endedText.includes("大揭曉") && !endedText.includes("已經結束")) fail("結束後不該能繼續作答");
  if (endedText.includes("開始看稿")) fail("結束後不該回到作答");

  await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
  await page.waitForSelector("#pin-login");
  await page.type("#pin-login", "258036");
  await page.click('[data-act="unlock"]');
  await page.waitForSelector('[data-act="start-period"]');
  await page.click('[data-act="start-period"]');
  await page.waitForFunction(() => document.body.innerText.includes("這一節進行中"));

  await page.setViewport({ width: 768, height: 1024 });
  await enter(page, "8", codes["8"]);
  await finishChapter(page);
  await shot(page, "v3-tablet-portrait-chapter-768x1024");

  await page.setViewport({ width: 1024, height: 768 });
  await enter(page, "9", codes["9"]);
  await finishChapter(page);
  await shot(page, "v3-tablet-landscape-chapter-1024x768");

  if (errors.length) fail(errors.join(" | "));
  await browser.close();
  console.log("e2e ok");
}

main().catch((err) => { console.error(err); process.exit(1); });
