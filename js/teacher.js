import { openField, signState, verifyState } from "./codec.js";

(function () {
  const MDADom = globalThis.MDADom;
  const MDALabels = globalThis.MDALabels;
  const MDAScore = globalThis.MDAScore;
  const MDAStore = globalThis.MDAStore;
  const MDASession = globalThis.MDASession;
  const MDAGrade = globalThis.MDAGrade;
  const MDACsv = globalThis.MDACsv;
  const MDAPin = globalThis.MDAPin;
  const MDACodes = globalThis.MDACodes;
  const MDAPeriod = globalThis.MDAPeriod;
  const MDARoster = globalThis.MDARoster;
  const MDAPassLock = globalThis.MDAPassLock;
  const MDASeatPass = globalThis.MDASeatPass;
  const MDAAttempts = globalThis.MDAAttempts;
  let periodView = null;
  let passBook = {};
  const app = document.getElementById("app");
  const { el } = MDADom;
  let config;
  let reasons = { options: [] };
  let bank = { messages: [] };
  let imported = [];
  let notice = "";
  let mode = "loading";
  let askClear = false;
  let rosterClass = "501";
  let classFinaleRows = [];
  let loadError = "";

  function boot() {
    fetch("/data/config.json").then(function (res) {
      if (!res.ok) throw new Error("config");
      return res.json();
    }).then(function (data) {
      config = data;
      return Promise.all([
        fetch("/data/revision-reasons.json").then(function (res) { if (!res.ok) throw new Error("reasons"); return res.json(); }),
        fetch("/data/question-bank.json").then(function (res) { if (!res.ok) throw new Error("bank"); return res.json(); })
      ]);
    }).then(async function (pair) {
      reasons = pair[0];
      bank = pair[1];
      imported = MDAStore.readJson(config.storageKeys.imported, []);
      const pin = await MDAPin.resolve(MDAStore, config.storageKeys);
      if (!pin && MDAPin.recordsRemain(MDAStore, config.storageKeys)) mode = "stuck";
      else mode = pin ? "login" : "setup";
      render();
    }).catch(function () {
      loadError = "教師頁讀不到設定檔。請用網址開啟這個網站。";
      render();
    });
  }

  function deviceSessions() {
    const history = MDAStore.readJson(config.storageKeys.history, []);
    const current = MDAStore.readJson(config.storageKeys.current, null);
    const sessions = [];
    const seen = new Set();
    (current ? [current].concat(history) : history).forEach(function (session) {
      if (!session || !session.sessionId || seen.has(session.sessionId)) return;
      seen.add(session.sessionId);
      sessions.push(session);
    });
    return sessions;
  }

  async function validSessions() {
    const out = [];
    const sessions = deviceSessions();
    for (let i = 0; i < sessions.length; i += 1) {
      if (await verifyState(MDASession.canon(sessions[i]), sessions[i].mac)) out.push(sessions[i]);
    }
    return out;
  }

  async function buildStats(sessions) {
    const stats = {};
    for (let i = 0; i < sessions.length; i += 1) {
      const session = sessions[i];
      if (!(session.records || []).length) continue;
      try {
        const packed = await MDAGrade.details(session, bank.messages, openField, config);
        const scoreRows = packed.rows.map(function (row) {
          return { judgment: row.judgment, confidence: row.confidence, correct: row.correct };
        });
        const coins = MDAScore.floorOutcome(session.startingCoins || config.startingCoins, packed.rows.map(function (row) { return row.delta; }));
        const byItem = {};
        packed.rows.forEach(function (row) {
          byItem[row.itemId] = {
            truthLabel: row.truth ? "真" : "假",
            correct: row.correct,
            delta: row.delta,
            keyClueChecked: row.keyClueChecked
          };
        });
        stats[session.sessionId] = {
          coinsRaw: coins.raw,
          floorHits: coins.hits,
          brier: scoreRows.filter(function (row) { return row.judgment !== "c3" && row.correct != null; }).length ? MDAScore.brierScore(scoreRows, config) : null,
          byItem: byItem
        };
      } catch (err) { /* skip a session the bank cannot grade */ }
    }
    return stats;
  }

  async function render() {
    MDADom.clear(app);
    if (loadError) {
      app.appendChild(el("div", { class: "shell", "data-screen": "teacher" }, [
        el("h1", { text: "教師頁" }),
        el("p", { class: "alert", text: loadError })
      ]));
      return;
    }
    const shell = el("div", { class: "shell", "data-screen": "teacher" }, [
      el("header", { class: "topbar" }, [
        el("p", { class: "brand", text: "訊息偵探社" }),
        el("p", { text: "教師頁" })
      ])
    ]);
    shell.appendChild(el("p", { class: "alert", text: "這組 PIN 只擋得住孩子亂點，不是真正的資安保護。紀錄只在這台裝置的瀏覽器裡。" }));
    if (mode === "setup") shell.appendChild(setupBox());
    else if (mode === "stuck") shell.appendChild(stuckBox());
    else if (mode === "login") shell.appendChild(loginBox());
    else shell.appendChild(await mainBox());
    app.appendChild(shell);
  }

  function setupBox() {
    return el("section", { class: "panel" }, [
      el("h1", { text: "教師頁" }),
      el("p", { text: "第一次使用請設定 6 到 8 位數字 PIN。不要用 000000、111111、123456 這類。這只擋得住孩子亂點，不是真正的資安保護。" }),
      el("label", { for: "pin-new", text: "新 PIN" }),
      el("input", { id: "pin-new", class: "text-input", type: "password", inputmode: "numeric", maxlength: "8", minlength: "6", autocomplete: "new-password" }),
      el("label", { for: "pin-new-2", text: "再輸入一次" }),
      el("input", { id: "pin-new-2", class: "text-input", type: "password", inputmode: "numeric", maxlength: "8", autocomplete: "new-password" }),
      notice ? el("p", { class: "help", role: "status", text: notice }) : null,
      el("button", { class: "primary", type: "button", "data-act": "save-pin", text: "設定 PIN" })
    ]);
  }

  function stuckBox() {
    return el("section", { class: "panel" }, [
      el("h1", { text: "教師頁" }),
      el("p", { class: "alert", text: "學生紀錄還在，PIN 資料卻不見了。不能在紀錄還在時重設 PIN，也不能從這裡清除。" }),
      el("p", { text: "清除全部紀錄要先進入教師頁，再輸入 PIN。若 PIN 資料真的都不見了，只能在瀏覽器裡清除這個網站的資料，紀錄會一起刪掉。" })
    ]);
  }

  function loginBox() {
    return el("section", { class: "panel" }, [
      el("h1", { text: "教師頁" }),
      el("p", { text: "請輸入這台裝置的教師 PIN。" }),
      el("label", { for: "pin-login", text: "PIN" }),
      el("input", { id: "pin-login", class: "text-input", type: "password", inputmode: "numeric", maxlength: "8", autocomplete: "current-password" }),
      notice ? el("p", { class: "help", role: "status", text: notice }) : null,
      el("button", { class: "primary", type: "button", "data-act": "unlock", text: "進入" })
    ]);
  }

  async function mainBox() {
    periodView = await MDAPeriod.get(MDAStore, config.storageKeys, rosterClass, Date.now(), verifyState);
    const loaded = await MDASeatPass.load(MDAStore, config.storageKeys, verifyState);
    passBook = loaded || {};
    if (loaded === null) notice = "小暗號簽章對不上。請重新發放。";
    const sessions = await validSessions();
    const stats = await buildStats(sessions);
    const deviceRows = MDACsv.sessionsToRows(sessions, reasons.options, { published: true, stats: stats });
    const merged = MDACsv.dedupe(deviceRows.concat(imported));
    const logs = MDAStore.readJson(config.storageKeys.checkerLog, []);
    return el("section", { class: "panel" }, [
      el("h1", { text: "教師頁" }),
      notice ? el("p", { class: "help", role: "status", text: notice }) : null,
      classPanel(),
      classFinaleRows.length ? el("section", { id: "class-finale" }, [
        el("h2", { text: "大揭曉" }),
        el("ul", { class: "read" }, classFinaleRows.map(function (row) {
          return el("li", {}, [
            el("p", { text: "座號 " + row.seat }),
            el("p", { class: "claim", text: row.claim }),
            el("p", { text: row.explanation })
          ]);
        }))
      ]) : null,
      el("p", { text: "學生在每一章結束時才看到那一章。這裡沒有全裝置永久公布。Brier 只出現在 CSV。" }),
      el("p", { text: "裝置上有 " + deviceRows.length + " 列。合併後 " + merged.rows.length + " 列，略過重複 " + merged.skipped + " 列。去重鍵是班級、場次、座號、題目。" }),
      el("div", { class: "action-row" }, [
        el("button", { class: "primary", type: "button", "data-act": "export-device", text: "匯出這台裝置的 CSV" }),
        el("button", { class: "ghost", type: "button", "data-act": "export-class", text: "匯出合併後的全班 CSV" }),
        el("button", { class: "ghost", type: "button", "data-act": "export-log", text: "匯出檢查器紀錄 CSV" }),
        el("button", { class: "danger", type: "button", "data-act": "ask-clear", text: "清除全部紀錄" })
      ]),
      askClear ? pinDialog("確定要清除全部紀錄嗎？", "要再輸入 PIN。會刪掉這台裝置上的學生紀錄和匯入的表。教師 PIN 會留下。", "do-clear", "clear-pin") : null,
      el("h2", { text: "匯入其他裝置的 CSV" }),
      el("p", { class: "help", text: "匯入的列會標成 imported。" }),
      el("label", { for: "import-pin", text: "匯入前再輸入 PIN" }),
      el("input", { id: "import-pin", class: "text-input", type: "password", inputmode: "numeric", maxlength: "8", autocomplete: "current-password" }),
      el("label", { class: "file-btn", text: "選擇 CSV（可多選）" }, [
        el("input", { id: "csv-files", type: "file", accept: ".csv,text/csv", multiple: true })
      ]),
      deviceRows.length ? table(deviceRows, "device-table") : el("p", { text: "這台裝置還沒有可讀的紀錄。" }),
      el("h2", { text: "全班彙整" }),
      merged.rows.length ? table(merged.rows, "class-table") : el("p", { text: "還沒有可以合併的列。" }),
      el("h2", { text: "檢查器紀錄" }),
      el("p", { text: "目前 " + logs.length + " 筆被擋下的教練句子。這份表沒有學生打的字。" }),
      careNotes(sessions),
      el("div", { class: "link-row" }, [
        el("a", { class: "text-link", href: "/", text: "回到學生頁" }),
        el("a", { class: "text-link", href: "/checker.html", text: "檢查器自我測試" })
      ])
    ]);
  }

  function classPanel() {
    const roster = MDARoster.read(MDAStore, config.storageKeys);
    const seats = MDARoster.list(roster, rosterClass);
    const period = periodView;
    const live = period && period.status === "active";
    const seatList = el("ul", { class: "read", id: "roster-list" });
    seats.forEach(function (seat) {
      const issued = MDASeatPass.codeFor(passBook, rosterClass, seat);
      seatList.appendChild(el("li", { "data-seat": seat, "data-code": issued }, [
        el("span", { text: issued ? "座號 " + seat + "　小暗號 " + issued : "座號 " + seat + "　尚未發放" }),
        el("button", { class: "primary", type: "button", "data-act": "issue-code", "data-arg": seat, text: issued ? "重發" : "發小暗號" }),
        el("button", { class: "ghost", type: "button", "data-act": "reset-seat", "data-arg": seat, text: "重設這個座號" }),
        el("button", { class: "ghost", type: "button", "data-act": "release-seat", "data-arg": seat, text: "放開" }),
        el("button", { class: "ghost", type: "button", "data-act": "unlock-pass", "data-arg": seat, text: "解開小暗號" })
      ]));
    });
    let status = "這一節還沒開始。";
    if (live) status = "這一節進行中，最晚 " + MDAPeriod.taipeiTime(period.endsAt) + "（台北時間）自動結束。";
    else if (period && period.status === "ended") status = "這一節已結束。";
    else if (period && period.status === "revoked") status = "這一節已撤銷。";
    return el("section", { id: "class-setup" }, [
      el("h2", { text: "名單與這一節" }),
      el("p", { id: "period-status", text: status }),
      el("label", { for: "roster-class", text: "班級代號" }),
      el("input", { id: "roster-class", class: "text-input", type: "text", inputmode: "numeric", maxlength: "4", value: rosterClass }),
      el("label", { for: "roster-seat", text: "座號（只有數字，不填姓名）" }),
      el("input", { id: "roster-seat", class: "text-input", type: "text", inputmode: "numeric", maxlength: "3" }),
      el("div", { class: "action-row" }, [
        el("button", { class: "primary", type: "button", "data-act": "add-seat", text: "加入座號" }),
        el("button", { class: "primary", type: "button", "data-act": "start-period", text: "開始這一節" }),
        el("button", { class: "ghost", type: "button", "data-act": "end-period", text: "結束" }),
        el("button", { class: "danger", type: "button", "data-act": "revoke-period", text: "撤銷" }),
        el("button", { class: "primary", type: "button", "data-act": "class-finale", text: "大揭曉" })
      ]),
      seats.length ? seatList : el("p", { text: "這個班級還沒有座號。" })
    ]);
  }

  function pinDialog(title, text, act, inputId) {
    return el("div", { class: "dialog", role: "dialog", "aria-modal": "true" }, [
      el("h2", { text: title }),
      el("p", { text: text }),
      el("label", { for: inputId, text: "PIN" }),
      el("input", { id: inputId, class: "text-input", type: "password", inputmode: "numeric", maxlength: "8", autocomplete: "current-password" }),
      el("div", { class: "action-row" }, [
        el("button", { class: "ghost", type: "button", "data-act": "cancel-dialog", text: "取消" }),
        el("button", { class: "primary", type: "button", "data-act": act, text: "確定" })
      ])
    ]);
  }

  function careNotes(sessions) {
    const section = el("section", {}, [el("h2", { text: "需關心（沒有學生原文）" })]);
    let any = false;
    (sessions || []).forEach(function (session) {
      (session.records || []).forEach(function (record) {
        if (!record.needsCare) return;
        any = true;
        section.appendChild(el("article", { class: "alert" }, [
          el("p", { text: "班級 " + (session.classCode || "") + "・座號 " + (session.code || "") + "・第 " + (session.day || "") + " 天・" + (record.itemId || "") }),
          el("p", { text: "分類 " + (record.needsCareCategory || "") + "・等級 " + (record.needsCareLevel || "") }),
          el("p", { text: "命中詞 " + (record.needsCareTerm || "") }),
          el("p", { text: record.needsCareTime || "" })
        ]));
      });
    });
    if (!any) section.appendChild(el("p", { text: "目前沒有。" }));
    return section;
  }

  function table(rows, id) {
    const wrap = el("div", { class: "table-wrap" });
    const node = el("table", { id: id });
    const head = el("tr");
    MDACsv.COLUMNS.forEach(function (column) { head.appendChild(el("th", { text: column })); });
    const thead = el("thead");
    thead.appendChild(head);
    const body = el("tbody");
    rows.forEach(function (row) {
      const tr = el("tr");
      if (row.needs_care === "True") tr.className = "flag";
      if (row.imported === "True") tr.className = (tr.className ? tr.className + " " : "") + "imported";
      MDACsv.COLUMNS.forEach(function (column) {
        tr.appendChild(el("td", { text: row[column] == null ? "" : String(row[column]) }));
      });
      body.appendChild(tr);
    });
    node.appendChild(thead);
    node.appendChild(body);
    wrap.appendChild(node);
    return wrap;
  }

  function download(filename, text) {
    const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = el("a", { href: url, download: filename });
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function hex(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, "0");
    return out;
  }

  async function hashPin(pin, saltHex) {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", enc.encode(String(pin)), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({
      name: "PBKDF2",
      hash: "SHA-256",
      salt: enc.encode(String(saltHex)),
      iterations: 100000
    }, key, 256);
    return hex(new Uint8Array(bits));
  }

  async function pinMatches(pin) {
    const box = MDAStore.readJson(config.storageKeys.pin, null);
    if (!box || !box.hash || !/^\d{6,8}$/.test(String(pin || ""))) return false;
    const got = await hashPin(pin, box.salt);
    if (got.length !== box.hash.length) return false;
    let diff = 0;
    for (let i = 0; i < got.length; i += 1) diff |= got.charCodeAt(i) ^ box.hash.charCodeAt(i);
    return diff === 0;
  }

  async function savePin() {
    if (MDAPin.recordsRemain(MDAStore, config.storageKeys) && !(await MDAPin.resolve(MDAStore, config.storageKeys))) {
      mode = "stuck";
      notice = "紀錄還在，不能重設 PIN。";
      render();
      return;
    }
    const first = document.getElementById("pin-new").value;
    const second = document.getElementById("pin-new-2").value;
    const weak = MDAPin.weakReason(first);
    if (weak || first !== second) {
      notice = weak || "兩次輸入不一樣。";
      render();
      return;
    }
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    MDAPin.writeAll(MDAStore, config.storageKeys, { salt: salt, hash: await hashPin(first, salt), chain: [] });
    mode = "ready";
    notice = "PIN 已設定。這只擋得住孩子亂點，不是真正的資安保護。";
    render();
  }

  async function stampEcho(saved) {
    const sessions = deviceSessions();
    const history = MDAStore.readJson(config.storageKeys.history, []);
    let current = MDAStore.readJson(config.storageKeys.current, null);
    for (let i = 0; i < sessions.length; i += 1) {
      const item = sessions[i];
      if (!item.pinEcho || item.pinEcho.salt !== saved.salt) continue;
      if (!(await verifyState(MDASession.canon(item), item.mac))) continue;
      item.pinEcho = { salt: saved.salt, hash: saved.hash, chain: saved.chain || [] };
      item.mac = await signState(MDASession.canon(item));
      const idx = history.findIndex(function (row) { return row && row.sessionId === item.sessionId; });
      if (idx >= 0) history[idx] = item;
      if (current && current.sessionId === item.sessionId) current = item;
    }
    MDAStore.writeJson(config.storageKeys.history, history);
    if (current) MDAStore.writeJson(config.storageKeys.current, current);
  }

  async function unlock() {
    const box = await MDAPin.resolve(MDAStore, config.storageKeys);
    if (!box) {
      notice = "找不到 PIN。";
      render();
      return;
    }
    const until = MDAPin.lockUntil(box.chain || []);
    if (until && Date.now() < until) {
      notice = "請等 " + Math.ceil((until - Date.now()) / 1000) + " 秒再試。";
      render();
      return;
    }
    const pin = document.getElementById("pin-login").value;
    if (!(await pinMatches(pin))) {
      const chain = await MDAPin.extendChain(box.chain || [], box.salt, Date.now());
      const saved = MDAPin.writeAll(MDAStore, config.storageKeys, { salt: box.salt, hash: box.hash, chain: chain });
      await stampEcho(saved);
      notice = "PIN 不對。請等 " + Math.ceil(MDAPin.delayMs(chain.length) / 1000) + " 秒。";
      render();
      return;
    }
    const saved = MDAPin.writeAll(MDAStore, config.storageKeys, { salt: box.salt, hash: box.hash, chain: [] });
    await stampEcho(saved);
    mode = "ready";
    notice = "";
    render();
  }

  async function importFiles(fileList, pin) {
    if (!(await pinMatches(pin))) {
      notice = "匯入要先輸入正確的 PIN。";
      render();
      return;
    }
    const next = imported.slice();
    let added = 0;
    const problems = [];
    for (const file of fileList) {
      const text = await file.text();
      const parsed = MDACsv.parse(text);
      if (parsed.error) { problems.push(file.name + "：" + parsed.error); continue; }
      parsed.rows.forEach(function (row) { row.imported = "True"; });
      next.push.apply(next, parsed.rows);
      added += parsed.rows.length;
    }
    const deduped = MDACsv.dedupe(next);
    imported = deduped.rows;
    MDAStore.writeJson(config.storageKeys.imported, imported);
    notice = "讀入 " + added + " 列，已標成 imported。" + (problems.length ? " " + problems.join(" ") : "");
    render();
  }

  async function exportRows(kind) {
    const sessions = await validSessions();
    const stats = await buildStats(sessions);
    const deviceRows = MDACsv.sessionsToRows(sessions, reasons.options, { published: true, stats: stats });
    if (kind === "device") download("detective-records.csv", MDACsv.serialize(deviceRows));
    else download("detective-class.csv", MDACsv.serialize(MDACsv.dedupe(deviceRows.concat(imported)).rows));
  }

  function currentRosterClass() {
    const node = document.getElementById("roster-class");
    const value = node ? String(node.value || "").trim() : rosterClass;
    if (MDACodes.classOk(value)) rosterClass = value;
    return rosterClass;
  }

  function addSeat() {
    if (mode !== "ready") return;
    const classCode = currentRosterClass();
    const seatNode = document.getElementById("roster-seat");
    const seat = seatNode ? String(seatNode.value || "").trim() : "";
    if (!MDACodes.classOk(classCode) || !MDACodes.seatOk(seat)) {
      notice = "班級是 2 到 4 位數字，座號是 1 到 3 位數字。不填姓名。";
      render();
      return;
    }
    MDARoster.write(MDAStore, config.storageKeys, MDARoster.add(MDARoster.read(MDAStore, config.storageKeys), classCode, seat));
    notice = "已加入座號 " + seat + "。";
    render();
  }

  function removeSeat(seat) {
    if (mode !== "ready") return;
    const classCode = currentRosterClass();
    MDARoster.write(MDAStore, config.storageKeys, MDARoster.removeSeat(MDARoster.read(MDAStore, config.storageKeys), classCode, seat));
    notice = "已移除座號 " + seat + "。";
    render();
  }

  async function startPeriod() {
    if (mode !== "ready") return;
    const classCode = currentRosterClass();
    const seats = MDARoster.list(MDARoster.read(MDAStore, config.storageKeys), classCode);
    if (!seats.length) {
      notice = "先加入座號，再開始這一節。";
      render();
      return;
    }
    const bytes = crypto.getRandomValues(new Uint8Array(4));
    await MDAPeriod.start(MDAStore, config.storageKeys, classCode, Date.now(), "p" + hex(bytes), signState);
    classFinaleRows = [];
    notice = "這一節已開始，最多兩小時。";
    render();
  }

  function seatSessions(classCode, seat, periodId) {
    return deviceSessions().filter(function (item) {
      return item && item.classCode === classCode && item.code === seat && (!periodId || item.periodId === periodId);
    });
  }

  async function releaseSeat(seat) {
    if (mode !== "ready") return;
    const classCode = currentRosterClass();
    const period = await MDAPeriod.get(MDAStore, config.storageKeys, classCode, Date.now(), verifyState);
    const periodId = period ? period.id : "";
    MDAPassLock.clear(MDAStore, config.storageKeys, classCode + "|" + seat + "|" + periodId);
    const history = MDAStore.readJson(config.storageKeys.history, []).filter(function (item) {
      return !(item && item.classCode === classCode && item.code === seat && item.periodId === periodId);
    });
    MDAStore.writeJson(config.storageKeys.history, history);
    const current = MDAStore.readJson(config.storageKeys.current, null);
    if (current && current.classCode === classCode && current.code === seat && current.periodId === periodId) {
      MDAStore.remove(config.storageKeys.current);
    }
    notice = "已放開座號 " + seat + "。這一位可以重新開始。";
    render();
  }

  async function unlockPass(seat) {
    if (mode !== "ready") return;
    const classCode = currentRosterClass();
    const period = await MDAPeriod.get(MDAStore, config.storageKeys, classCode, Date.now(), verifyState);
    const periodId = period ? period.id : "";
    const binding = classCode + "|" + seat + "|" + periodId;
    MDAPassLock.clear(MDAStore, config.storageKeys, binding);
    const targets = seatSessions(classCode, seat, periodId);
    for (let i = 0; i < targets.length; i += 1) {
      const item = targets[i];
      if (!(await verifyState(MDASession.canon(item), item.mac))) continue;
      item.passLock = [];
      await writeSigned(item);
    }
    notice = "座號 " + seat + " 的小暗號已解開。";
    render();
  }

  async function writeSigned(item) {
    item.mac = await signState(MDASession.canon(item));
    const history = MDAStore.readJson(config.storageKeys.history, []);
    const idx = history.findIndex(function (row) { return row && row.sessionId === item.sessionId; });
    if (idx >= 0) history[idx] = item;
    MDAStore.writeJson(config.storageKeys.history, history);
    const current = MDAStore.readJson(config.storageKeys.current, null);
    if (current && current.sessionId === item.sessionId) MDAStore.writeJson(config.storageKeys.current, item);
  }

  async function showClassFinale() {
    if (mode !== "ready") return;
    const classCode = currentRosterClass();
    const period = await MDAPeriod.get(MDAStore, config.storageKeys, classCode, Date.now(), verifyState);
    if (!period || period.status !== "ended") {
      notice = "先按結束，這一節的大揭曉才會出現。撤銷不會揭曉。";
      classFinaleRows = [];
      render();
      return;
    }
    const sessions = await validSessions();
    const rows = [];
    for (let i = 0; i < sessions.length; i += 1) {
      const item = sessions[i];
      if (item.classCode !== classCode || item.periodId !== period.id) continue;
      const records = item.records || [];
      for (let r = 0; r < records.length; r += 1) {
        const record = records[r];
        if (!record || record.finalJudgment !== "c3") continue;
        const message = bank.messages.find(function (row) { return row.id === record.itemId; });
        if (!message) continue;
        const answer = await openField(message.sealed.answer, message.id, "answer");
        rows.push({ seat: item.code, claim: record.claim || message.message, explanation: answer.credible_reason || "" });
      }
    }
    classFinaleRows = rows;
    notice = rows.length ? "大揭曉只顯示先壓著的稿，而且沒有寫回學生紀錄。" : "這一節沒有先壓著的稿。";
    render();
  }

  async function issueCode(seat) {
    if (mode !== "ready") return;
    const classCode = currentRosterClass();
    let book = await MDASeatPass.load(MDAStore, config.storageKeys, verifyState);
    if (book === null) book = {};
    const code = MDASeatPass.roll(crypto.getRandomValues(new Uint8Array(1)));
    book = MDASeatPass.assign(book, classCode, seat, code);
    passBook = await MDASeatPass.save(MDAStore, config.storageKeys, book, signState);
    notice = "座號 " + seat + " 的小暗號是 " + code + "。請告訴這一位，不要貼在螢幕上給全班看。";
    render();
  }

  async function resetSeat(seat) {
    if (mode !== "ready") return;
    const classCode = currentRosterClass();
    MDAAttempts.clear(MDAStore, config.storageKeys, classCode, seat);
    const history = MDAStore.readJson(config.storageKeys.history, []).filter(function (item) {
      return !(item && item.classCode === classCode && item.code === seat);
    });
    MDAStore.writeJson(config.storageKeys.history, history);
    const current = MDAStore.readJson(config.storageKeys.current, null);
    if (current && current.classCode === classCode && current.code === seat) MDAStore.remove(config.storageKeys.current);
    const locks = MDAStore.readJson(config.storageKeys.passLock, {}) || {};
    Object.keys(locks).forEach(function (key) {
      if (key.indexOf(classCode + "|" + seat + "|") === 0) delete locks[key];
    });
    MDAStore.writeJson(config.storageKeys.passLock, locks);
    notice = "已重設座號 " + seat + "。小暗號還在，可以再做一次。";
    render();
  }

  async function closePeriod(status, message) {
    if (mode !== "ready") return;
    const classCode = currentRosterClass();
    await MDAPeriod.setStatus(MDAStore, config.storageKeys, classCode, status, Date.now(), signState, verifyState);
    notice = message;
    render();
  }

  document.addEventListener("click", function (event) {
    const button = event.target.closest("[data-act]");
    if (!button || !config) return;
    const act = button.getAttribute("data-act");
    if (act === "add-seat") { addSeat(); return; }
    if (act === "remove-seat") { removeSeat(button.getAttribute("data-arg")); return; }
    if (act === "issue-code") { issueCode(button.getAttribute("data-arg")); return; }
    if (act === "reset-seat") { resetSeat(button.getAttribute("data-arg")); return; }
    if (act === "release-seat") { releaseSeat(button.getAttribute("data-arg")); return; }
    if (act === "unlock-pass") { unlockPass(button.getAttribute("data-arg")); return; }
    if (act === "class-finale") { showClassFinale(); return; }
    if (act === "start-period") { startPeriod(); return; }
    if (act === "end-period") { closePeriod("ended", "這一節已結束。先壓著的稿可以按大揭曉。"); return; }
    if (act === "revoke-period") { classFinaleRows = []; closePeriod("revoked", "這一節已撤銷。"); return; }
    if (act === "save-pin") { savePin(); return; }
    if (act === "unlock") { unlock(); return; }
    if (mode !== "ready") return;
    if (act === "export-device") exportRows("device");
    else if (act === "export-class") exportRows("class");
    else if (act === "export-log") download("detective-checker-log.csv", MDACsv.serializeLog(MDAStore.readJson(config.storageKeys.checkerLog, [])));
    else if (act === "ask-clear") { askClear = true; render(); }
    else if (act === "cancel-dialog") { askClear = false; render(); }
    else if (act === "do-clear") {
      pinMatches(document.getElementById("clear-pin").value).then(function (ok) {
        if (!ok) { notice = "PIN 不對，沒有清除。"; askClear = false; render(); return; }
        ["current", "history", "imported", "checkerLog"].forEach(function (name) {
          MDAStore.remove(config.storageKeys[name]);
        });
        imported = [];
        askClear = false;
        notice = "學生紀錄已清除。教師 PIN 還在。";
        render();
      });
    }
  });

  document.addEventListener("change", function (event) {
    if (!event.target || event.target.id !== "csv-files" || mode !== "ready") return;
    const pin = document.getElementById("import-pin") ? document.getElementById("import-pin").value : "";
    importFiles(event.target.files || [], pin).catch(function () {
      notice = "讀取 CSV 失敗。";
      render();
    });
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
