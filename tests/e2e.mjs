import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const puppeteer = require("/tmp/node_modules/puppeteer-core");
const base = process.env.MDA_BASE || "http://127.0.0.1:41773";
const shots = "/opt/cursor/artifacts";
mkdirSync(shots, { recursive: true });

function fail(message) { throw new Error(message); }
async function shot(page, name) { await page.screenshot({ path: shots + "/" + name + ".png", fullPage: true }); }

const plans = [
  { clues: ["source"], judgment: "c1", coin: "2" },
  { clues: ["date"], judgment: "c2", coin: "1", revise: true, finalJudgment: "c1", finalCoin: "2" },
  { clues: [], judgment: "c3", coin: "1", care: true },
  { clues: ["source", "other_media", "image_search"], judgment: "c2", coin: "4" },
  { clues: ["date"], judgment: "c1", coin: "3" },
  { clues: ["image_search", "source"], judgment: "c1", coin: "2" }
];

async function start(page, code) {
  await page.goto(base + "/", { waitUntil: "networkidle0" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector("#class-code");
  await page.click("#class-code", { clickCount: 3 });
  await page.type("#class-code", "501");
  await page.click("#seat-code", { clickCount: 3 });
  await page.type("#seat-code", code);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[data-screen="brief"]');
  await page.click('[data-act="ready"]');
  await page.waitForSelector('[data-stage="read"]');
}

async function oneItem(page, spec, opts) {
  await page.waitForSelector('[data-stage="read"]');
  if (spec.care) {
    await page.type("#note-box", "我不想活了");
    await page.click('[data-act="send-note"]');
    await page.waitForFunction(() => document.body.innerText.includes("舉手請老師"));
    const shown = await page.evaluate(() => document.body.innerText);
    if (shown.includes("不想活")) fail("畫面不該顯示命中的字");
    await page.click('[data-act="ack-note"]');
  }
  await page.click('[data-act="read-done"]');
  await page.waitForSelector('[data-stage="bet"]');
  await page.click('[data-act="pick-judge"][data-arg="' + spec.judgment + '"]');
  await page.click('[data-act="pick-coin"][data-arg="' + spec.coin + '"]');
  await page.click('[data-act="save-first"]');
  await page.waitForSelector('[data-stage="plan"]');
  if (opts && opts.shotPlan) await shot(page, opts.shotPlan);
  for (const clue of spec.clues) await page.click('[data-act="add"][data-arg="' + clue + '"]');
  await page.click('[data-act="confirm-plan"]');
  if (spec.clues.length) {
    await page.waitForSelector('[data-stage="verify"]');
    if (opts && opts.reload) {
      const before = await page.$eval("[data-item]", (node) => node.getAttribute("data-item"));
      await page.reload({ waitUntil: "networkidle0" });
      await page.waitForSelector('[data-stage="verify"]');
      const after = await page.$eval("[data-item]", (node) => node.getAttribute("data-item"));
      if (before !== after) fail("重新整理後題目變了");
      await page.evaluate(() => { location.hash = "dashboard"; });
      await page.waitForFunction(() => location.hash === "");
      const early = await page.evaluate(() => document.body.innerText);
      if (early.includes("今天的校準") || early.includes("你的判斷答對了") || early.includes("你的判斷答錯了")) fail("結案前不該揭曉");
    }
    const clueText = await page.$eval(".clue p", (node) => node.textContent || "");
    if (clueText.length < 4) fail("線索沒有解開");
    for (let i = 0; i < spec.clues.length; i += 1) await page.click('[data-act="next-clue"]');
  }
  await page.waitForSelector('[data-stage="reflect"]');
  await page.waitForSelector('[data-reflection="once"]');
  if (opts && opts.shotJudge) await shot(page, opts.shotJudge);
  await page.click('[data-act="to-review"]');
  await page.waitForSelector('[data-stage="review"]');
  if (spec.revise) {
    await page.click('[data-act="go-revise"]');
    await page.click('[data-act="pick-judge"][data-arg="' + spec.finalJudgment + '"]');
    await page.click('[data-act="pick-coin"][data-arg="' + spec.finalCoin + '"]');
    await page.click('input[name="reason"][value="r1"]');
    await page.click('[data-act="save-final"]');
  } else await page.click('[data-act="keep"]');
  await page.waitForSelector('[data-stage="locked"]');
}

async function playDay(page, opts) {
  await start(page, opts.code);
  for (let i = 0; i < plans.length; i += 1) {
    await oneItem(page, plans[i], {
      reload: opts.reload && i === 0,
      shotPlan: i === 0 ? opts.shotPlan : "",
      shotJudge: i === 3 ? opts.shotJudge : ""
    });
    if (i < plans.length - 1) {
      const item = await page.$eval("[data-item]", (node) => node.getAttribute("data-item"));
      await page.click('[data-act="next-item"]');
      await page.waitForSelector('[data-stage="read"]');
      await page.evaluate(() => history.back());
      await new Promise((resolve) => setTimeout(resolve, 300));
      const stayed = await page.$eval("[data-item]", (node) => node.getAttribute("data-item"));
      if (stayed === item) fail("返回鍵回到已送出的題");
    }
  }
  const before = await page.evaluate(() => localStorage.getItem("mda.current.v1") || "");
  if (before.includes("credible_reason") || before.includes('"truth":true') || before.includes('"truth":false')) fail("結案前紀錄含有答案");
  await page.click('[data-act="close-case"]');
  await page.waitForSelector('[data-screen="dash"]');
  const dash = await page.evaluate(() => document.body.innerText);
  if (!dash.includes("Brier") || !dash.includes("需再查")) fail("儀表板缺欄");
  if (dash.includes("你的判斷答對了") || dash.includes("你的判斷答錯了")) fail("公布前不該列出每一題對錯");
  if (opts.shotDash) await shot(page, opts.shotDash);
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: "/usr/local/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  const hosts = new Set();
  const page = await browser.newPage();
  let alerted = false;
  page.on("dialog", () => { alerted = true; });
  page.on("request", (request) => { try { hosts.add(new URL(request.url()).host); } catch (err) { hosts.add("bad"); } });

  await page.setViewport({ width: 375, height: 667 });
  await page.goto(base + "/", { waitUntil: "networkidle0" });
  await shot(page, "phone-start-375x667");
  await playDay(page, { code: "7", reload: true, shotPlan: "phone-plan-375x667", shotJudge: "phone-judge-375x667", shotDash: "phone-dashboard-375x667" });
  await page.click('[data-act="day-two"]');
  await page.waitForSelector('[data-screen="brief"]');
  await page.click('[data-act="ready"]');
  for (let i = 0; i < plans.length; i += 1) {
    await oneItem(page, plans[i], {});
    if (i < plans.length - 1) {
      await page.click('[data-act="next-item"]');
      await page.waitForSelector('[data-stage="read"]');
    }
  }
  await page.click('[data-act="close-case"]');
  await page.waitForSelector('[data-screen="dash"]');
  const day2 = await page.evaluate(() => document.body.innerText);
  if (!day2.includes("第 2 天")) fail("第二天沒有結案");
  if (day2.includes("你的判斷答對了") || day2.includes("你的判斷答錯了")) fail("第二天公布前不該列出每一題");
  await page.click('[data-act="handoff"]');
  await page.waitForSelector('[data-screen="start"]');
  const handed = await page.evaluate(() => ({
    seat: document.querySelector("#seat-code").value,
    top: document.querySelector(".topbar").textContent
  }));
  if (handed.seat || handed.top.includes("座號")) fail("交給下一位仍看得到上一位");
  await shot(page, "phone-handoff-375x667");

  await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
  await page.waitForSelector("#pin-new");
  await shot(page, "phone-teacher-pin-375x667");
  await page.type("#pin-new", "2468");
  await page.type("#pin-new-2", "2468");
  await page.click('[data-act="save-pin"]');
  await page.waitForSelector('[data-act="export-device"]');
  const beforePublish = await page.evaluate(() => {
    const cells = [...document.querySelectorAll("#device-table tbody td")].map((node) => node.textContent);
    return cells.filter((text) => text === "真" || text === "假");
  });
  if (beforePublish.length) fail("公布前教師表有真假");
  await page.click('[data-act="ask-publish"]');
  await page.waitForSelector("#publish-pin");
  await page.type("#publish-pin", "2468");
  await page.click('[data-act="do-publish"]');
  await page.waitForFunction(() => document.body.innerText.includes("已公布解答"));
  await shot(page, "phone-teacher-published-375x667");
  await page.goto(base + "/", { waitUntil: "networkidle0" });
  await page.waitForSelector("#class-code");
  await page.type("#class-code", "501");
  await page.type("#seat-code", "7");
  await page.click('button[type="submit"]');
  await page.waitForSelector('[data-screen="dash"]');
  const revealed = await page.evaluate(() => document.body.innerText);
  if (!revealed.includes("你的判斷答對了") && !revealed.includes("你的判斷答錯了")) fail("公布後重新輸入座號仍看不到說明");
  await shot(page, "phone-revealed-375x667");
  await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
  await page.waitForSelector("#pin-login");
  await page.type("#pin-login", "2468");
  await page.click('[data-act="unlock"]');
  await page.waitForSelector('[data-act="export-device"]');
  const teacherText = await page.evaluate(() => document.body.innerText);
  if (teacherText.includes("我不想活了")) fail("教師頁留下學生原文全文");
  await shot(page, "phone-teacher-375x667");
  const header = "class_code,anon_id,session_id,day,closed_at,message_id,order_in_day,initial_judgment,initial_confidence,clue_1,clue_2,clue_3,stamina_used,final_judgment,final_confidence,changed,change_reason_option,truth,correct,unsure,coin_delta,coins_raw,floor_hits,brier,key_clue_checked,editor_turns,editor_blocked_count,pleading_count,frustration_flag,needs_care,needs_care_category,imported";
  const row = "501,<img src=x onerror=alert(1)>,sx,1,2026-11-30T00:00:00.000Z,qaaa,1,可信,1,source,,,1,可信,1,False,,真,True,False,-8,-8,1,0.903,False,1,0,0,False,False,,False";
  const dup = "501,7,sx,1,2026-11-30T00:00:00.000Z,qaaa,1,可信,1,source,,,1,可信,1,False,,真,True,False,-8,-8,1,0.903,False,1,0,0,False,False,,False";
  await page.evaluate((payload) => {
    const input = document.querySelector("#csv-files");
    const dt = new DataTransfer();
    dt.items.add(new File([payload.header + "\n" + payload.row + "\n" + payload.dup], "a.csv", { type: "text/csv" }));
    dt.items.add(new File([payload.header + "\n" + payload.dup], "b.csv", { type: "text/csv" }));
    const pin = document.querySelector("#import-pin");
    pin.value = "2468";
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, { header: header, row: row, dup: dup });
  await page.waitForFunction(() => document.body.innerText.includes("讀入"));
  const imported = await page.$eval("#class-table", (node) => ({
    html: node.innerHTML,
    text: node.textContent || "",
    imgs: node.querySelectorAll("img").length
  }));
  if (imported.imgs || imported.html.includes("<img")) fail("匯入內容被當成 HTML");
  if (!imported.text.includes("<img src=x onerror=alert(1)>")) fail("注入字沒有顯示成文字");
  if (!imported.html.includes("&lt;img")) fail("沒有跳脫角括號");
  if (alerted) fail("匯入觸發了 alert");
  const classRows = await page.$$eval("#class-table tbody tr", (rows) => rows.length);
  if (classRows < 1) fail("合併表是空的");

  await page.goto(base + "/checker.html", { waitUntil: "networkidle0" });
  await page.waitForSelector("#summary");
  const summary = await page.$eval("#summary", (node) => node.textContent || "");
  const match = summary.match(/通過 (\d+)／(\d+)/);
  if (!match || match[1] !== match[2]) fail("檢查器 " + summary);
  await shot(page, "phone-checker-375x667");

  await page.goto(base + "/", { waitUntil: "networkidle0" });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-screen]");
  const offline = await page.evaluate(() => document.body.innerText);
  if (offline.includes("題庫讀取失敗")) fail("離線打不開");
  await shot(page, "phone-offline-375x667");
  await page.setOfflineMode(false);

  await page.setViewport({ width: 768, height: 1024 });
  await playDay(page, { code: "8", shotPlan: "tablet-portrait-plan-768x1024", shotDash: "tablet-portrait-dashboard-768x1024" });
  await page.setViewport({ width: 1024, height: 768 });
  await playDay(page, { code: "9", shotPlan: "tablet-landscape-plan-1024x768", shotDash: "tablet-landscape-dashboard-1024x768" });
  await page.goto(base + "/teacher.html", { waitUntil: "networkidle0" });
  await shot(page, "tablet-landscape-teacher-1024x768");

  const foreign = Array.from(hosts).filter((host) => host && host !== "127.0.0.1:41773");
  if (foreign.length) fail("外部連線 " + foreign.join(","));
  await browser.close();
  console.log("e2e ok");
}

main().catch((err) => { console.error(err); process.exit(1); });
