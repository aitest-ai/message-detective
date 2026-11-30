import { createRequire } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const puppeteer = require("/tmp/node_modules/puppeteer-core");
const base = process.env.MDA_BASE || "http://127.0.0.1:41773";
const shots = "/opt/cursor/artifacts";
mkdirSync(shots, { recursive: true });
const TRUTH = Object.fromEntries(JSON.parse(readFileSync("/tmp/decoded.json", "utf8")).map((row) => [row.id, row.truth]));
const browser = await puppeteer.launch({
  executablePath: "/usr/local/bin/google-chrome",
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"]
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const R = {};
function fail(message) { throw new Error(message); }

async function shot(page, name) {
  await page.screenshot({ path: shots + "/" + name + ".png", fullPage: true });
  R.shots = (R.shots || []).concat([name + ".png"]);
}
async function body(page) { return page.evaluate(() => document.body.innerText); }
async function setField(page, id, value) {
  await page.$eval(id, (node, next) => { node.value = next; }, value);
}
async function enter(page, cls, seat, pass) {
  await page.goto(base + "/", { waitUntil: "networkidle0" });
  await page.waitForSelector("#class-code");
  await setField(page, "#class-code", cls);
  await setField(page, "#seat-code", seat);
  await setField(page, "#pass-code", pass);
  await page.click('button[type="submit"]');
  await sleep(400);
  return page.$eval("[data-screen]", (node) => node.getAttribute("data-screen")).catch(() => "none");
}

const page = await browser.newPage();
await page.setViewport({ width: 375, height: 667 });
await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "networkidle0" });
await page.waitForSelector("#pin-new");
const weak = ["2580", "1212", "123123", "112233", "147258", "121212", "123456"];
R.weak = {};
for (const pin of weak) {
  await setField(page, "#pin-new", pin);
  await setField(page, "#pin-new-2", pin);
  await page.click('[data-act="save-pin"]');
  await sleep(200);
  R.weak[pin] = (await page.$('[data-act="add-seat"]')) ? "接受" : "拒絕";
  if (R.weak[pin] !== "拒絕") fail("弱 PIN 被接受 " + pin);
}
await setField(page, "#pin-new", "258036");
await setField(page, "#pin-new-2", "258036");
await page.click('[data-act="save-pin"]');
await page.waitForSelector('[data-act="add-seat"]');
await setField(page, "#roster-class", "601");
for (const seat of ["1", "2", "99"]) {
  await setField(page, "#roster-seat", seat);
  await page.click('[data-act="add-seat"]');
  await sleep(100);
}
await page.click('[data-act="start-period"]');
await page.waitForFunction(() => document.body.innerText.includes("這一節進行中"));

R.unlisted = await enter(page, "601", "777", "00");
R.unlistedText = await body(page);
if (!R.unlistedText.includes("不在老師的名單")) fail("601/777 應被拒絕");
await shot(page, "sec-phone-roster-reject-375x667");
R.class9999 = await enter(page, "9999", "1", "00");
if (!(await body(page)).includes("不在老師的名單")) fail("9999/1 應被拒絕");

R.holdEnter = await enter(page, "601", "99", "11");
if (R.holdEnter !== "brief") fail("名單內座號應能進入");
await page.click('[data-act="ready"]');
await page.waitForSelector('[data-act="judge"][data-arg="c3"]');
if (!(await page.$('[data-act="handoff"]'))) fail("作答中應有交給下一位");
for (let i = 0; i < 3; i += 1) {
  await page.click('[data-act="judge"][data-arg="c3"]');
  await sleep(200);
}
await page.waitForSelector('[data-screen="chapter"]');
const chapter = await body(page);
if (!chapter.includes("先壓著")) fail("先壓著應留在章末");
if (chapter.includes("站得住") || chapter.includes("站不住")) fail("先壓著不該在章末揭曉");
const stored = await page.evaluate(() => localStorage.getItem("mda.history.v3") + localStorage.getItem("mda.current.v3"));
R.plainTruth = (stored.match(/"truth":/g) || []).length;
if (R.plainTruth !== 0) fail("localStorage 不該有明文 truth");
await shot(page, "sec-phone-held-375x667");

await page.reload({ waitUntil: "networkidle0" });
R.afterReload = await page.$eval("[data-screen]", (node) => node.getAttribute("data-screen"));
if (R.afterReload !== "start") fail("重新整理不該直接接手");

R.victim = await enter(page, "601", "2", "73");
await page.click('[data-act="ready"]');
await page.waitForSelector('[data-act="open-clue"][data-arg="source"]');
const before = await body(page);
await page.evaluate(() => {
  const button = document.querySelector('[data-act="open-clue"][data-arg="source"]');
  button.click();
  button.click();
});
await sleep(400);
const after = await body(page);
const beforeLeft = Number((before.match(/還能查 (\d+)/) || [])[1]);
const afterLeft = Number((after.match(/還能查 (\d+)/) || [])[1]);
R.stamina = { beforeLeft, afterLeft };
if (beforeLeft - afterLeft !== 1) fail("連點不該扣兩次，" + beforeLeft + "→" + afterLeft);
for (const clue of ["date", "other_media", "image_search"]) {
  await page.click('[data-act="open-clue"][data-arg="' + clue + '"]');
  await sleep(150);
}
await page.click('[data-act="judge"][data-arg="c3"]');
await sleep(300);
R.clueCount = await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem("mda.current.v3"));
  const record = (raw.records || []).slice(-1)[0];
  return record ? record.clues.length : 0;
});
if (R.clueCount !== 4) fail("紀錄應留下 4 條線索，實際 " + R.clueCount);

