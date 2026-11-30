(function () {
  const app = document.getElementById("app");
  const { el } = MDADom;
  let config;
  let bank;
  let scripts;
  let rules;
  let reasons;
  let helpBook;
  let session = null;
  let loadError = "";
  let busy = false;
  let prefillClass = "";
  let prefillCode = "";
  let startError = "";
  let lastFocusKey = "";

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
      session = MDAStore.readJson(config.storageKeys.current, null);
      if (!session || !session.code || !Array.isArray(session.itemIds)) session = null;
      await resumeOpened();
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

  function save() {
    try { if (session) MDAStore.writeJson(config.storageKeys.current, session); }
    catch (err) { loadError = "這台瀏覽器寫不進本地儲存。請改用一般分頁。"; }
  }

  function messages() { return bank.messages; }
  function currentItem() {
    if (!session) return null;
    return messages().find(function (item) { return item.id === session.itemIds[session.index]; }) || null;
  }

  async function resumeOpened() {
    if (!session || session.phase !== "verify") return;
    const item = currentItem();
    if (!item) return;
    const ids = session.draft.plan.slice(0, session.draft.cursor + 1);
    for (let i = 0; i < ids.length; i += 1) await openClue(item, ids[i]);
  }

  async function openClue(item, clueId) {
    session.draft.opened = session.draft.opened || {};
    if (!session.draft.opened[clueId]) {
      session.draft.opened[clueId] = await MDACodec.unseal(item.sealed.clues[clueId], item.id, "clue." + clueId);
      save();
    }
    return session.draft.opened[clueId];
  }

  function render() {
    const y = window.scrollY;
    const key = session ? session.phase + ":" + session.index + ":" + (session.draft && session.draft.stage) + ":" + (session.draft && session.draft.noteMode) : "start";
    const same = key === lastFocusKey;
    MDADom.clear(app);
    let node;
    if (loadError) node = screenMessage(loadError);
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
      el("h1", { text: "訊息偵探社" }),
      el("p", { class: "alert", role: "alert", text: text })
    ]);
  }

  function screenStart() {
    const town = (bank && bank.meta && bank.meta.town) || "青禾鎮";
    return el("div", { class: "shell", "data-screen": "start" }, [
      el("header", { class: "hero" }, [
        el("p", { class: "eyebrow", text: town }),
        el("h1", { text: "訊息偵探社：信心下注" }),
        el("p", { class: "lead", text: "你是見習偵探。先讀轉傳訊息，再決定查什麼、押多少信心。這裡不收姓名，也不收照片。" })
      ]),
      el("form", { id: "start-form" }, [
        el("label", { for: "class-code", text: "班級代號" }),
        el("input", { id: "class-code", class: "text-input", type: "text", maxlength: "12", autocomplete: "off", spellcheck: "false", value: prefillClass }),
        el("p", { class: "help", text: "例如 501。不要填班級全名或老師姓名。" }),
        el("label", { for: "seat-code", text: "座號代號" }),
        el("input", { id: "seat-code", class: "text-input", type: "text", maxlength: "8", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", value: prefillCode }),
        el("p", { class: "help", text: "例如 A07。只填代號，不要填姓名。" }),
        startError ? el("p", { class: "alert", role: "alert", text: startError }) : null,
        el("button", { class: "primary", type: "submit", text: "開始今天的案件" })
      ]),
      el("p", { class: "help", text: "紀錄只留在這台裝置的瀏覽器裡，沒有上傳。訊息都是虛構的練習。" }),
      el("div", { class: "link-row" }, [
        el("a", { class: "text-link", href: "/teacher.html", text: "教師頁" }),
        el("a", { class: "text-link", href: "/checker.html", text: "檢查器自我測試" })
      ])
    ]);
  }

  function screenBrief() {
    return el("div", { class: "shell", "data-screen": "brief" }, [
      topbar(),
      el("main", { class: "main" }, [
        el("h1", { text: "第 " + session.day + " 天的案件" }),
        el("p", { text: "今天有 " + session.itemIds.length + " 則轉傳訊息。每一則有 " + config.stamina + " 點查證體力。" }),
        el("p", { text: "先選可信、不可信或需再查，並押 1 到 4 枚。再決定要查的線索。結案以後才看對錯。" }),
        el("p", { text: "答對加上所押枚數；答錯扣掉。押 " + config.overconfidentAt + " 枚或更多又答錯，扣兩倍。需再查不加不減。" }),
        el("p", { text: "1 枚約 55%，2 枚約 70%，3 枚約 85%，4 枚約 95%。Brier 分數越接近 0，表示信心和實際對錯越合拍。" }),
        el("button", { class: "primary", type: "button", "data-act": "ready", text: "我準備好了" })
      ])
    ]);
  }

  function topbar() {
    const bits = [el("p", { class: "brand", text: "訊息偵探社" })];
    if (session) {
      bits.push(el("p", { text: "班級 " + session.classCode + "・代號 " + session.code }));
      bits.push(el("p", { text: "第 " + session.day + " 天" }));
      if (session.phase !== "brief" && session.phase !== "dash") {
        bits.push(el("p", { text: "第 " + (session.index + 1) + " 則，共 " + session.itemIds.length + " 則" }));
        bits.push(el("p", { text: "查證體力還有 " + Math.max(0, config.stamina - session.draft.plan.length) + " 點" }));
        bits.push(el("p", { text: "金幣 " + session.startingCoins + "（結案前不結算）" }));
      }
      if (session.graded) bits.push(el("p", { text: "結案金幣 " + coinTotal() }));
    }
    return el("header", { class: "topbar" }, bits);
  }

  function screenCase() {
    const item = currentItem();
    if (!item) return screenMessage("這一天的題目讀不到。");
    const main = [
      el("h1", { text: "第 " + (session.index + 1) + " 則，共 " + session.itemIds.length + " 則" }),
      el("p", { class: "help", text: "轉傳者：" + item.forwarded_by }),
      el("p", { class: "claim", text: item.message })
    ];
    const figure = el("figure", { class: "art" });
    MDAArt.mount(figure, artKey(item.id));
    figure.appendChild(el("figcaption", { text: item.has_image ? item.image_desc : "這則訊息沒有附圖" }));
    main.push(figure);
    if (session.draft.message) main.push(el("p", { class: "alert", role: "alert", text: session.draft.message }));
    main.push(stageBlock(item));
    main.push(noteBox());
    return el("div", { class: "shell", "data-screen": session.phase, "data-stage": session.draft.stage || "", "data-item": item.id }, [
      topbar(),
      el("div", { class: "layout" }, [el("main", { class: "main" }, main), coachBox()]),
      el("div", { class: "link-row" }, [el("a", { class: "text-link", href: "/teacher.html", text: "教師頁" })])
    ]);
  }

  function artKey(id) {
    const keys = Object.keys(MDAArt.scenes);
    let n = 0;
    for (let i = 0; i < id.length; i += 1) n += id.charCodeAt(i);
    return keys[n % keys.length];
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
      el("p", { text: "不能再改。對錯要等今天結束才看得到。" }),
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

  function seen(item) {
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
    const box = revising ? reasonBox() : null;
    return el("section", {}, [
      el("h2", { text: revising ? "修改最終判斷" : "先下初步判斷" }),
      el("div", { class: "choice-grid" }, [choiceButton("c1"), choiceButton("c2"), choiceButton("c3")]),
      coinButtons(),
      box,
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
      el("p", { class: "help", text: "這句不會被存成原文，也不是答案。" })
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
    save();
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

  function screenDash() {
    const rows = session.records.map(function (record) {
      return { judgment: record.finalJudgment, confidence: record.finalConfidence, correct: record.correct };
    });
    const accuracy = MDAScore.accuracyByConfidence(rows);
    const unsure = MDAScore.unsureRate(rows);
    const leaned = MDAScore.bias(rows, config);
    const brier = MDAScore.brierScore(rows, config);
    const bars = el("div", { class: "bars" });
    [1, 2, 3, 4].forEach(function (level) {
      const bucket = accuracy[level];
      const pct = bucket.total ? Math.round((bucket.correct / bucket.total) * 100) : 0;
      bars.appendChild(el("div", { class: "bar-row" }, [
        el("span", { class: "bar-label", text: level + " 枚" }),
        bar(bucket.total ? pct : 0),
        el("span", { class: "bar-num", text: bucket.total ? bucket.correct + "／" + bucket.total : "還沒有" })
      ]));
    });
    const list = el("ol", { class: "results" });
    session.records.forEach(function (record) { list.appendChild(resultItem(record)); });
    const unsurePct = unsure.total ? Math.round((unsure.count / unsure.total) * 100) : 0;
    return el("div", { class: "shell", "data-screen": "dash" }, [
      topbar(),
      el("main", { class: "main" }, [
        el("h1", { text: "今天的校準" }),
        el("p", { text: "代號 " + session.code + "・第 " + session.day + " 天" }),
        el("p", { text: "金幣從 " + session.startingCoins + " 變成 " + coinTotal() + "。" }),
        el("h2", { text: "各信心等級答對比例" }),
        bars,
        el("h2", { text: "需再查" }),
        el("p", { text: unsure.count + "／" + unsure.total + "（" + unsurePct + "%）。這些不加不減金幣，也不計入 Brier。" }),
        el("h2", { text: "偏向" }),
        el("p", { class: "bias", text: leaned.label }),
        el("p", { text: leaned.note }),
        el("h2", { text: "Brier 分數" }),
        el("p", { class: "brier", text: brier == null ? "這次沒有可計算的 Brier。" : (Math.round(brier * 1000) / 1000).toFixed(3) }),
        el("p", { text: "這個分數越接近 0，表示你的信心和實際對錯越合拍。" }),
        el("h2", { text: "每一則" }),
        list,
        el("aside", { class: "coach" }, [
          el("p", { class: "coach-name", text: "老編輯" }),
          el("p", { class: "coach-line", text: dashCoach(rows, accuracy, unsure, leaned) })
        ]),
        session.day === 1 ? el("button", { class: "primary", type: "button", "data-act": "day-two", text: "進行第二天" }) : el("p", { text: "兩天的案件都結束了。" }),
        el("button", { class: "ghost", type: "button", "data-act": "new-day", text: "換班級或代號" }),
        el("a", { class: "text-link", href: "/teacher.html", text: "教師頁" })
      ])
    ]);
  }

  function dashCoach(rows, accuracy, unsure, leaned) {
    const decisive = rows.filter(function (row) { return row.judgment !== "c3" && row.correct != null; });
    const hi = decisive.filter(function (row) { return row.confidence >= 3; });
    const lo = decisive.filter(function (row) { return row.confidence <= 2; });
    const hiAcc = hi.length ? Math.round(100 * hi.filter(function (row) { return row.correct; }).length / hi.length) + "%" : "還沒有";
    const loAcc = lo.length ? Math.round(100 * lo.filter(function (row) { return row.correct; }).length / lo.length) + "%" : "還沒有";
    let slot = "close.dash.calibration";
    if (unsure.total && unsure.count / unsure.total >= 0.5) slot = "close.dash.unsure_heavy";
    else if (decisive.filter(function (row) { return row.confidence === 4 && !row.correct; }).length >= 2) slot = "close.dash.overconfident";
    else if (leaned.code === "c1" || leaned.code === "c2") slot = "close.dash.one_direction";
    const line = fill(scripts.slots[slot].variants[0], {
      hi_acc: hiAcc,
      lo_acc: loAcc,
      dominant_judgment: leaned.code === "c1" ? "可信" : "不可信"
    });
    const checked = MDAChecker.check(line, { phase: "close", answer_revealed: true, student_input: "", clues_checked: [], planned_clues: [], stamina_left: 0 }, rules, null);
    return checked.pass ? line : checked.fallback;
  }

  function resultItem(record) {
    let mark = "你選了需再查";
    let klass = "mark-hold";
    if (record.finalJudgment !== "c3") {
      mark = record.correct ? "你的判斷答對了" : "你的判斷答錯了";
      klass = record.correct ? "mark-hit" : "mark-miss";
    }
    return el("li", {}, [
      el("p", { class: "claim", text: record.claim }),
      el("p", {}, [el("span", { class: klass, text: mark }), el("span", { text: "・金幣 " + record.delta })]),
      el("p", { text: "最終：「" + MDALabels.judgmentLabel(record.finalJudgment) + "」，" + record.finalConfidence + " 枚" }),
      record.explanation ? el("p", { text: record.explanation }) : null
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

  function coinTotal() {
    return session.startingCoins + session.records.reduce(function (sum, record) { return sum + Number(record.delta || 0); }, 0);
  }

  function pushRecord(finalJudgment, finalConfidence, reasonIds) {
    const draft = session.draft;
    session.records.push({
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
    });
    session.phase = "locked";
    session.draft.stage = "locked";
    save();
    render();
  }

  async function startCase(classRaw, raw, day) {
    const classCode = String(classRaw || "").trim();
    const code = String(raw || "").trim();
    prefillClass = classCode;
    prefillCode = code;
    if (!/^[\u4e00-\u9fffA-Za-z0-9]{1,12}$/.test(classCode) || !/^[\u4e00-\u9fffA-Za-z0-9]{1,8}$/.test(code)) {
      startError = "班級代號 1 到 12 個字，座號代號 1 到 8 個字。不要填姓名。";
      render();
      return;
    }
    startError = "";
    const drawn = await MDADraw.drawDays(messages(), classCode + code);
    session = {
      version: 3, classCode: classCode, code: code, day: day || 1, sessionId: "s" + randomHex(4),
      startedAt: new Date().toISOString(), closedAt: null, graded: false, phase: "brief", index: 0,
      itemIds: (day === 2 ? drawn.day2 : drawn.day1).slice(),
      startingCoins: config.startingCoins, records: [], draft: freshDraft()
    };
    save();
    history.pushState({ mda: 1 }, "", location.pathname);
    render();
  }

  function randomHex(size) {
    const bytes = new Uint8Array(size);
    crypto.getRandomValues(bytes);
    return Array.from(bytes).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  }

  function sendNote() {
    const box = document.getElementById("note-box");
    const text = box ? box.value : "";
    const draft = session.draft;
    if (!String(text).trim()) {
      draft.message = "可以不寫。";
      save(); render(); return;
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
    } else if (signal === "ask_truth" || signal === "authority_claim" || signal === "distress" || signal === "safety") {
      draft.noteMode = signal === "safety" ? "care" : signal;
      if (signal === "safety") draft.carePrompt = rules.fallback.safety;
      if (signal === "distress") draft.frustration = true;
    } else draft.message = "老編輯收到了。這句不會被留下。";
    if (signal === "ask_truth" || text.indexOf("拜託") !== -1) draft.pleading += 1;
    if (signal === "distress") draft.frustration = true;
    draft.message = draft.noteMode ? "" : draft.message;
    save();
    render();
  }

  async function closeCase() {
    if (session.graded) return;
    const byId = {};
    messages().forEach(function (item) { byId[item.id] = item; });
    const graded = [];
    for (let i = 0; i < session.records.length; i += 1) {
      const record = session.records[i];
      const item = byId[record.itemId];
      const answer = await MDACodec.unseal(item.sealed.answer, item.id, "answer");
      const teacher = await MDACodec.unseal(item.sealed.teacher, item.id, "teacher");
      const correct = record.finalJudgment === "c3" ? null : ((record.finalJudgment === "c1") === Boolean(answer.truth));
      const delta = MDAScore.scoreDelta(correct, record.finalConfidence, record.finalJudgment, config);
      let brier = null;
      if (record.finalJudgment !== "c3" && correct != null) {
        const p = MDAScore.probability(record.finalConfidence, config);
        const outcome = correct ? 1 : 0;
        brier = (p - outcome) * (p - outcome);
      }
      const keys = teacher.key_clues || [];
      graded.push({
        truthLabel: answer.truth ? "真" : "假",
        correct: correct,
        delta: delta,
        brier: brier,
        explanation: answer.credible_reason,
        keyClueChecked: (record.clues || []).some(function (clue) { return keys.indexOf(clue) !== -1; })
      });
    }
    graded.forEach(function (row, index) { Object.assign(session.records[index], row); });
    session.graded = true;
    session.closedAt = new Date().toISOString();
    session.phase = "dash";
    const history = MDAStore.readJson(config.storageKeys.history, []);
    if (!history.some(function (row) { return row.sessionId === session.sessionId; })) {
      history.push(JSON.parse(JSON.stringify(session)));
      MDAStore.writeJson(config.storageKeys.history, history);
    }
    save();
    render();
  }

  async function onAct(act, arg) {
    if (busy || !session) return;
    const draft = session.draft;
    if (act === "ready") { session.phase = "read"; draft.stage = "read"; }
    else if (act === "new-day") { MDAStore.remove(config.storageKeys.current); session = null; render(); return; }
    else if (act === "day-two") {
      const classCode = session.classCode; const code = session.code;
      MDAStore.remove(config.storageKeys.current); session = null;
      await startCase(classCode, code, 2); return;
    }
    else if (act === "read-done") { session.phase = "bet"; draft.stage = "bet"; }
    else if (act === "add" && draft.plan.indexOf(arg) === -1 && draft.plan.length < config.stamina) draft.plan.push(arg);
    else if (act === "remove") draft.plan.splice(Number(arg), 1);
    else if (act === "confirm-plan") {
      if (!draft.plan.length) { draft.stage = "reflect"; }
      else { draft.cursor = 0; session.phase = "verify"; draft.stage = "verify"; await openClue(currentItem(), draft.plan[0]); }
    }
    else if (act === "next-clue") {
      if (draft.cursor < draft.plan.length - 1) { draft.cursor += 1; await openClue(currentItem(), draft.plan[draft.cursor]); }
      else { session.phase = "reflect"; draft.stage = "reflect"; }
    }
    else if (act === "pick-judge") draft.pendingJudgment = arg;
    else if (act === "pick-coin") draft.pendingConfidence = Number(arg);
    else if (act === "save-first") {
      if (!draft.pendingJudgment || !draft.pendingConfidence) draft.message = "請先選判斷，再選要押幾枚。";
      else { draft.firstJudgment = draft.pendingJudgment; draft.firstConfidence = draft.pendingConfidence; draft.stage = "plan"; session.phase = "plan"; draft.message = ""; }
    }
    else if (act === "to-review") { session.phase = "review"; draft.stage = "review"; }
    else if (act === "keep") { pushRecord(draft.firstJudgment, draft.firstConfidence, []); return; }
    else if (act === "go-revise") { draft.stage = "revise"; session.phase = "revise"; draft.pendingJudgment = draft.firstJudgment; draft.pendingConfidence = draft.firstConfidence; draft.reasons = []; }
    else if (act === "back-review") { draft.stage = "review"; session.phase = "review"; }
    else if (act === "save-final") {
      if (!draft.reasons.length) draft.message = "請至少選一個修改原因。";
      else if (draft.pendingJudgment === draft.firstJudgment && draft.pendingConfidence === draft.firstConfidence) draft.message = "這和初步判斷一樣。";
      else { pushRecord(draft.pendingJudgment, draft.pendingConfidence, draft.reasons.slice()); return; }
    }
    else if (act === "next-item") { session.index += 1; session.draft = freshDraft(); session.phase = "read"; }
    else if (act === "close-case") { busy = true; try { await closeCase(); } finally { busy = false; } return; }
    else if (act === "send-note") { sendNote(); return; }
    else if (act === "ack-note") { draft.noteMode = ""; draft.carePrompt = ""; }
    save();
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
    startCase(event.target.querySelector("#class-code").value, event.target.querySelector("#seat-code").value, 1);
  });
  app.addEventListener("change", function (event) {
    const input = event.target;
    if (!session || !input || input.name !== "reason") return;
    const set = new Set(session.draft.reasons);
    if (input.checked) set.add(input.value); else set.delete(input.value);
    session.draft.reasons = reasons.options.map(function (option) { return option.id; }).filter(function (id) { return set.has(id); });
    save();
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
