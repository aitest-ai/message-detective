import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { mkdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const puppeteer = require("/tmp/node_modules/puppeteer-core");
const base = process.env.MDA_BASE || "http://127.0.0.1:41773";
const shots = "/opt/cursor/artifacts";
mkdirSync(shots, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: "/usr/local/bin/google-chrome",
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"]
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function fail(message) { throw new Error(message); }
async function body(page) { return page.evaluate(() => document.body.innerText); }
async function setField(page, id, value) {
  await page.$eval(id, (node, next) => { node.value = next; }, value);
}
async function shot(page, name) {
  await page.screenshot({ path: shots + "/" + name + ".png", fullPage: true });
}

const ignore = readFileSync(".vercelignore", "utf8");
for (const line of ["README.md", "build/", "vercel.json", "tests", "tools", "docs"]) {
  if (!ignore.includes(line.replace(/\/$/, "")) && !ignore.includes(line)) fail(".vercelignore 缺少 " + line);
}

const page = await browser.newPage();
await page.setViewport({ width: 375, height: 667 });
await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "networkidle0" });
for (const pin of ["111222", "000001", "246810", "130520", "202611", "20150520", "1150520"]) {
  await setField(page, "#pin-new", pin);
  await setField(page, "#pin-new-2", pin);
  await page.click('[data-act="save-pin"]');
  await sleep(150);
  if (await page.$('[data-act="add-seat"]')) fail("弱 PIN 被接受 " + pin);
}
await setField(page, "#pin-new", "258036");
await setField(page, "#pin-new-2", "258036");
await page.click('[data-act="save-pin"]');
await page.waitForSelector('[data-act="add-seat"]');
await setField(page, "#roster-class", "601");
for (const seat of ["1", "5"]) {
  await setField(page, "#roster-seat", seat);
  await page.click('[data-act="add-seat"]');
  await sleep(120);
}
await page.click('[data-act="issue-code"][data-arg="5"]');
await sleep(200);
const code5 = await page.$eval('[data-seat="5"]', (node) => node.getAttribute("data-code"));
if (!/^\d{2}$/.test(code5 || "")) fail("沒有發到座號 5");
if ((await page.$eval('[data-seat="1"]', (node) => node.getAttribute("data-code"))) !== "") fail("座號 1 不該先有暗號");
await page.click('[data-act="start-period"]');
await page.waitForFunction(() => document.body.innerText.includes("台北時間"));
await shot(page, "v31-phone-issued-codes-375x667");

await page.goto(base + "/", { waitUntil: "networkidle0" });
await setField(page, "#class-code", "601");
await setField(page, "#seat-code", "1");
await setField(page, "#pass-code", "11");
await page.click('button[type="submit"]');
await sleep(300);
if (!(await body(page)).includes("還沒發")) fail("沒發暗號的座號不該進入");
await shot(page, "v31-phone-no-code-375x667");

await setField(page, "#seat-code", "5");
await setField(page, "#pass-code", code5 === "11" ? "12" : "11");
await page.click('button[type="submit"]');
await sleep(300);
if ((await page.$eval("[data-screen]", (node) => node.getAttribute("data-screen"))) !== "start") fail("自己設的暗號不該占座");

await setField(page, "#pass-code", code5);
await page.click('button[type="submit"]');
await page.waitForSelector('[data-screen="brief"]');
await shot(page, "v31-phone-issued-enter-375x667");
await page.click('[data-act="ready"]');
await page.waitForSelector('[data-act="judge"][data-arg="c3"]');
await page.click('[data-act="judge"][data-arg="c3"]');
await sleep(200);

await page.evaluate(() => {
  const map = JSON.parse(localStorage.getItem("mda.periods.v3"));
  map["601"].status = "ended";
  localStorage.setItem("mda.periods.v3", JSON.stringify(map));
});
await page.goto(base + "/", { waitUntil: "networkidle0" });
await setField(page, "#class-code", "601");
await setField(page, "#seat-code", "5");
await setField(page, "#pass-code", code5);
await page.click('button[type="submit"]');
await sleep(400);
const forged = await body(page);
if (forged.includes("大揭曉") || forged.includes("站得住") || forged.includes("站不住")) fail("沒簽名的結束不該揭曉");
if (!forged.includes("還沒開始") && !forged.includes("對不上")) fail("偽造場次後應進不去：" + forged.slice(0, 80));

await page.evaluate(() => {
  const map = JSON.parse(localStorage.getItem("mda.periods.v3"));
  const start = Date.parse(map["601"].startedAt);
  map["601"].endsAt = new Date(start + 24 * 60 * 60 * 1000).toISOString();
  map["601"].status = "active";
  localStorage.setItem("mda.periods.v3", JSON.stringify(map));
});
await page.goto(base + "/", { waitUntil: "networkidle0" });
await setField(page, "#class-code", "601");
await setField(page, "#seat-code", "5");
await setField(page, "#pass-code", code5);
await page.click('button[type="submit"]');
await sleep(400);
if ((await page.$eval("[data-screen]", (node) => node.getAttribute("data-screen"))) === "brief") fail("改長結束時間不該繼續");

await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
await page.waitForSelector("#pin-login");
await setField(page, "#pin-login", "258036");
await page.click('[data-act="unlock"]');
await page.waitForSelector('[data-act="end-period"]');
await setField(page, "#roster-class", "601");
await page.click('[data-act="add-seat"]');
await sleep(200);
await page.click('[data-act="end-period"]');
await sleep(200);
await page.click('[data-act="start-period"]');
await page.waitForFunction(() => document.body.innerText.includes("這一節進行中"));

await page.setViewport({ width: 768, height: 1024 });
await page.goto(base + "/", { waitUntil: "networkidle0" });
await setField(page, "#class-code", "601");
await setField(page, "#seat-code", "5");
await setField(page, "#pass-code", code5);
await page.click('button[type="submit"]');
await sleep(400);
if (!(await body(page)).includes("已經做過")) fail("新的一節不該重做");
await shot(page, "v31-tablet-replay-blocked-768x1024");

await page.setViewport({ width: 1024, height: 768 });
await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
await page.waitForSelector("#pin-login");
await setField(page, "#pin-login", "258036");
await page.click('[data-act="unlock"]');
await page.waitForSelector("#roster-class");
await setField(page, "#roster-class", "601");
await page.click('[data-act="add-seat"]');
await sleep(250);
await page.click('[data-act="reset-seat"][data-arg="5"]');
await page.waitForFunction(() => document.body.innerText.includes("已重設座號 5"));
await shot(page, "v31-landscape-reset-seat-1024x768");

await page.goto(base + "/", { waitUntil: "networkidle0" });
await setField(page, "#class-code", "601");
await setField(page, "#seat-code", "5");
await setField(page, "#pass-code", code5);
await page.click('button[type="submit"]');
await page.waitForSelector('[data-screen="brief"]');
console.log("v31 checks ok");
await browser.close();