await page.goto(base + "/", { waitUntil: "networkidle0" });
let locked = false;
for (let n = 0; n < 5; n += 1) {
  await setField(page, "#class-code", "601");
  await setField(page, "#seat-code", "2");
  await setField(page, "#pass-code", "00");
  await page.click('button[type="submit"]');
  await sleep(250);
  if ((await body(page)).includes("已鎖住")) locked = true;
}
if (!locked) fail("錯 5 次應鎖住");
await shot(page, "sec-phone-passlock-375x667");
await setField(page, "#pass-code", "73");
await page.click('button[type="submit"]');
await sleep(300);
if ((await page.$eval("[data-screen]", (node) => node.getAttribute("data-screen"))) !== "start") fail("鎖住後正確暗號也不能進");

await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
await page.waitForSelector("#pin-login");
await setField(page, "#pin-login", "000000");
await page.click('[data-act="unlock"]');
await sleep(200);
await page.evaluate(async () => {
  const box = JSON.parse(localStorage.getItem("mda.pin.v3"));
  let chain = box.chain || [];
  while (chain.length < 4) chain = await MDAPin.extendChain(chain, box.salt, Date.now());
  for (const key of ["mda.pin.v3", "mda.pinb.v3"]) {
    const copy = JSON.parse(localStorage.getItem(key));
    copy.chain = chain;
    copy.fails = 0;
    copy.lockedUntil = 0;
    localStorage.setItem(key, JSON.stringify(copy));
  }
});
await page.reload({ waitUntil: "networkidle0" });
await setField(page, "#pin-login", "258036");
await page.click('[data-act="unlock"]');
await sleep(400);
R.pinResetBlocked = (await body(page)).includes("請等");
if (!R.pinResetBlocked) fail("把 fails 改成 0 不該立刻進入");
await sleep(6000);
const mid = await body(page);
await setField(page, "#pin-login", "258036");
await page.click('[data-act="unlock"]');
await sleep(800);
const afterPin = await body(page);
if (!afterPin.includes("加入座號")) {
  fail("PIN 延遲結束後應進入。畫面：" + afterPin.slice(0, 180).replace(/\s+/g, " ") + " 先前：" + mid.slice(0, 80).replace(/\s+/g, " "));
}
await setField(page, "#roster-class", "601");
await page.click('[data-act="add-seat"]');
await sleep(200);
await page.evaluate(() => {
  const button = [...document.querySelectorAll('[data-act="unlock-pass"]')].find((node) => node.getAttribute("data-arg") === "2");
  button.click();
});
await sleep(300);
R.afterTeacherUnlock = await enter(page, "601", "2", "73");
if (!["brief", "play", "chapter"].includes(R.afterTeacherUnlock)) fail("老師解開後應能用原暗號進來");

await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
await page.waitForSelector("#pin-login");
await setField(page, "#pin-login", "258036");
await page.click('[data-act="unlock"]');
await page.waitForSelector('[data-act="end-period"]');
await setField(page, "#roster-class", "601");
await page.click('[data-act="end-period"]');
await page.click('[data-act="class-finale"]');
await page.waitForSelector("#class-finale");
const finale = await body(page);
if (!finale.includes("大揭曉")) fail("結束後應有全班大揭曉");
const stillPlain = await page.evaluate(() => JSON.stringify(localStorage).includes('"truth":'));
if (stillPlain) fail("大揭曉不該把 truth 寫進 localStorage");
await page.setViewport({ width: 768, height: 1024 });
await shot(page, "sec-tablet-portrait-finale-768x1024");

await page.setViewport({ width: 375, height: 667 });
R.finaleStudent = await enter(page, "601", "99", "11");
if (R.finaleStudent !== "finale") fail("學生在結束後應看到自己的大揭曉");
const studentFinale = await body(page);
const known = JSON.parse(readFileSync("/tmp/decoded.json", "utf8"));
R.decodedCount = known.length;
R.studentFinaleHasTruthWord = studentFinale.includes("truth");
if ((await page.evaluate(() => JSON.stringify(localStorage))).includes('"truth":')) fail("學生大揭曉後 storage 仍不該有 truth");
await shot(page, "sec-phone-finale-375x667");

await page.setViewport({ width: 1024, height: 768 });
await enter(page, "601", "1", "37").catch(() => {});
await shot(page, "sec-tablet-landscape-start-1024x768");

const ids = {};
for (const seat of ["1", "2"]) {
  const fresh = await browser.newPage();
  await fresh.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
  await fresh.close();
}
R.truthFileIds = Object.keys(TRUTH).length;
R.note = "12 則題庫時各座號集合相同；24 則路徑由 dealSeat 抽不同子集，見 unit。";
console.log(JSON.stringify(R, null, 1));
await browser.close();
