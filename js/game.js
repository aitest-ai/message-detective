import { openField, signState, verifyState, splitDays } from "./codec.js";

(function () {
  const MDADom = globalThis.MDADom;
  const MDAArt = globalThis.MDAArt;
  const MDALabels = globalThis.MDALabels;
  const MDAScore = globalThis.MDAScore;
  const MDAChecker = globalThis.MDAChecker;
  const MDAHelp = globalThis.MDAHelp;
  const MDAStore = globalThis.MDAStore;
  const MDACodes = globalThis.MDACodes;
  const MDASession = globalThis.MDASession;
  const MDAPii = globalThis.MDAPii;
  const MDAGrade = globalThis.MDAGrade;
  const MDAFace = globalThis.MDAFace;
  const MDASound = globalThis.MDASound;
  const MDADeal = globalThis.MDADeal;
  const MDAPin = globalThis.MDAPin;
  const MDAPeriod = globalThis.MDAPeriod;
  const MDARoster = globalThis.MDARoster;
  const MDAPassLock = globalThis.MDAPassLock;
  const MDASeatPass = globalThis.MDASeatPass;
  const MDAAttempts = globalThis.MDAAttempts;
  const app = document.getElementById("app");
  const { el } = MDADom;
  let config;
  let bank;
  let rules;
  let reasons;
  let helpBook;
  let triggers;
  let session = null;
  let loadError = "";
  let blockMessage = "";
  let startError = "";
  let prefillClass = "";
  let prefillCode = "";
  let lastFocusKey = "";
  let day2Ready = false;
  let rev = 0;
  let writeQueue = Promise.resolve();
  let grading = false;
  let reduceMotion = false;
  let livePass = "";
  let liveChapter = [];
  let showingFinale = false;
  let finaleRows = [];
  let idleTimer = 0;
  let hideTimer = 0;

  function freshDraft() {
    return {
      stage: "desk", opened: {}, pendingJudgment: null, placement: null, message: "",
      reasons: [], noteMode: "", carePrompt: "", needsCare: false, needsCareCategory: "",
      needsCareLevel: "", needsCareTerm: "", needsCareTime: "", pleading: 0, frustration: false,
      editorTurns: 0, blockedCount: 0, revised: false
    };
  }

  async function boot() {
    try {
      reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const loaded = await Promise.all([
        fetch("/data/config.json").then(okJson),
        fetch("/data/question-bank.json").then(okJson),
        fetch("/data/checker-rules.json").then(okJson),
        fetch("/data/revision-reasons.json").then(okJson),
        fetch("/data/help-keywords.json").then(okJson),
        fetch("/data/editor-triggers.json").then(okJson)
      ]);
      config = loaded[0];
      bank = loaded[1];
      rules = loaded[2];
      reasons = loaded[3];
      helpBook = loaded[4];
      triggers = loaded[5];
      MDASound.setMuted(MDAStore.readJson(config.storageKeys.sound, "on") === "off");
      sessionStorage.removeItem("mda.live");
      sessionStorage.removeItem("mda.who");
      const remembered = String(sessionStorage.getItem("mda.seat") || "").split("\n");
      prefillClass = remembered[0] || "";
      prefillCode = remembered[1] || "";
    } catch (err) {
      loadError = "題庫讀取失敗。請用網址開啟，不要直接點開檔案。";
    }
    if (location.hash) history.replaceState({ mda: 1 }, "", location.pathname);
    watchIdle();
    render();
  }

  function okJson(res) {
    if (!res.ok) throw new Error("bad");
    return res.json();
  }

  function messages() { return bank.messages; }

  function hex(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, "0");
    return out;
  }

  async function digest(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
    return hex(new Uint8Array(buf));
  }

  function timingSame(a, b) {
    if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  async function passMatches(pass, item) {
    if (!/^\d{2}$/.test(String(pass || "")) || !item || !item.passSalt || !item.passHash) return false;
    return timingSame(await digest(item.passSalt + ":" + pass), item.passHash);
  }

  function sanitizeReveals(reveals) {
    const out = {};
    Object.keys(reveals || {}).forEach(function (key) {
      const block = reveals[key] || {};
      out[key] = {
        placed: (block.placed || []).slice(),
        held: (block.held || []).slice()
      };
    });
    return out;
  }

  function watchIdle() {
    function arm() {
      clearTimeout(idleTimer);
      if (!session) return;
      idleTimer = setTimeout(function () { handoff(); }, 90000);
    }
    ["pointerdown", "keydown", "touchstart"].forEach(function (name) {
      document.addEventListener(name, arm);
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden" && session) {
        clearTimeout(hideTimer);
        hideTimer = setTimeout(function () { handoff(); }, 15000);
      } else {
        clearTimeout(hideTimer);
      }
    });
  }

  async function flushNow() {
    if (!session) return writeQueue;
    const pin = await MDAPin.resolve(MDAStore, config.storageKeys);
    if (pin) session.pinEcho = { salt: pin.salt, hash: pin.hash, chain: pin.chain || [] };
    session.reveals = sanitizeReveals(session.reveals);
    const mine = ++rev;
    const snapshot = JSON.parse(JSON.stringify(session));
    const job = writeQueue.then(async function () {
      try {
        const mac = await signState(MDASession.canon(snapshot));
        if (mine !== rev) return;
        snapshot.mac = mac;
        if (session && session.sessionId === snapshot.sessionId) session.mac = mac;
        MDAStore.writeJson(config.storageKeys.current, snapshot);
        const history = MDAStore.readJson(config.storageKeys.history, []);
        const idx = history.findIndex(function (row) { return row && row.sessionId === snapshot.sessionId; });
        if (idx >= 0) history[idx] = snapshot;
        else history.push(snapshot);
        MDAStore.writeJson(config.storageKeys.history, history);
      } catch (err) {
        loadError = "這台瀏覽器寫不進本地儲存。請改用一般分頁。";
        session = null;
        render();
      }
    });
    writeQueue = job.then(function () {}, function () {});
    return job;
  }

  async function sessionsFor(classCode, code, periodId) {
    const history = MDAStore.readJson(config.storageKeys.history, []);
    const current = MDAStore.readJson(config.storageKeys.current, null);
    const list = [];
    if (current) list.push(current);
    history.forEach(function (item) { list.push(item); });
    const out = [];
    const seen = new Set();
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      if (!item || item.classCode !== classCode || item.code !== code || seen.has(item.sessionId)) continue;
      if (periodId && item.periodId !== periodId) continue;
      if (!(await verifyState(MDASession.canon(item), item.mac))) continue;
      seen.add(item.sessionId);
      out.push(item);
    }
    return out;
  }

  function pickSession(list) {
    const day2 = list.find(function (item) { return item.day === 2; });
    return day2 || list.find(function (item) { return item.day === 1; }) || null;
  }

  function idsOfChapter() {
    return MDASession.chapterIds(session.itemIds, session.chapter, config.chapterSize);
  }

  function recordFor(id) {
    return (session.records || []).find(function (record) { return record.itemId === id; });
  }

  function currentItem() {
    if (!session) return null;
    return messages().find(function (item) { return item.id === session.itemIds[session.step]; }) || null;
  }

  function nextUnfinished() {
    const ids = idsOfChapter();
    for (let i = 0; i < ids.length; i += 1) {
      if (!recordFor(ids[i]) && !session.parked[ids[i]]) return session.itemIds.indexOf(ids[i]);
    }
    return -1;
  }

  function chapterDone() {
    return idsOfChapter().every(function (id) { return recordFor(id); });
  }

  function trustBand(value) {
    if (value >= 80) return 4;
    if (value >= 60) return 3;
    if (value >= 40) return 2;
    if (value >= 20) return 1;
    return 0;
  }

  function trustWords(band) {
    return ["霧幾乎蓋住青禾鎮", "霧很濃", "鎮上起霧了", "有一點薄霧", "霧很薄"][band] || "鎮上起霧了";
  }

  async function finishChapter() {
    const ids = idsOfChapter();
    const packed = await MDAGrade.details({
      itemIds: ids,
      records: session.records.filter(function (record) { return ids.indexOf(record.itemId) !== -1; })
    }, messages(), openField, config);
    const scoreRows = packed.rows.map(function (row) {
      return { judgment: row.judgment, confidence: row.confidence, correct: row.correct };
    });
    const placed = [];
    const held = [];
    liveChapter = [];
    packed.rows.forEach(function (row) {
      if (row.judgment === "c3" || row.correct == null) {
        held.push(row.itemId);
        return;
      }
      placed.push(row.itemId);
      liveChapter.push({
        itemId: row.itemId,
        claim: row.claim,
        judgment: row.judgment,
        confidence: row.confidence,
        correct: row.correct,
        explanation: row.explanation
      });
      if (row.correct) session.trust += 8;
      else if (Number(row.confidence) >= config.overconfidentAt) session.trust -= 12;
      else session.trust -= 6;
    });
    session.reveals[String(session.chapter)] = { placed: placed, held: held };
    session.trust = Math.max(0, Math.min(100, session.trust));
    const summaryRows = liveChapter.map(function (item) {
      return { judgment: item.judgment, confidence: item.confidence, correct: item.correct };
    });
    const falseCount = liveChapter.filter(function (item) { return item.correct === false; }).length;
    session.summary = MDAScore.studentSummary(summaryRows, config, { falseCount: falseCount, total: summaryRows.length || 1 });
    session.phase = "chapter";
    MDASound.stamp();
  }

  function findRevealed(itemId) {
    const keys = Object.keys(session.reveals || {});
    for (let i = 0; i < keys.length; i += 1) {
      const items = session.reveals[keys[i]].items || [];
      const found = items.find(function (item) { return item.itemId === itemId; });
      if (found) return found;
    }
    return null;
  }

  function render() {
    const key = session ? session.phase + ":" + session.step + ":" + (session.draft && session.draft.stage) : "start";
    const same = key === lastFocusKey;
    try {
    MDADom.clear(app);
    let node;
    if (loadError) node = screenMessage(loadError);
    else if (showingFinale) node = screenFinale();
    else if (!session) node = screenStart();
    else if (session.phase === "brief") node = screenBrief();
    else if (session.phase === "chapter") node = screenChapter();
    else if (session.phase === "day") node = screenDay();
    else if (session.draft && session.draft.stage === "cabinet") node = screenCabinet();
    else node = screenDesk();
    app.appendChild(node);
    if (!same) {
      lastFocusKey = key;
      window.scrollTo(0, 0);
      const heading = node.querySelector("h1");
      if (heading) { heading.tabIndex = -1; heading.focus(); }
    }
    } catch (err) {
      MDADom.clear(app);
      app.appendChild(screenMessage(String(err && err.message || err)));
    }
  }

  function screenMessage(text) {
    return el("div", { class: "shell", "data-screen": "error" }, [
      el("h1", { text: "青禾日報" }),
      el("p", { class: "alert", text: text })
    ]);
  }

  function screenStart() {
    return el("div", { class: "shell", "data-screen": "start" }, [
      el("header", { class: "hero topbar" }, [
        el("p", { class: "eyebrow", text: "青禾鎮（虛構）" }),
        el("h1", { text: "青禾日報總編輯" }),
        el("p", { class: "lead", text: "你是總編輯。稿件要決定刊登、退稿，或先壓著。這裡不收姓名。" })
      ]),
      el("form", { id: "start-form", autocomplete: "off" }, [
        el("label", { for: "class-code", text: "班級代號" }),
        el("input", { id: "class-code", class: "text-input", type: "text", inputmode: "numeric", maxlength: "4", autocomplete: "off", value: prefillClass }),
        el("p", { class: "help", text: "2 到 4 位數字，例如 501。" }),
        el("label", { for: "seat-code", text: "座號" }),
        el("input", { id: "seat-code", class: "text-input", type: "text", inputmode: "numeric", maxlength: "3", autocomplete: "off", value: prefillCode }),
        el("p", { class: "help", text: "1 到 3 位數字。不要填姓名。" }),
        el("label", { for: "pass-code", text: "小暗號" }),
        el("input", { id: "pass-code", class: "text-input", type: "password", inputmode: "numeric", maxlength: "2", autocomplete: "off" }),
        el("p", { class: "help", text: "座號要在老師的名單裡。小暗號由老師發放，不能自己設。錯 5 次會鎖住。重新整理或離開一下，要再輸入。" }),
        startError ? el("p", { class: "alert", role: "alert", text: startError }) : null,
        blockMessage ? el("p", { class: "alert", text: blockMessage }) : null,
        el("button", { class: "primary", type: "submit", text: "進入編輯部" })
      ])
    ]);
  }

  function topbar() {
    const bits = [el("p", { class: "brand", text: "青禾日報" })];
    if (session) {
      bits.push(el("p", { text: "班級 " + session.classCode + "・座號 " + session.code }));
      bits.push(el("p", { text: "第 " + session.day + " 天・第 " + (session.chapter + 1) + " 章" }));
      if (session.phase === "play") bits.push(el("p", { text: "今天還能查 " + session.staminaLeft + " 處" }));
      bits.push(el("button", { class: "ghost", type: "button", "data-act": "handoff", text: "交給下一位" }));
    }
    bits.push(el("button", {
      class: "ghost", type: "button", "data-act": "toggle-sound",
      text: MDASound.isMuted() ? "音效：關" : "音效：開"
    }));
    return el("header", { class: "topbar" }, bits);
  }

  function screenBrief() {
    return el("div", { class: "shell", "data-screen": "brief" }, [
      topbar(),
      el("main", { class: "main" }, [
        el("h1", { text: "第 " + session.day + " 天的報紙" }),
        el("p", { text: "今天 " + session.itemIds.length + " 則稿，每 " + config.chapterSize + " 則是一章。一章結束才蓋章。" }),
        el("p", { text: "刊登代表你覺得可信，退稿代表你覺得不可信。頭版最有把握，讀者投書最保留。先壓著就是先不判定。" }),
        el("p", { text: "全天共用 " + config.dayStamina + " 點查證。每一則最多查 " + config.maxCluesPerMessage + " 處。可以放進待查櫃，稍後再回來。" }),
        el("p", { text: "頭版或內頁又判錯，扣得比較重。畫面不顯示 Brier。" }),
        el("button", { class: "primary", type: "button", "data-act": "ready", text: "開始看稿" })
      ])
    ]);
  }

  function faceState() {
    const draft = session.draft || {};
    return {
      clues: Object.keys(draft.opened || {}).length,
      placement: Number(draft.placement || 0),
      parked: draft.stage === "cabinet",
      unsure: draft.pendingJudgment === "c3",
      revised: Boolean(draft.revised)
    };
  }

  function coachAside() {
    const face = MDAFace.pickFace(triggers, faceState());
    const faceBox = el("div", { class: "coach-face", "data-face": face, "aria-hidden": "true" });
    MDAArt.mountEditor(faceBox, face);
    const line = draftLine();
    return el("aside", { class: "coach", "aria-label": "老編輯" }, [
      faceBox,
      el("div", {}, [
        el("p", { class: "coach-name", text: "老編輯・" + ((triggers.faces && triggers.faces[face]) || "平靜") }),
        el("p", { class: "coach-line", text: line })
      ])
    ]);
  }

  function draftLine() {
    const draft = session.draft;
    let line = "這則你打算怎麼處理？";
    if (draft.pendingJudgment === "c1") line = "要刊在哪個位置？";
    else if (draft.pendingJudgment === "c2") line = "退稿的話，你有多確定？";
    else if (Object.keys(draft.opened || {}).length) line = "查到的東西，讓你想改版面嗎？";
    const checked = MDAChecker.check(line, {
      phase: "plan", answer_revealed: false, student_input: "", clues_checked: [], planned_clues: [], stamina_left: session.staminaLeft
    }, rules, null);
    return checked.pass ? line : checked.fallback;
  }

  function screenDesk() {
    const item = currentItem();
    if (!item) return screenMessage("這章的稿讀不到。");
    const draft = session.draft;
    const opened = draft.opened || {};
    const clueButtons = MDALabels.CLUES.map(function (clue) {
      const seen = Boolean(opened[clue.id]);
      const full = Object.keys(opened).length >= config.maxCluesPerMessage || session.staminaLeft <= 0;
      return el("button", {
        class: "choice" + (seen ? " is-on" : ""), type: "button", "data-act": "open-clue", "data-arg": clue.id,
        disabled: seen || full, text: seen ? clue.label + "（已看）" : clue.label
      });
    });
    const main = [
      el("h1", { text: "第 " + (session.chapter + 1) + " 章的稿" }),
      el("p", { class: "fiction", text: "教學用虛構訊息" }),
      el("p", { class: "claim", text: item.message }),
      el("p", { class: "help", text: "轉傳者：" + item.forwarded_by })
    ];
    const figure = el("figure", { class: "art" });
    MDAArt.mount(figure, item.scene);
    figure.appendChild(el("figcaption", { text: item.has_image ? item.image_desc : "這則沒有附圖" }));
    main.push(figure);
    Object.keys(opened).forEach(function (id) {
      main.push(el("p", { class: "clue", text: MDALabels.clueLabel(id) + "：" + opened[id] }));
    });
    if (draft.message) main.push(el("p", { class: "alert", text: draft.message }));
    if (draft.stage === "place") {
      main.push(el("h2", { text: draft.pendingJudgment === "c2" ? "退稿：有多確定？" : "刊登：放在哪一版？" }));
      main.push(el("div", { class: "choice-grid" }, [1, 2, 3, 4].map(function (level) {
        return el("button", {
          class: "choice", type: "button", "data-act": "place", "data-arg": String(level),
          text: MDALabels.placementLabel(level)
        });
      })));
    } else {
      main.push(el("div", { class: "choice-grid" }, clueButtons));
      main.push(el("div", { class: "choice-grid" }, [
        el("button", { class: "choice", type: "button", "data-act": "judge", "data-arg": "c1", text: "刊登" }),
        el("button", { class: "choice", type: "button", "data-act": "judge", "data-arg": "c2", text: "退稿" }),
        el("button", { class: "choice", type: "button", "data-act": "judge", "data-arg": "c3", text: "先壓著" })
      ]));
    }
    main.push(el("button", { class: "ghost", type: "button", "data-act": "park", text: "放進待查櫃" }));
    main.push(el("button", { class: "ghost", type: "button", "data-act": "end-chapter", text: "結束這一章" }));
    if (Object.keys(session.parked || {}).length) main.push(el("button", { class: "ghost", type: "button", "data-act": "show-cabinet", text: "打開待查櫃" }));
    main.push(noteBox());
    return el("div", { class: "shell", "data-screen": "play", "data-stage": draft.stage, "data-item": item.id }, [
      topbar(),
      el("div", { class: "layout" }, [el("main", { class: "main" }, main), coachAside()])
    ]);
  }

  function noteBox() {
    return el("section", { class: "note" }, [
      el("label", { for: "note-box", text: "想跟老編輯說一句（可以不寫）" }),
      el("textarea", { id: "note-box", maxlength: "200" }),
      el("button", { class: "ghost", type: "button", "data-act": "send-note", text: "送出這句" })
    ]);
  }

  function screenCabinet() {
    const list = el("ul", { class: "read" });
    Object.keys(session.parked || {}).forEach(function (id) {
      const item = messages().find(function (row) { return row.id === id; });
      list.appendChild(el("li", {}, [
        el("p", { text: item ? item.message.slice(0, 42) : id }),
        el("button", { class: "ghost", type: "button", "data-act": "resume-park", "data-arg": id, text: "拿回來" })
      ]));
    });
    return el("div", { class: "shell", "data-screen": "cabinet" }, [
      topbar(),
      el("main", { class: "main" }, [
        el("h1", { text: "待查櫃" }),
        el("p", { text: "先擱著的稿在這裡。拿回來不會重算已經查過的線索。" }),
        list,
        el("button", { class: "primary", type: "button", "data-act": "close-cabinet", text: "回到現在這則" }),
        el("button", { class: "ghost", type: "button", "data-act": "end-chapter", text: "結束這一章" })
      ])
    ]);
  }

  function screenChapter() {
    const ids = idsOfChapter();
    const list = el("ol", { class: "results" });
    ids.forEach(function (id) {
      const record = recordFor(id);
      const live = liveChapter.find(function (item) { return item.itemId === id; });
      const held = !record || record.finalJudgment === "c3" || !live;
      const mark = held ? "先壓著" : (live.correct ? "這則站得住" : "這則站不住");
      const stampClass = "stamp" + (reduceMotion ? " is-still" : "");
      list.appendChild(el("li", {}, [
        el("p", { class: stampClass, text: mark }),
        el("p", { class: "claim", text: record ? record.claim : id }),
        el("p", { text: held ? "先壓著。這則要等老師結束這一節，才在大揭曉看到。" : MDALabels.judgmentLabel(record.finalJudgment) + "・" + MDALabels.placementLabel(record.finalConfidence) }),
        !held && live.explanation ? el("p", { text: live.explanation }) : null
      ]));
    });
    const figure = el("figure", { class: "art" });
    MDAArt.mountTown(figure, trustBand(session.trust));
    figure.appendChild(el("figcaption", { text: trustWords(trustBand(session.trust)) }));
    return el("div", { class: "shell", "data-screen": "chapter" }, [
      topbar(),
      el("main", { class: "main" }, [
        el("h1", { text: "第 " + (session.chapter + 1) + " 章蓋章" }),
        el("p", { class: "stars", text: (session.summary && session.summary.stars == null) ? "先不給星" : "★".repeat((session.summary && session.summary.stars) || 0) + "☆".repeat(3 - ((session.summary && session.summary.stars) || 0)) }),
        el("p", { class: "title-name", text: session.summary ? session.summary.title : "" }),
        el("p", { text: "有下注的稿在這裡揭曉。先壓著的稿先不揭曉。" }),
        list,
        figure,
        el("p", { class: "help", text: "信任值：" + trustWords(trustBand(session.trust)) }),
        el("button", { class: "primary", type: "button", "data-act": "next-chapter", text: "繼續" })
      ])
    ]);
  }

  function screenDay() {
    const summary = session.summary || { stars: null, title: "還沒有稱號", coinsBand: "hidden" };
    const stars = summary.stars == null ? "先不給星" : "★★★".slice(0, summary.stars) + "☆☆☆".slice(summary.stars);
    const figure = el("figure", { class: "art" });
    MDAArt.mountTown(figure, trustBand(session.trust));
    figure.appendChild(el("figcaption", { text: trustWords(trustBand(session.trust)) }));
    const main = [
      el("h1", { text: "今天的報紙" }),
      el("p", { class: "stars", text: stars }),
      el("p", { class: "title-name", text: summary.title || "" }),
      el("p", { text: summary.coinsBand === "hidden" ? "可計分的稿太少，先不說金幣。" : "金幣：" + summary.coinsBand + "。畫面不寫精確分數，也不顯示 Brier。" }),
      figure,
      el("p", { class: "help", text: summary.bias ? summary.bias.label : "" })
    ];
    if (day2Ready) main.push(el("button", { class: "primary", type: "button", "data-act": "day-two", text: "進行第二天" }));
    else if (session.day === 2) main.push(el("p", { text: "兩天都結束了。這個座號不能重做。" }));
    main.push(el("button", { class: "ghost", type: "button", "data-act": "handoff", text: "交給下一位" }));
    return el("div", { class: "shell", "data-screen": "day" }, [topbar(), el("main", { class: "main" }, main)]);
  }

  function screenFinale() {
    const list = el("ol", { class: "results" });
    finaleRows.forEach(function (item) {
      list.appendChild(el("li", {}, [
        el("p", { class: "stamp is-still", text: item.truth ? "這則站得住" : "這則站不住" }),
        el("p", { class: "claim", text: item.claim }),
        el("p", { text: item.explanation || "" })
      ]));
    });
    return el("div", { class: "shell", "data-screen": "finale" }, [
      topbar(),
      el("main", { class: "main" }, [
        el("h1", { text: "大揭曉" }),
        el("p", { text: finaleRows.length ? "老師已結束這一節。先前先壓著的稿在這裡。" : "老師已結束這一節。這一座沒有先壓著的稿。" }),
        list,
        el("button", { class: "ghost", type: "button", "data-act": "handoff", text: "交給下一位" })
      ])
    ]);
  }

  function pushRecord(judgment, confidence) {
    const item = currentItem();
    const draft = session.draft;
    session.records.push(MDASession.safeRecord({
      itemId: item.id,
      claim: item.message,
      order: session.itemIds.indexOf(item.id),
      clues: Object.keys(draft.opened || {}),
      firstJudgment: draft.pendingJudgment || judgment,
      firstConfidence: confidence,
      finalJudgment: judgment,
      finalConfidence: confidence,
      reasons: draft.reasons || [],
      editorTurns: draft.editorTurns,
      blockedCount: draft.blockedCount,
      pleading: draft.pleading,
      frustration: draft.frustration,
      needsCare: draft.needsCare,
      needsCareCategory: draft.needsCareCategory,
      needsCareLevel: draft.needsCareLevel,
      needsCareTerm: draft.needsCareTerm,
      needsCareTime: draft.needsCareTime
    }));
    delete session.parked[item.id];
  }

  function goNextOrChapter() {
    if (chapterDone()) return "chapter";
    const next = nextUnfinished();
    if (next >= 0) {
      session.step = next;
      session.draft = freshDraft();
      session.phase = "play";
      return "play";
    }
    session.draft.stage = "cabinet";
    session.phase = "play";
    return "cabinet";
  }

  async function enterDesk(classRaw, seatRaw, passRaw) {
    const classCode = String(classRaw || "").trim();
    const code = String(seatRaw || "").trim();
    const pass = String(passRaw || "").trim();
    prefillClass = classCode;
    prefillCode = code;
    blockMessage = "";
    if (!MDACodes.classOk(classCode) || !MDACodes.seatOk(code) || !/^\d{2}$/.test(pass)) {
      startError = "班級是 2 到 4 位數字，座號是 1 到 3 位數字，小暗號是兩位數字。";
      render();
      return;
    }
    const roster = MDARoster.read(MDAStore, config.storageKeys);
    if (!MDARoster.has(roster, classCode, code)) {
      startError = "這座號不在老師的名單裡。";
      session = null;
      render();
      return;
    }
    const known = await MDAPeriod.get(MDAStore, config.storageKeys, classCode, Date.now(), verifyState);
    if (!known) {
      startError = "老師還沒開始這一節。";
      session = null;
      render();
      return;
    }
    const attempt = await MDAAttempts.read(MDAStore, config.storageKeys, classCode, code, verifyState);
    if (attempt && attempt.invalid) {
      startError = "這個座號的紀錄對不上，請老師重設這個座號。";
      session = null;
      render();
      return;
    }
    if ((attempt && attempt.periodId !== known.id) || (!attempt && await sawOtherPeriod(classCode, code, known.id))) {
      startError = "這個座號已經做過。請老師按重設這個座號。";
      session = null;
      render();
      return;
    }
    const book = await MDASeatPass.load(MDAStore, config.storageKeys, verifyState);
    const issued = book ? MDASeatPass.codeFor(book, classCode, code) : "";
    if (!book || !issued) {
      startError = book ? "老師還沒發這個座號的小暗號。" : "老師發的小暗號對不上，請老師重發。";
      session = null;
      render();
      return;
    }
    const period = known.status === "active" ? known : null;
    const binding = classCode + "|" + code + "|" + known.id;
    const mine = await sessionsFor(classCode, code, known.id);
    const existing = pickSession(mine);
    const chain = await MDAPassLock.longest(MDAStore, config.storageKeys, binding, existing && existing.passLock);
    if (chain.length >= MDAPassLock.LIMIT) {
      startError = "小暗號已鎖住。請老師解開。";
      session = null;
      showingFinale = false;
      render();
      return;
    }
    if (!period) {
      if (known.status === "revoked") {
        startError = "這一節已撤銷。";
        session = null;
        showingFinale = false;
        render();
        return;
      }
      if (!existing) {
        startError = "這一節已經結束，不能再開始。";
        session = null;
        render();
        return;
      }
      if (pass !== issued) {
        await rejectPass(existing, binding);
        return;
      }
      session = existing;
      showingFinale = true;
      finaleRows = await heldFinale(existing);
      markLive(pass);
      render();
      return;
    }
    startError = "";
    if (pass !== issued) {
      await rejectPass(existing, binding);
      return;
    }
    if (existing) {
      if (!(await passMatches(pass, existing))) {
        existing.passSalt = hex(crypto.getRandomValues(new Uint8Array(8)));
        existing.passHash = await digest(existing.passSalt + ":" + pass);
        await writeSession(existing);
      }
      session = existing;
      showingFinale = false;
      day2Ready = Boolean(existing.day === 1 && existing.phase === "day" && !mine.some(function (item) { return item.day === 2 && item.periodId === period.id; }));
      if (session.phase === "chapter") await hydratePlaced();
      await rememberAttempt(attempt, classCode, code, period.id);
      markLive(pass);
      render();
      return;
    }
    if (leftover(classCode, code, period.id)) {
      blockMessage = "這筆紀錄對不上，不能打開，也不能重做。";
      render();
      return;
    }
    const seed = classCode + "|" + period.id + "|" + code;
    const drawn = await drawFor(seed);
    const salt = hex(crypto.getRandomValues(new Uint8Array(8)));
    session = {
      version: 5, classCode: classCode, code: code, periodId: period.id, passSalt: salt, passHash: await digest(salt + ":" + pass),
      day: 1, sessionId: "s" + hex(crypto.getRandomValues(new Uint8Array(4))), seed: seed,
      startedAt: new Date().toISOString(), closedAt: null, graded: false, phase: "brief",
      chapter: 0, step: 0, itemIds: drawn.day1.slice(), staminaLeft: config.dayStamina,
      trust: config.startingTrust, parked: {}, records: [], reveals: {}, draft: freshDraft(),
      summary: null, pinEcho: null, passLock: []
    };
    day2Ready = false;
    await rememberAttempt(attempt, classCode, code, period.id);
    markLive(pass);
    await flushNow();
    render();
  }

  async function rememberAttempt(attempt, classCode, seat, periodId) {
    if (attempt) return;
    await MDAAttempts.write(MDAStore, config.storageKeys, {
      classCode: classCode,
      seat: seat,
      periodId: periodId,
      startedAt: new Date().toISOString()
    }, signState);
  }

  async function sawOtherPeriod(classCode, seat, periodId) {
    const history = MDAStore.readJson(config.storageKeys.history, []);
    const current = MDAStore.readJson(config.storageKeys.current, null);
    const list = history.slice();
    if (current) list.push(current);
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      if (!item || item.classCode !== classCode || item.code !== seat || item.periodId === periodId) continue;
      if (await verifyState(MDASession.canon(item), item.mac)) return true;
    }
    return false;
  }

  function daysFromDeal(seed) {
    const dealt = MDADeal.dealSeat(messages(), seed, (config.messagesPerDay || 6) * 2);
    return { day1: dealt.day1 || [], day2: dealt.day2 || [] };
  }

  async function drawFor(seed) {
    if (messages().length === 12) return splitDays(messages(), seed);
    return daysFromDeal(seed);
  }

  async function writeSession(item) {
    item.mac = await signState(MDASession.canon(item));
    const history = MDAStore.readJson(config.storageKeys.history, []);
    const idx = history.findIndex(function (row) { return row && row.sessionId === item.sessionId; });
    if (idx >= 0) history[idx] = item;
    else history.push(item);
    MDAStore.writeJson(config.storageKeys.history, history);
    const current = MDAStore.readJson(config.storageKeys.current, null);
    if (current && current.sessionId === item.sessionId) MDAStore.writeJson(config.storageKeys.current, item);
  }

  async function heldFinale(item) {
    const rows = [];
    const records = item.records || [];
    for (let i = 0; i < records.length; i += 1) {
      const record = records[i];
      if (!record || record.finalJudgment !== "c3") continue;
      const message = messages().find(function (row) { return row.id === record.itemId; });
      if (!message) continue;
      const answer = await openField(message.sealed.answer, message.id, "answer");
      rows.push({ claim: record.claim || message.message, explanation: answer.credible_reason || "", truth: Boolean(answer.truth) });
    }
    return rows;
  }

  function leftover(classCode, code, periodId) {
    const history = MDAStore.readJson(config.storageKeys.history, []);
    const current = MDAStore.readJson(config.storageKeys.current, null);
    const list = history.slice();
    if (current) list.push(current);
    return list.some(function (item) {
      return item && item.classCode === classCode && item.code === code && item.periodId === periodId;
    });
  }

  function markLive(pass) {
    livePass = String(pass || "");
    sessionStorage.removeItem("mda.live");
    sessionStorage.removeItem("mda.who");
    sessionStorage.setItem("mda.seat", session.classCode + "\n" + session.code);
  }

  async function rejectPass(existing, binding) {
    const next = await MDAPassLock.noteFail(MDAStore, config.storageKeys, binding, existing && existing.passLock);
    if (existing) {
      existing.passLock = next;
      await writeSession(existing);
    }
    startError = next.length >= MDAPassLock.LIMIT ? "小暗號已鎖住。請老師解開。" : "小暗號不對。再錯 " + (MDAPassLock.LIMIT - next.length) + " 次會鎖住。";
    session = null;
    showingFinale = false;
    render();
  }

  async function hydratePlaced() {
    liveChapter = [];
    const block = session.reveals[String(session.chapter)] || { placed: [] };
    const ids = block.placed || [];
    for (let i = 0; i < ids.length; i += 1) {
      const record = recordFor(ids[i]);
      const message = messages().find(function (row) { return row.id === ids[i]; });
      if (!record || !message || record.finalJudgment === "c3") continue;
      const answer = await openField(message.sealed.answer, message.id, "answer");
      liveChapter.push({
        itemId: ids[i],
        claim: record.claim,
        judgment: record.finalJudgment,
        confidence: record.finalConfidence,
        correct: (record.finalJudgment === "c1") === Boolean(answer.truth),
        explanation: answer.credible_reason || ""
      });
    }
  }

  async function beginDayTwo() {
    if (!session || session.day !== 1 || session.phase !== "day") return;
    const period = await MDAPeriod.live(MDAStore, config.storageKeys, session.classCode, Date.now(), verifyState);
    if (!period || period.id !== session.periodId) return;
    const mine = await sessionsFor(session.classCode, session.code, period.id);
    if (mine.some(function (item) { return item.day === 2; })) return;
    const day1 = mine.find(function (item) { return item.day === 1; }) || session;
    const drawn = await drawFor(day1.seed);
    const pass = livePass;
    session = {
      version: 5, classCode: day1.classCode, code: day1.code, periodId: day1.periodId, passSalt: day1.passSalt, passHash: day1.passHash,
      day: 2, sessionId: "s" + hex(crypto.getRandomValues(new Uint8Array(4))), seed: day1.seed,
      startedAt: new Date().toISOString(), closedAt: null, graded: false, phase: "brief",
      chapter: 0, step: 0, itemIds: drawn.day2.slice(), staminaLeft: config.dayStamina,
      trust: day1.trust, parked: {}, records: [], reveals: {}, draft: freshDraft(), summary: null, pinEcho: day1.pinEcho, passLock: day1.passLock || []
    };
    day2Ready = false;
    markLive(pass);
    await flushNow();
    render();
  }

  function handoff() {
    livePass = "";
    liveChapter = [];
    showingFinale = false;
    finaleRows = [];
    sessionStorage.removeItem("mda.live");
    sessionStorage.removeItem("mda.who");
    sessionStorage.removeItem("mda.seat");
    session = null;
    prefillClass = "";
    prefillCode = "";
    startError = "";
    blockMessage = "";
    day2Ready = false;
    render();
  }

  async function openClue(clueId) {
    const draft = session.draft;
    if (!MDALabels.CLUES.some(function (clue) { return clue.id === clueId; })) return;
    if (draft.opened[clueId] || draft.pendingClue) return;
    if (Object.keys(draft.opened).length >= config.maxCluesPerMessage) return;
    if (session.staminaLeft <= 0) { draft.message = "今天的查證點數用完了。"; return; }
    const item = currentItem();
    if (!item || !item.sealed || !item.sealed.clues || !item.sealed.clues[clueId]) return;
    draft.pendingClue = clueId;
    session.staminaLeft -= 1;
    let text = "";
    try {
      text = await openField(item.sealed.clues[clueId], item.id, "clue." + clueId);
    } finally {
      draft.pendingClue = "";
    }
    if (typeof text !== "string" || !text) {
      session.staminaLeft += 1;
      return;
    }
    draft.opened[clueId] = text;
  }

  function saveCurrentDraft() {
    const item = currentItem();
    if (!item || recordFor(item.id)) return;
    const draft = session.draft || {};
    session.parked[item.id] = {
      opened: draft.opened || {},
      pendingJudgment: draft.pendingJudgment || null,
      placement: draft.placement || null
    };
  }

  function markUnfinishedAsHeld() {
    idsOfChapter().forEach(function (id) {
      if (recordFor(id)) return;
      const item = messages().find(function (row) { return row.id === id; });
      const parked = session.parked[id] || {};
      const opened = parked.opened || (currentItem() && currentItem().id === id ? (session.draft.opened || {}) : {});
      session.records.push(MDASession.safeRecord({
        itemId: id,
        claim: item ? item.message : "",
        order: session.itemIds.indexOf(id),
        clues: Object.keys(opened),
        firstJudgment: "c3",
        firstConfidence: 0,
        finalJudgment: "c3",
        finalConfidence: 0,
        reasons: []
      }));
      delete session.parked[id];
    });
  }

  async function submit(judgment, confidence) {
    if (grading) return;
    const item = currentItem();
    if (!item || recordFor(item.id)) return;
    grading = true;
    session.draft.stage = "grading";
    pushRecord(judgment, confidence);
    try {
      const next = goNextOrChapter();
      if (next === "chapter") await finishChapter();
    } finally {
      grading = false;
    }
  }

  async function endChapter() {
    if (grading || !session || session.phase !== "play") return;
    grading = true;
    session.draft.stage = "grading";
    try {
      markUnfinishedAsHeld();
      await finishChapter();
    } finally {
      grading = false;
    }
  }

  function sendNote() {
    const box = document.getElementById("note-box");
    const text = box ? box.value : "";
    const draft = session.draft;
    if (!String(text).trim()) { draft.message = "可以不寫。"; return; }
    if (MDAPii.kind(text)) {
      draft.message = "這句好像有姓名或電話。請不要輸入，這句不會被保存。";
      return;
    }
    const care = MDAHelp.match(text, helpBook);
    if (care.needs_care) {
      draft.needsCare = true;
      draft.needsCareCategory = care.needs_care_category;
      draft.needsCareLevel = care.needs_care_level;
      draft.needsCareTerm = care.needs_care_term;
      draft.needsCareTime = new Date().toISOString();
      draft.message = care.prompt;
      return;
    }
    draft.message = "老編輯收到了。這句不會被留下。";
  }

  async function onAct(act, arg) {
    if (act === "toggle-sound") {
      const next = !MDASound.isMuted();
      MDASound.setMuted(next);
      MDAStore.writeJson(config.storageKeys.sound, next ? "off" : "on");
      render();
      return;
    }
    if (act === "handoff") { handoff(); return; }
    if (!session || grading) return;
    const periodNow = await MDAPeriod.live(MDAStore, config.storageKeys, session.classCode, Date.now(), verifyState);
    if (!periodNow || periodNow.id !== session.periodId) {
      blockMessage = "這一節已經結束，不能再繼續。";
      session = null;
      render();
      return;
    }
    const draft = session.draft;
    if (act === "ready") {
      if (session.phase !== "brief") return;
      session.phase = "play";
      draft.stage = "desk";
    } else if (act === "open-clue") {
      if (session.phase !== "play" || draft.stage === "cabinet" || draft.stage === "place") return;
      await openClue(arg);
    } else if (act === "judge") {
      if (session.phase !== "play" || draft.stage === "cabinet" || draft.stage === "place") return;
      if (arg === "c3") { await submit("c3", 0); }
      else if (arg === "c1" || arg === "c2") { draft.pendingJudgment = arg; draft.stage = "place"; }
      else return;
    } else if (act === "place") {
      if (draft.stage !== "place") return;
      const level = Number(arg);
      if (!(level >= 1 && level <= 4)) return;
      draft.placement = level;
      await submit(draft.pendingJudgment, level);
    } else if (act === "park") {
      if (session.phase !== "play") return;
      const item = currentItem();
      if (!item || recordFor(item.id)) return;
      session.parked[item.id] = { opened: draft.opened, pendingJudgment: draft.pendingJudgment, placement: draft.placement };
      const next = nextUnfinished();
      if (next >= 0 && session.itemIds[next] !== item.id) {
        session.step = next;
        session.draft = freshDraft();
      } else draft.stage = "cabinet";
    } else if (act === "show-cabinet") {
      draft.stage = "cabinet";
    } else if (act === "close-cabinet") {
      draft.stage = recordFor(session.itemIds[session.step]) ? "cabinet" : "desk";
      if (draft.stage === "cabinet") {
        const next = nextUnfinished();
        if (next >= 0) { session.step = next; session.draft = freshDraft(); }
      }
    } else if (act === "resume-park") {
      const parked = session.parked[arg];
      if (!parked) return;
      const current = currentItem();
      if (current && current.id !== arg && !recordFor(current.id)) saveCurrentDraft();
      session.step = session.itemIds.indexOf(arg);
      session.draft = freshDraft();
      session.draft.stage = "desk";
      session.draft.opened = parked.opened || {};
      session.draft.pendingJudgment = parked.pendingJudgment || null;
      session.draft.placement = parked.placement || null;
      delete session.parked[arg];
    } else if (act === "end-chapter") {
      await endChapter();
    } else if (act === "next-chapter") {
      if (session.phase !== "chapter") return;
      const last = (session.chapter + 1) * config.chapterSize >= session.itemIds.length;
      if (last) {
        session.phase = "day";
        session.graded = true;
        session.closedAt = new Date().toISOString();
        day2Ready = session.day === 1;
      } else {
        session.chapter += 1;
        session.step = session.chapter * config.chapterSize;
        session.phase = "play";
        session.draft = freshDraft();
      }
    } else if (act === "day-two") { await beginDayTwo(); return; }
    else if (act === "send-note") { sendNote(); }
    else return;
    await flushNow();
    render();
  }

  app.addEventListener("click", function (event) {
    const button = event.target.closest("[data-act]");
    if (!button || button.disabled) return;
    onAct(button.getAttribute("data-act"), button.getAttribute("data-arg"));
  });
  app.addEventListener("submit", function (event) {
    if (!event.target || event.target.id !== "start-form") return;
    event.preventDefault();
    const form = event.target;
    enterDesk(form.querySelector("#class-code").value, form.querySelector("#seat-code").value, form.querySelector("#pass-code").value);
  });
  window.addEventListener("popstate", function () {
    if (session && session.phase === "play") history.pushState({ mda: 1 }, "", location.pathname);
    render();
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
