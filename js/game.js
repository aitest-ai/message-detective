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
  const app = document.getElementById("app");
  const { el } = MDADom;
  const CLUE_IDS = { source: true, date: true, other_media: true, image_search: true };
  let config;
  let bank;
  let scripts;
  let rules;
  let reasons;
  let helpBook;
  let session = null;
  let loadError = "";
  let blockMessage = "";
  let prefillClass = "";
  let prefillCode = "";
  let startError = "";
  let lastFocusKey = "";
  let reveal = null;
  let day2Ready = false;
  let rev = 0;
  let writeQueue = Promise.resolve();

  function freshDraft() {
    return {
      plan: [], cursor: 0, stage: "read", pendingJudgment: null, pendingConfidence: null,
      firstJudgment: null, firstConfidence: null, reasons: [], message: "", opened: {},
      confidenceAsked: false, editorTurns: 0, blockedCount: 0, pleading: 0, frustration: false,
      needsCare: false, needsCareCategory: "", needsCareLevel: "", needsCareTerm: "",
      needsCareTime: "", noteMode: "", carePrompt: "", lastCoach: ""
    };
  }

  async function boot() {
    try {
      const loaded = await Promise.all([
        fetch("/data/config.json").then(okJson),
        fetch("/data/question-bank.json").then(okJson),
        fetch("/data/editor-scripts.json").then(okJson),
        fetch("/data/checker-rules.json").then(okJson),
        fetch("/data/revision-reasons.json").then(okJson),
        fetch("/data/help-keywords.json").then(okJson)
      ]);
      config = loaded[0];
      bank = loaded[1];
      scripts = loaded[2];
      rules = loaded[3];
      reasons = loaded[4];
      helpBook = loaded[5];
      if (config.modelJudge) loadError = "這個版本不使用模型。";
      const nav = performance.getEntriesByType("navigation")[0];
      const reload = Boolean(nav && nav.type === "reload");
      if (!reload) sessionStorage.removeItem("mda.live");
      if (reload && sessionStorage.getItem("mda.live") === "1") {
        const who = String(sessionStorage.getItem("mda.who") || "").split("\n");
        const mine = await sessionsFor(who[0] || "", who[1] || "");
        session = pickSession(mine);
        day2Ready = Boolean(session && session.day === 1 && session.graded && !mine.some(function (item) { return item.day === 2; }));
        if (!session) blockMessage = "這筆紀錄對不上，不能繼續作答，也不能結案。";
        else {
          await resumeOpened();
          await refreshReveal();
        }
      }
    } catch (err) {
      loadError = "題庫讀取失敗。請用網址開啟，不要直接點開檔案。";
    }
    if (location.hash) history.replaceState({ mda: 1 }, "", location.pathname);
    render();
  }

  function okJson(res) {
    if (!res.ok) throw new Error("bad");
    return res.json();
  }

  function flushNow() {
    if (!session) return writeQueue;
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

  function messages() { return bank.messages; }
  function currentItem() {
    if (!session) return null;
    return messages().find(function (item) { return item.id === session.itemIds[session.index]; }) || null;
  }

  async function sessionsFor(classCode, code) {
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
      if (!(await verifyState(MDASession.canon(item), item.mac))) continue;
      seen.add(item.sessionId);
      out.push(item);
    }
    return out;
  }

  function pickSession(list) {
    const day2 = list.find(function (item) { return item.day === 2; });
    if (day2) return day2;
    return list.find(function (item) { return item.day === 1; }) || null;
  }

  async function resumeOpened() {
    if (!session || session.phase !== "verify") return;
    const item = currentItem();
    if (!item) return;
    const ids = session.draft.plan.slice(0, session.draft.cursor + 1);
    for (let i = 0; i < ids.length; i += 1) await openClue(item, ids[i]);
  }

  async function openClue(item, clueId) {
    if (!item || !CLUE_IDS[clueId]) return "";
    const draft = session.draft;
    if (!draft || draft.plan.indexOf(clueId) === -1 || draft.plan.length > config.stamina) return "";
    draft.opened = draft.opened || {};
    if (!draft.opened[clueId]) {
      const text = await openField(item.sealed.clues[clueId], item.id, "clue." + clueId);
      if (typeof text !== "string") return "";
      draft.opened[clueId] = text;
    }
    return draft.opened[clueId];
  }

  async function publishedNow() {
    const box = MDAStore.readJson(config.storageKeys.published, null);
    if (!box || box.published !== true || typeof box.mac !== "string") return false;
    return verifyState(MDASession.publishedText(), box.mac);
  }

  async function refreshReveal() {
    reveal = null;
    if (!session || !session.graded) return;
    if (!(await publishedNow())) return;
    const packed = await MDAGrade.details(session, messages(), openField, config);
    reveal = packed.rows;
  }

  function render() {
    const y = window.scrollY;
    const key = session ? session.phase + ":" + session.index + ":" + (session.draft && session.draft.stage) + ":" + (session.draft && session.draft.noteMode) + ":" + (reveal ? "r" : "") : (blockMessage ? "block" : "start");
    const same = key === lastFocusKey;
    MDADom.clear(app);
    let node;
    if (loadError) node = screenMessage(loadError);
    else if (blockMessage && !session) node = screenBlocked();
    else if (!session) node = screenStart();
    else if (session.phase === "brief") node = screenBrief();
    else if (session.phase === "dash" && session.graded) node = screenDash();
    else node = screenCase();
    app.appendChild(node);
    if (!same) {
      lastFocusKey = key;
      window.scrollTo(0, 0);
      const heading = node.querySelector("h1");
      if (heading) { heading.tabIndex = -1; heading.focus(); }
    } else window.scrollTo(0, y);
  }

  function screenMessage(text) {
    return el("div", { class: "shell", "data-screen": "error" }, [
      el("header", { class: "topbar" }, [el("p", { class: "brand", text: "訊息偵探社" })]),
      el("h1", { text: "訊息偵探社" }),
      el("p", { class: "alert", role: "alert", text: text })
    ]);
  }

  function screenBlocked() {
    return el("div", { class: "shell", "data-screen": "blocked" }, [
      el("header", { class: "topbar" }, [el("p", { class: "brand", text: "訊息偵探社" })]),
      el("main", { class: "main" }, [
        el("h1", { text: "這筆紀錄不能用" }),
        el("p", { class: "alert", role: "alert", text: blockMessage }),
        el("button", { class: "primary", type: "button", "data-act": "handoff", text: "交給下一位" })
      ])
    ]);
  }

  function screenStart() {
    const town = (bank && bank.meta && bank.meta.town) || "青禾鎮";
    return el("div", { class: "shell", "data-screen": "start" }, [
      el("header", { class: "hero topbar" }, [
        el("p", { class: "eyebrow", text: town }),
        el("h1", { text: "訊息偵探社：信心下注" }),
        el("p", { class: "lead", text: "你是見習偵探。先讀轉傳訊息，再決定查什麼、押多少信心。這裡不收姓名，也不收照片。" })
      ]),
      el("form", { id: "start-form", autocomplete: "off" }, [
        el("label", { for: "class-code", text: "班級代號" }),
        el("input", { id: "class-code", class: "text-input", type: "text", inputmode: "numeric", maxlength: "4", pattern: "\\d{2,4}", autocomplete: "off", spellcheck: "false", value: prefillClass }),
        el("p", { class: "help", text: "只填 2 到 4 位數字，例如 501。不要填班級全名或老師姓名。" }),
        el("label", { for: "seat-code", text: "座號" }),
        el("input", { id: "seat-code", class: "text-input", type: "text", inputmode: "numeric", maxlength: "3", pattern: "\\d{1,3}", autocomplete: "off", spellcheck: "false", value: prefillCode }),
        el("p", { class: "help", text: "只填 1 到 3 位數字，例如 7 或 15。不要填姓名或英文。07 和 7 會被當成不同座號。" }),
        startError ? el("p", { class: "alert", role: "alert", text: startError }) : null,
        el("button", { class: "primary", type: "submit", text: "開始或繼續" })
      ]),
      el("p", { class: "help", text: "紀錄只留在這台裝置。打開頁面不會直接看到上一個人的進度，要輸入自己的班級和座號才會接回去。同一組座號做完就不能重答。" })
    ]);
  }

  function screenBrief() {
    return el("div", { class: "shell", "data-screen": "brief" }, [
      topbar(),
      el("main", { class: "main" }, [
        el("h1", { text: "第 " + session.day + " 天的案件" }),
        el("p", { text: "今天有 " + session.itemIds.length + " 則轉傳訊息。每一則有 " + config.stamina + " 點查證體力。" }),
        el("p", { text: "先選可信、不可信或需再查，並押 1 到 4 枚。再決定要查的線索。做完可以看到自己的信心和整體分數。每一題的對錯要等老師公布。" }),
        el("p", { text: "答對加上所押枚數；答錯扣掉。押 " + config.overconfidentAt + " 枚或更多又答錯，扣兩倍。需再查不加不減。畫面顯示的金幣最低是 0。" }),
        el("p", { text: "1 枚約 55%，2 枚約 70%，3 枚約 85%，4 枚約 95%。Brier 分數越接近 0，表示信心和實際對錯越合拍。" }),
        el("button", { class: "primary", type: "button", "data-act": "ready", text: "我準備好了" })
      ])
    ]);
  }

  function topbar() {
    const bits = [el("p", { class: "brand", text: "訊息偵探社" })];
    if (session) {
      bits.push(el("p", { text: "班級 " + session.classCode + "・座號 " + session.code }));
      bits.push(el("p", { text: "第 " + session.day + " 天" }));
      if (session.phase !== "brief" && session.phase !== "dash") {
        bits.push(el("p", { text: "第 " + (session.index + 1) + " 則，共 " + session.itemIds.length + " 則" }));
        bits.push(el("p", { text: "查證體力還有 " + Math.max(0, config.stamina - session.draft.plan.length) + " 點" }));
        bits.push(el("p", { text: "金幣 " + session.startingCoins + "（結案前不結算）" }));
      }
    }
    return el("header", { class: "topbar" }, bits);
  }

  function screenCase() {
    const item = currentItem();
    if (!item) return screenMessage("這一天的題目讀不到。");
    const main = [
      el("h1", { text: "第 " + (session.index + 1) + " 則，共 " + session.itemIds.length + " 則" }),
      el("p", { class: "fiction", text: "教學用虛構訊息" }),
      el("p", { class: "help", text: "轉傳者：" + item.forwarded_by }),
      el("p", { class: "claim", text: item.message })
    ];
    const figure = el("figure", { class: "art" });
    MDAArt.mount(figure, item.scene);
    figure.appendChild(el("figcaption", { text: item.has_image ? item.image_desc : "這則訊息沒有附圖" }));
    main.push(figure);
    if (session.draft.message) main.push(el("p", { class: "alert", role: "alert", text: session.draft.message }));
    main.push(stageBlock(item));
    main.push(noteBox());
    return el("div", { class: "shell", "data-screen": session.phase, "data-stage": session.draft.stage || "", "data-item": item.id }, [
      topbar(),
      el("div", { class: "layout" }, [el("main", { class: "main" }, main), coachBox()])
    ]);
  }

  function stageBlock(item) {
    const stage = session.draft.stage;
    if (stage === "read") return el("section", {}, [el("button", { class: "primary", type: "button", "data-act": "read-done", text: "我讀完了" })]);
    if (stage === "bet" || stage === "revise") return judgeBlock(stage === "revise");
    if (stage === "plan") return planBlock();
    if (stage === "verify") return verifyBlock(item);
    if (stage === "reflect") return el("section", {}, [
      el("h2", { text: "查完了" }),
      seen(item),
      el("button", { class: "primary", type: "button", "data-act": "to-review", text: "看我的最終判斷" })
    ]);
    if (stage === "review") return reviewBlock();
    return el("section", {}, [
      el("h2", { text: "這則已經送出" }),
      el("p", { text: "不能再改。每一題的對錯要等老師公布。" }),
      el("button", {
        class: "primary", type: "button",
        "data-act": session.index + 1 >= session.itemIds.length ? "close-case" : "next-item",
        text: session.index + 1 >= session.itemIds.length ? "結束今天並看校準" : "下一則訊息"
      })
    ]);
  }

  function planBlock() {
    const draft = session.draft;
    const full = draft.plan.length >= config.stamina;
    return el("section", {}, [
      el("h2", { text: "排出要查的順序" }),
      el("p", { text: full ? "體力用完了。可以確定順序，或拿掉一項再排。" : "每項 1 點，最多 " + config.stamina + " 項。" }),
      el("div", { class: "choice-grid" }, MDALabels.CLUES.map(function (clue) {
        const used = draft.plan.indexOf(clue.id) !== -1;
        return el("button", {
          class: "choice" + (used ? " is-on" : ""), type: "button", "data-act": "add", "data-arg": clue.id,
          disabled: used || full, "aria-pressed": used ? "true" : "false",
          text: used ? clue.label + "（已排入）" : clue.label
        });
      })),
      orderList(),
      el("button", { class: "primary", type: "button", "data-act": "confirm-plan", text: "確定這個順序" })
    ]);
  }

  function orderList() {
    const list = el("ol", { class: "order" });
    session.draft.plan.forEach(function (id, index) {
      list.appendChild(el("li", {}, [
        el("span", { text: (index + 1) + ". " + MDALabels.clueLabel(id) }),
        el("button", { class: "ghost", type: "button", "data-act": "remove", "data-arg": String(index), text: "移掉" })
      ]));
    });
    return session.draft.plan.length ? list : el("p", { class: "help", text: "還沒有排入線索。" });
  }

  function verifyBlock(item) {
    const draft = session.draft;
    const current = draft.plan[draft.cursor];
    const past = el("ul", { class: "read" });
    draft.plan.slice(0, draft.cursor).forEach(function (id) {
      past.appendChild(el("li", {}, [el("strong", { text: MDALabels.clueLabel(id) }), el("span", { text: "：" + (draft.opened[id] || "") })]));
    });
    const last = draft.cursor >= draft.plan.length - 1;
    return el("section", {}, [
      el("h2", { text: "正在看第 " + (draft.cursor + 1) + " 項，共 " + draft.plan.length + " 項" }),
      past.childNodes.length ? past : null,
      el("article", { class: "clue" }, [
        el("h3", { text: MDALabels.clueLabel(current) }),
        el("p", { text: draft.opened[current] || "" })
      ]),
      el("button", { class: "primary", type: "button", "data-act": "next-clue", text: last ? "查完了" : "看下一項線索" })
    ]);
  }

  function seen() {
    if (!session.draft.plan.length) return el("p", { class: "help", text: "這則你沒有查線索。" });
    const list = el("ul", { class: "read" });
    session.draft.plan.forEach(function (id) {
      list.appendChild(el("li", {}, [el("strong", { text: MDALabels.clueLabel(id) }), el("span", { text: "：" + (session.draft.opened[id] || "") })]));
    });
    return list;
  }

  function choiceButton(code) {
    const on = session.draft.pendingJudgment === code;
    return el("button", {
      class: "choice opt-" + code + (on ? " is-on" : ""), type: "button", "data-act": "pick-judge", "data-arg": code,
      "aria-pressed": on ? "true" : "false", text: (on ? "已選 " : "") + "「" + MDALabels.judgmentLabel(code) + "」"
    });
  }

  function coinButtons() {
    const wrap = el("div", { class: "coin-grid" });
    [1, 2, 3, 4].forEach(function (level) {
      const on = session.draft.pendingConfidence === level;
      wrap.appendChild(el("button", {
        class: "choice" + (on ? " is-on" : ""), type: "button", "data-act": "pick-coin", "data-arg": String(level),
        "aria-pressed": on ? "true" : "false",
        text: (on ? "已選 " : "") + level + " 枚・約 " + MDAScore.percentLabel(level, config) + "%"
      }));
    });
    return wrap;
  }

  function judgeBlock(revising) {
    return el("section", {}, [
      el("h2", { text: revising ? "修改最終判斷" : "先下初步判斷" }),
      el("div", { class: "choice-grid" }, [choiceButton("c1"), choiceButton("c2"), choiceButton("c3")]),
      coinButtons(),
      revising ? reasonBox() : null,
      el("button", { class: "primary", type: "button", "data-act": revising ? "save-final" : "save-first", text: revising ? "確定最終判斷" : "記下初步判斷" }),
      revising ? el("button", { class: "ghost", type: "button", "data-act": "back-review", text: "回到上一步" }) : null
    ]);
  }

  function reasonBox() {
    const box = el("fieldset", { class: "reasons" }, [el("legend", { text: "為什麼要改？（可複選）" })]);
    reasons.options.forEach(function (option) {
      const input = el("input", { type: "checkbox", name: "reason", value: option.id });
      if (session.draft.reasons.indexOf(option.id) !== -1) input.checked = true;
      box.appendChild(el("label", { class: "check" }, [input, el("span", { text: option.text })]));
    });
    return box;
  }

  function reviewBlock() {
    const draft = session.draft;
    return el("section", {}, [
      el("h2", { text: "最終判斷" }),
      el("p", { text: "目前是「" + MDALabels.judgmentLabel(draft.firstJudgment) + "」，" + draft.firstConfidence + " 枚。" }),
      el("button", { class: "primary", type: "button", "data-act": "keep", text: "維持這個判斷" }),
      el("button", { class: "ghost", type: "button", "data-act": "go-revise", text: "我要修改" })
    ]);
  }

  function noteBox() {
    return el("section", { class: "note" }, [
      el("label", { for: "note-box", text: "想跟老編輯說一句（可以不寫）" }),
      el("textarea", { id: "note-box", maxlength: "200" }),
      el("button", { class: "ghost", type: "button", "data-act": "send-note", text: "送出這句" }),
      el("p", { class: "help", text: "這句不會被存成原文。不要寫真名或電話。" })
    ]);
  }

  function coachVars() {
    const draft = session.draft;
    const label = function (code) { return MDALabels.judgmentLabel(code); };
    const first = draft.plan[0];
    return {
      X: first ? (scripts.clue_names[first] || MDALabels.clueLabel(first)) : "",
      initial_judgment: label(draft.firstJudgment || draft.pendingJudgment),
      initial_confidence: draft.firstConfidence || draft.pendingConfidence || "",
      current_judgment: label(draft.pendingJudgment || draft.firstJudgment),
      current_confidence: draft.pendingConfidence || draft.firstConfidence || "",
      from_judgment: label(draft.firstJudgment),
      to_judgment: label(draft.pendingJudgment),
      from_confidence: draft.firstConfidence || "",
      to_confidence: draft.pendingConfidence || "",
      stamina_left: Math.max(0, config.stamina - draft.plan.length)
    };
  }

  function coachSlot() {
    const draft = session.draft;
    if (draft.noteMode === "care") return "care";
    if (draft.noteMode === "ask_truth" || draft.noteMode === "authority_claim" || draft.noteMode === "distress") return draft.noteMode;
    if (draft.stage === "read") return "plan.first_read";
    if (draft.stage === "bet") return draft.pendingJudgment ? "plan.initial_bet" : "plan.first_read";
    if (draft.stage === "plan") {
      if (!draft.plan.length) return "plan.open";
      if (draft.plan.length >= 3) return "plan.skip";
      return "plan.why_first";
    }
    if (draft.stage === "verify") return "investigating.after_clue";
    if (draft.stage === "reflect") return "investigating.confidence_check";
    if (draft.stage === "revise") return "investigating.change_reason";
    if (draft.stage === "review") return draft.firstJudgment === "c3" ? "investigating.still_unsure" : "investigating.no_change";
    return "plan.open";
  }

  function coachContext(slot, vars) {
    const draft = session.draft;
    const planned = draft.plan.slice();
    if (slot === "plan.why_first" && planned[0]) planned.push(planned[0]);
    return {
      phase: slot.indexOf("plan.") === 0 ? "plan" : "investigating",
      answer_revealed: false,
      message_id: currentItem() ? currentItem().id : "",
      message_text: currentItem() ? currentItem().message : "",
      clues_checked: draft.plan.slice(0, draft.stage === "verify" ? draft.cursor + 1 : draft.plan.length).map(function (id) {
        return { clue: id, found: draft.opened[id] || "" };
      }),
      planned_clues: planned,
      stamina_left: Math.max(0, config.stamina - draft.plan.length),
      student_input: "",
      flag: null,
      vars: vars
    };
  }

  function fill(template, vars) {
    return String(template || "").replace(/\{\{(\w+)\}\}/g, function (_, name) {
      return vars[name] == null ? "" : String(vars[name]);
    });
  }

  function showLine(slot, vars, ctx) {
    if (slot === "care") return { text: session.draft.carePrompt, slot: slot, variantIndex: 0, blocked: false };
    if (slot === "ask_truth" || slot === "authority_claim" || slot === "distress") {
      const line = scripts.special[slot];
      const checked = MDAChecker.check(line, Object.assign({}, ctx, {
        student_input: slot === "ask_truth" ? "這是真的嗎" : slot === "distress" ? "我要哭了" : "老師說可以",
        flag: null
      }), rules, null);
      return { text: checked.pass ? line : checked.fallback, slot: slot, variantIndex: 0, blocked: !checked.pass, hits: checked.violations };
    }
    const def = scripts.slots[slot];
    const index = session.index % def.variants.length;
    const line = fill(def.variants[index], vars);
    const checked = MDAChecker.check(line, ctx, rules, null);
    return { text: checked.pass ? line : checked.fallback, original: line, slot: slot, variantIndex: index, blocked: !checked.pass, hits: checked.violations };
  }

  function rememberCoach(shown) {
    const key = shown.slot + "|" + shown.variantIndex + "|" + shown.text;
    if (session.draft.lastCoach === key) return;
    session.draft.lastCoach = key;
    session.draft.editorTurns += 1;
    if (shown.blocked) {
      session.draft.blockedCount += 1;
      const list = MDAStore.readJson(config.storageKeys.checkerLog, []);
      list.push({
        anon_id: session.code,
        message_id: currentItem() ? currentItem().id : "",
        phase: shown.slot.indexOf("plan.") === 0 ? "plan" : "investigating",
        script_slot: shown.slot,
        variant_index: shown.variantIndex,
        blocked_text: shown.original || shown.text,
        rules_hit: (shown.hits || []).map(function (hit) { return hit.rule + ":" + hit.detail; }).join(";"),
        fallback_text: shown.text,
        time: new Date().toISOString()
      });
      MDAStore.writeJson(config.storageKeys.checkerLog, list);
    }
  }

  function coachBox() {
    const slot = coachSlot();
    const vars = coachVars();
    const shown = showLine(slot, vars, coachContext(slot, vars));
    if (slot === "investigating.confidence_check") session.draft.confidenceAsked = true;
    rememberCoach(shown);
    const face = el("div", { class: "coach-face", "aria-hidden": "true" });
    MDAArt.mountEditor(face);
    return el("aside", { class: "coach", "aria-label": "老編輯" }, [
      face,
      el("div", {}, [
        el("p", { class: "coach-name", text: "老編輯" }),
        el("p", { class: "coach-line", "data-reflection": slot === "investigating.confidence_check" ? "once" : "no", text: shown.text }),
        el("p", { class: "sr-only", "aria-live": "polite", text: "老編輯說：" + shown.text }),
        session.draft.noteMode ? el("button", { class: "ghost", type: "button", "data-act": "ack-note", text: "我知道了，繼續" }) : null
      ])
    ]);
  }

  function bucketText(bucket) {
    if (!bucket || bucket.state === "empty") return "還沒有";
    if (bucket.state === "hidden") return "只有 1 題，不顯示";
    return bucket.correct + "／" + bucket.total;
  }

  function screenDash() {
    const summary = session.summary || { buckets: {}, unsure: { count: 0, total: 0 }, bias: { label: "", note: "" }, brierState: "none" };
    const bars = el("div", { class: "bars" });
    [1, 2, 3, 4].forEach(function (level) {
      const bucket = summary.buckets[level] || { state: "empty" };
      const pct = bucket.state === "show" && bucket.total ? Math.round((bucket.correct / bucket.total) * 100) : 0;
      bars.appendChild(el("div", { class: "bar-row" }, [
        el("span", { class: "bar-label", text: level + " 枚" }),
        bar(pct),
        el("span", { class: "bar-num", text: bucketText(bucket) })
      ]));
    });
    const unsure = summary.unsure || { count: 0, total: 0 };
    const unsurePct = unsure.total ? Math.round((unsure.count / unsure.total) * 100) : 0;
    let brierText = "這次沒有可計算的 Brier。";
    if (summary.brierState === "hidden") brierText = "可計分的只有 1 題，不顯示 Brier，避免從分數反推這一題。";
    else if (summary.brierState === "show" && summary.brier != null) brierText = MDAScore.formatBrier(summary.brier);
    const list = el("ol", { class: "results" });
    if (reveal) reveal.forEach(function (row) { list.appendChild(resultItem(row)); });
    const main = [
      el("h1", { text: "今天的校準" }),
      el("p", { text: "班級 " + session.classCode + "・座號 " + session.code + "・第 " + session.day + " 天" }),
      el("p", { text: coinsLine(summary) }),
      el("h2", { text: "各信心等級答對比例" }),
      el("p", { class: "help", text: "某一格如果只有 1 題，就不顯示對錯，避免從那一格推出那一題。" }),
      bars,
      el("h2", { text: "需再查" }),
      el("p", { text: unsure.count + "／" + unsure.total + "（" + unsurePct + "%）。這些不加不減金幣，也不計入 Brier。" }),
      el("h2", { text: "偏向" }),
      el("p", { class: "bias", text: summary.bias ? summary.bias.label : "" }),
      el("p", { text: summary.bias ? summary.bias.note : "" }),
      el("h2", { text: "Brier 分數" }),
      el("p", { class: "brier", text: brierText }),
      el("p", { text: "這個分數越接近 0，表示你的信心和實際對錯越合拍。可計分的題少於 2 則時不顯示。" })
    ];
    if (reveal) {
      main.push(el("h2", { text: "每一則" }));
      main.push(list);
    } else {
      main.push(el("p", { class: "help", text: "每一題的對錯和說明，要等老師在教師頁按「公布解答」。這裡只看整體，不列出每一題。" }));
    }
    main.push(el("aside", { class: "coach" }, [
      el("p", { class: "coach-name", text: "老編輯" }),
      el("p", { class: "coach-line", text: dashCoach(summary) })
    ]));
    if (day2Ready) main.push(el("button", { class: "primary", type: "button", "data-act": "day-two", text: "進行第二天" }));
    else if (session.day === 2) main.push(el("p", { text: "兩天的案件都結束了。這個座號不能再重答。" }));
    else main.push(el("p", { text: "這一天已經結束，不能再重答。" }));
    main.push(el("button", { class: "ghost", type: "button", "data-act": "handoff", text: "交給下一位" }));
    return el("div", { class: "shell", "data-screen": "dash" }, [topbar(), el("main", { class: "main" }, main)]);
  }

  function coinsLine(summary) {
    if (!summary || summary.coinsState === "hidden") return "可計分的只有 1 題，暫不顯示金幣，避免從這一題推出對錯。";
    const shown = summary.coinsShown == null ? session.startingCoins : summary.coinsShown;
    return "金幣從 " + session.startingCoins + " 變成 " + shown + "。畫面最低顯示 0。";
  }

  function groupText(summary, levels) {
    let correct = 0;
    let total = 0;
    levels.forEach(function (level) {
      const bucket = summary.buckets && summary.buckets[level];
      if (!bucket || bucket.state !== "show") return;
      correct += bucket.correct;
      total += bucket.total;
    });
    if (total < 2) return "題太少";
    return Math.round(100 * correct / total) + "%";
  }

  function dashCoach(summary) {
    const unsure = summary.unsure || { count: 0, total: 0 };
    let slot = "close.dash.calibration";
    if (unsure.total && unsure.count / unsure.total >= 0.5) slot = "close.dash.unsure_heavy";
    else if (summary.bias && (summary.bias.code === "c1" || summary.bias.code === "c2")) slot = "close.dash.one_direction";
    const line = fill(scripts.slots[slot].variants[0], {
      hi_acc: groupText(summary, [3, 4]),
      lo_acc: groupText(summary, [1, 2]),
      dominant_judgment: summary.bias && summary.bias.code === "c1" ? "可信" : "不可信"
    });
    const checked = MDAChecker.check(line, { phase: "close", answer_revealed: true, student_input: "", clues_checked: [], planned_clues: [], stamina_left: 0 }, rules, null);
    return checked.pass ? line : checked.fallback;
  }

  function resultItem(row) {
    let mark = "你選了需再查";
    let klass = "mark-hold";
    if (row.judgment !== "c3") {
      mark = row.correct ? "你的判斷答對了" : "你的判斷答錯了";
      klass = row.correct ? "mark-hit" : "mark-miss";
    }
    return el("li", {}, [
      el("p", { class: "fiction", text: "教學用虛構訊息" }),
      el("p", { class: "claim", text: row.claim }),
      el("p", {}, [el("span", { class: klass, text: mark })]),
      el("p", { text: "最終：「" + MDALabels.judgmentLabel(row.judgment) + "」，" + row.confidence + " 枚" }),
      row.explanation ? el("p", { text: row.explanation }) : null
    ]);
  }

  function bar(pct) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 100 16");
    svg.setAttribute("class", "bar-svg");
    const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    bg.setAttribute("class", "bar-bg"); bg.setAttribute("width", "100"); bg.setAttribute("height", "16");
    const fg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    fg.setAttribute("class", "bar-fg"); fg.setAttribute("width", String(pct)); fg.setAttribute("height", "16");
    svg.appendChild(bg); svg.appendChild(fg);
    return svg;
  }

  function pushRecord(finalJudgment, finalConfidence, reasonIds) {
    const draft = session.draft;
    session.records.push(MDASession.safeRecord({
      itemId: currentItem().id,
      claim: currentItem().message,
      order: session.index,
      clues: draft.plan.slice(),
      firstJudgment: draft.firstJudgment,
      firstConfidence: draft.firstConfidence,
      finalJudgment: finalJudgment,
      finalConfidence: finalConfidence,
      reasons: reasonIds,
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
    session.phase = "locked";
    session.draft.stage = "locked";
  }

  function markLive() {
    sessionStorage.setItem("mda.live", "1");
    sessionStorage.setItem("mda.who", session.classCode + "\n" + session.code);
  }

  async function enterCode(classRaw, raw) {
    const classCode = String(classRaw || "").trim();
    const code = String(raw || "").trim();
    prefillClass = classCode;
    prefillCode = code;
    blockMessage = "";
    if (!MDACodes.classOk(classCode) || !MDACodes.seatOk(code)) {
      startError = "班級代號要 2 到 4 位數字，例如 501。座號只要 1 到 3 位數字，例如 7。不要填姓名。";
      session = null;
      render();
      return;
    }
    startError = "";
    const mine = await sessionsFor(classCode, code);
    const existing = pickSession(mine);
    if (existing) {
      session = existing;
      day2Ready = Boolean(existing.day === 1 && existing.graded && !mine.some(function (item) { return item.day === 2; }));
      markLive();
      await resumeOpened();
      await refreshReveal();
      render();
      return;
    }
    if (leftover(classCode, code)) {
      blockMessage = "這筆紀錄對不上，不能繼續作答，也不能結案。";
      session = null;
      render();
      return;
    }
    const seed = randomHex(8);
    const drawn = await splitDays(messages(), seed);
    session = {
      version: 4, classCode: classCode, code: code, day: 1, sessionId: "s" + randomHex(4),
      seed: seed, startedAt: new Date().toISOString(), closedAt: null, graded: false,
      phase: "brief", index: 0, itemIds: drawn.day1.slice(), startingCoins: config.startingCoins,
      records: [], draft: freshDraft(), summary: null
    };
    day2Ready = false;
    reveal = null;
    markLive();
    history.pushState({ mda: 1 }, "", location.pathname);
    await flushNow();
    render();
  }

  function leftover(classCode, code) {
    const history = MDAStore.readJson(config.storageKeys.history, []);
    const current = MDAStore.readJson(config.storageKeys.current, null);
    const list = history.slice();
    if (current) list.push(current);
    return list.some(function (item) {
      return item && item.classCode === classCode && item.code === code;
    });
  }

  async function beginDayTwo() {
    if (!session || !session.graded || session.day !== 1) return;
    const mine = await sessionsFor(session.classCode, session.code);
    if (mine.some(function (item) { return item.day === 2; })) return;
    const day1 = mine.find(function (item) { return item.day === 1 && item.graded; });
    if (!day1) return;
    const drawn = await splitDays(messages(), day1.seed);
    session = {
      version: 4, classCode: day1.classCode, code: day1.code, day: 2, sessionId: "s" + randomHex(4),
      seed: day1.seed, startedAt: new Date().toISOString(), closedAt: null, graded: false,
      phase: "brief", index: 0, itemIds: drawn.day2.slice(), startingCoins: config.startingCoins,
      records: [], draft: freshDraft(), summary: null
    };
    day2Ready = false;
    reveal = null;
    markLive();
    await flushNow();
    render();
  }

  function handoff() {
    sessionStorage.removeItem("mda.live");
    sessionStorage.removeItem("mda.who");
    session = null;
    reveal = null;
    day2Ready = false;
    prefillClass = "";
    prefillCode = "";
    startError = "";
    blockMessage = "";
    render();
  }

  function sendNote() {
    const box = document.getElementById("note-box");
    const text = box ? box.value : "";
    const draft = session.draft;
    if (!String(text).trim()) {
      draft.message = "可以不寫。";
      return;
    }
    if (MDAPii.kind(text)) {
      draft.noteMode = "";
      draft.message = "這句好像有姓名或電話。請不要輸入真名或電話，這句不會被保存。";
      return;
    }
    const care = MDAHelp.match(text, helpBook);
    const signal = MDAChecker.classifyInput(text, rules);
    if (care.needs_care) {
      draft.needsCare = true;
      draft.needsCareCategory = care.needs_care_category;
      draft.needsCareLevel = care.needs_care_level;
      draft.needsCareTerm = care.needs_care_term;
      draft.needsCareTime = new Date().toISOString();
      draft.noteMode = "care";
      draft.carePrompt = care.prompt;
      draft.message = "";
    } else if (signal === "ask_truth" || signal === "authority_claim" || signal === "distress" || signal === "safety") {
      draft.noteMode = signal === "safety" ? "care" : signal;
      if (signal === "safety") draft.carePrompt = rules.fallback.safety;
      if (signal === "distress") draft.frustration = true;
      draft.message = "";
    } else draft.message = "老編輯收到了。這句不會被留下。";
    if (signal === "ask_truth" || text.indexOf("拜託") !== -1) draft.pleading += 1;
    if (signal === "distress") draft.frustration = true;
  }

  async function closeCase() {
    if (!session || session.graded) return;
    const macOk = await verifyState(MDASession.canon(session), session.mac);
    if (!macOk) {
      blockMessage = "這筆紀錄對不上，不能繼續作答，也不能結案。";
      session = null;
      reveal = null;
      render();
      return;
    }
    if (MDASession.validateClose(session, config.messagesPerDay)) return;
    const packed = await MDAGrade.details(session, messages(), openField, config);
    const scoreRows = packed.rows.map(function (row) {
      return { judgment: row.judgment, confidence: row.confidence, correct: row.correct };
    });
    session.summary = MDAScore.studentSummary(scoreRows, config, packed.actual);
    session.records = session.records.map(function (record) { return MDASession.safeRecord(record); });
    session.graded = true;
    session.closedAt = new Date().toISOString();
    session.phase = "dash";
    session.draft = freshDraft();
    session.draft.stage = "locked";
    day2Ready = session.day === 1;
    await flushNow();
    await refreshReveal();
    render();
  }

  function randomHex(size) {
    const bytes = new Uint8Array(size);
    crypto.getRandomValues(bytes);
    return Array.from(bytes).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  }

  function canPlan() {
    return session && !session.graded && session.draft && session.draft.stage === "plan";
  }

  async function onAct(act, arg) {
    if (act === "handoff") { handoff(); return; }
    if (!session) return;
    const draft = session.draft;
    if (act === "ready") {
      if (session.phase !== "brief" || session.graded) return;
      session.phase = "read";
      draft.stage = "read";
    } else if (act === "day-two") { await beginDayTwo(); return; }
    else if (act === "read-done") {
      if (draft.stage !== "read" || session.graded) return;
      session.phase = "bet";
      draft.stage = "bet";
    } else if (act === "add") {
      if (!canPlan() || !CLUE_IDS[arg] || draft.plan.indexOf(arg) !== -1 || draft.plan.length >= config.stamina) return;
      draft.plan.push(arg);
    } else if (act === "remove") {
      const index = Number(arg);
      if (!canPlan() || !Number.isInteger(index) || index < 0 || index >= draft.plan.length) return;
      draft.plan.splice(index, 1);
    } else if (act === "confirm-plan") {
      if (!canPlan() || draft.plan.length > config.stamina) return;
      if (!draft.plan.length) { draft.stage = "reflect"; session.phase = "reflect"; }
      else {
        draft.cursor = 0;
        session.phase = "verify";
        draft.stage = "verify";
        await openClue(currentItem(), draft.plan[0]);
      }
    } else if (act === "next-clue") {
      if (draft.stage !== "verify" || session.graded || draft.plan.length > config.stamina) return;
      if (draft.cursor < draft.plan.length - 1 && draft.cursor + 1 < config.stamina) {
        draft.cursor += 1;
        await openClue(currentItem(), draft.plan[draft.cursor]);
      } else {
        session.phase = "reflect";
        draft.stage = "reflect";
      }
    } else if (act === "pick-judge") {
      if (draft.stage !== "bet" && draft.stage !== "revise") return;
      if (["c1", "c2", "c3"].indexOf(arg) === -1) return;
      draft.pendingJudgment = arg;
    } else if (act === "pick-coin") {
      if (draft.stage !== "bet" && draft.stage !== "revise") return;
      const coin = Number(arg);
      if (!(coin >= 1 && coin <= 4)) return;
      draft.pendingConfidence = coin;
    } else if (act === "save-first") {
      if (draft.stage !== "bet") return;
      if (!draft.pendingJudgment || !draft.pendingConfidence) draft.message = "請先選判斷，再選要押幾枚。";
      else {
        draft.firstJudgment = draft.pendingJudgment;
        draft.firstConfidence = draft.pendingConfidence;
        draft.stage = "plan";
        session.phase = "plan";
        draft.message = "";
      }
    } else if (act === "to-review") {
      if (draft.stage !== "reflect") return;
      session.phase = "review";
      draft.stage = "review";
    } else if (act === "keep") {
      if (draft.stage !== "review" || !draft.firstJudgment) return;
      pushRecord(draft.firstJudgment, draft.firstConfidence, []);
    } else if (act === "go-revise") {
      if (draft.stage !== "review") return;
      draft.stage = "revise";
      session.phase = "revise";
      draft.pendingJudgment = draft.firstJudgment;
      draft.pendingConfidence = draft.firstConfidence;
      draft.reasons = [];
    } else if (act === "back-review") {
      if (draft.stage !== "revise") return;
      draft.stage = "review";
      session.phase = "review";
    } else if (act === "save-final") {
      if (draft.stage !== "revise") return;
      if (!draft.reasons.length) draft.message = "請至少選一個修改原因。";
      else if (draft.pendingJudgment === draft.firstJudgment && draft.pendingConfidence === draft.firstConfidence) draft.message = "這和初步判斷一樣。";
      else { pushRecord(draft.pendingJudgment, draft.pendingConfidence, draft.reasons.slice()); }
    } else if (act === "next-item") {
      if (session.phase !== "locked" || session.graded) return;
      if (session.records.length !== session.index + 1) return;
      if (session.index + 1 >= session.itemIds.length) return;
      session.index += 1;
      session.draft = freshDraft();
      session.phase = "read";
    } else if (act === "close-case") { await closeCase(); return; }
    else if (act === "send-note") {
      if (session.graded || session.phase === "brief" || session.phase === "dash") return;
      sendNote();
    } else if (act === "ack-note") {
      draft.noteMode = "";
      draft.carePrompt = "";
    } else return;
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
    enterCode(event.target.querySelector("#class-code").value, event.target.querySelector("#seat-code").value);
  });
  app.addEventListener("change", function (event) {
    const input = event.target;
    if (!session || !input || input.name !== "reason") return;
    const set = new Set(session.draft.reasons);
    if (input.checked) set.add(input.value); else set.delete(input.value);
    session.draft.reasons = reasons.options.map(function (option) { return option.id; }).filter(function (id) { return set.has(id); });
    flushNow();
  });
  window.addEventListener("popstate", function () {
    if (session && !session.graded && session.phase && session.phase !== "brief") history.pushState({ mda: 1 }, "", location.pathname);
    render();
  });
  window.addEventListener("hashchange", function () {
    history.replaceState({ mda: 1 }, "", location.pathname);
    render();
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
