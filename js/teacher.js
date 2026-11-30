(function () {
  const app = document.getElementById("app");
  const { el } = MDADom;
  let config;
  let reasons = { options: [] };
  let imported = [];
  let notice = "";
  let askClear = false;
  let loadError = "";

  function boot() {
    fetch("/data/config.json").then(function (res) {
      if (!res.ok) throw new Error("config");
      return res.json();
    }).then(function (data) {
      config = data;
      return fetch("/data/revision-reasons.json");
    }).then(function (res) {
      if (!res.ok) throw new Error("reasons");
      return res.json();
    }).then(function (data) {
      reasons = data;
      imported = MDAStore.readJson(config.storageKeys.imported, []);
      render();
    }).catch(function () {
      loadError = "教師頁讀不到設定檔。請用網址開啟這個網站。";
      render();
    });
  }

  function deviceSessions() {
    const history = MDAStore.readJson(config.storageKeys.history, []);
    const current = MDAStore.readJson(config.storageKeys.current, null);
    const sessions = history.slice();
    if (current && current.sessionId && !sessions.some(function (row) { return row.sessionId === current.sessionId; })) {
      sessions.push(current);
    }
    return sessions;
  }

  function render() {
    MDADom.clear(app);
    if (loadError) {
      app.appendChild(el("p", { class: "alert", text: loadError }));
      return;
    }
    const sessions = deviceSessions();
    const deviceRows = MDACsv.sessionsToRows(sessions, reasons.options);
    const merged = MDACsv.dedupe(deviceRows.concat(imported));
    const logs = MDAStore.readJson(config.storageKeys.checkerLog, []);
    const root = el("div", { class: "shell", "data-screen": "teacher" }, [
      el("header", { class: "topbar" }, [
        el("p", { class: "brand", text: "訊息偵探社" }),
        el("p", { text: "教師頁" })
      ]),
      el("section", { class: "panel" }, [
        el("h1", { text: "這台裝置上的紀錄" }),
        el("p", { class: "alert", text: "這些紀錄只存在這台裝置的瀏覽器裡，沒有上傳。換電腦或清除瀏覽資料就會不見。" }),
        notice ? el("p", { class: "help", role: "status", text: notice }) : null,
        el("p", { text: "裝置上有 " + deviceRows.length + " 列。匯入後的全班表有 " + merged.rows.length + " 列，略過重複 " + merged.skipped + " 列。" }),
        el("div", { class: "action-row" }, [
          el("button", { class: "primary", type: "button", "data-act": "export-device", text: "匯出這台裝置的 CSV" }),
          el("button", { class: "ghost", type: "button", "data-act": "export-class", text: "匯出合併後的全班 CSV" }),
          el("button", { class: "ghost", type: "button", "data-act": "export-log", text: "匯出檢查器紀錄 CSV" }),
          el("button", { class: "danger", type: "button", "data-act": "ask-clear", text: "清除這台裝置的紀錄" })
        ]),
        askClear ? confirmBox() : null,
        el("h2", { text: "選擇多個 CSV 合併" }),
        el("p", { class: "help", text: "每台裝置各自匯出一份。可以一次選好幾個檔案。相同的代號、場次、題目只留一列；若一列已結案、一列還在進行，保留已結案的。" }),
        el("label", { class: "file-btn", text: "選擇 CSV（可多選）" }, [
          el("input", { id: "csv-files", type: "file", accept: ".csv,text/csv", multiple: true })
        ]),
        deviceRows.length ? table(deviceRows, "device-table") : el("p", { text: "這台裝置還沒有紀錄。" }),
        el("p", { class: "help", text: "表格可以左右滑動。needs_care 為 True 時，只留下分類與命中的關鍵字，沒有學生原文。" }),
        el("p", { class: "help", text: "關心用的關鍵字清單是草稿，還沒有經過老師或輔導老師審閱。" }),
        careNotes(sessions)
      ]),
      el("section", { class: "panel", id: "class-view" }, [
        el("h2", { text: "全班彙整" }),
        merged.rows.length ? table(merged.rows, "class-table") : el("p", { text: "還沒有可以合併的列。" })
      ]),
      el("section", { class: "panel" }, [
        el("h2", { text: "檢查器紀錄" }),
        el("p", { class: "help", text: "被擋下的老編輯句子會留在這台裝置，方便回傳給提示詞設計師。學生打的字不會出現在這份表。" }),
        el("p", { text: "目前 " + logs.length + " 筆被擋下的教練句子。這份表沒有學生打的字。" }),
        el("p", { class: "help", text: "檢查器只在模擬句子上測過。換句話說的提示可能漏掉，普通句子也可能被擋太兇。" })
      ]),
      el("div", { class: "link-row" }, [
        el("a", { class: "text-link", href: "/", text: "回到學生頁" }),
        el("a", { class: "text-link", href: "/checker.html", text: "檢查器自我測試" })
      ])
    ]);
    app.appendChild(root);
  }

  function careNotes(sessions) {
    const section = el("section", {}, [
      el("h2", { text: "需關心（沒有學生原文）" })
    ]);
    let any = false;
    (sessions || []).forEach(function (session) {
      (session.records || []).forEach(function (record) {
        if (!record.needsCare) return;
        any = true;
        section.appendChild(el("article", { class: "alert" }, [
          el("p", { text: "代號 " + (session.code || "") + "・第 " + (session.day || "") + " 天・" + (record.itemId || "") }),
          el("p", { text: "分類 " + (record.needsCareCategory || "") + "・等級 " + (record.needsCareLevel || "") }),
          el("p", { text: "命中詞 " + (record.needsCareTerm || "") }),
          el("p", { text: record.needsCareTime || "" })
        ]));
      });
    });
    if (!any) section.appendChild(el("p", { text: "目前沒有。" }));
    return section;
  }

  function confirmBox() {
    return el("div", { class: "dialog", role: "dialog", "aria-modal": "true" }, [
      el("h2", { text: "確定要清除嗎？" }),
      el("p", { text: "會刪掉這台裝置上的學生紀錄、匯入的全班表和檢查器紀錄。此動作不能復原。" }),
      el("div", { class: "action-row" }, [
        el("button", { class: "ghost", type: "button", "data-act": "cancel-clear", text: "取消" }),
        el("button", { class: "danger", type: "button", "data-act": "do-clear", text: "確定清除" })
      ])
    ]);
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

  function sensitiveSection(notes) {
    const section = el("section", { class: "panel", id: "sensitive" }, [
      el("h2", { text: "需要老師留意" }),
      el("p", { text: "學生若寫到安全相關的句子，這裡會留下原文，方便你當面關心。這段原文不會放進任何 CSV。" })
    ]);
    if (!notes.length) {
      section.appendChild(el("p", { text: "目前沒有需要老師留意的輸入。" }));
      return section;
    }
    notes.forEach(function (note) {
      const card = el("article", { class: "alert" }, [
        el("p", { text: "代號 " + (note.code || "") + "・場次 " + (note.sessionId || "") + "・題目 " + (note.itemId || "") }),
        el("p", { text: note.at || "" }),
        el("p", { text: note.text || "" })
      ]);
      section.appendChild(card);
    });
    return section;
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

  async function importFiles(fileList) {
    const next = imported.slice();
    let added = 0;
    const problems = [];
    for (const file of fileList) {
      const text = await file.text();
      const parsed = MDACsv.parse(text);
      if (parsed.error) {
        problems.push(file.name + "：" + parsed.error);
        continue;
      }
      next.push.apply(next, parsed.rows);
      added += parsed.rows.length;
    }
    const deduped = MDACsv.dedupe(next);
    imported = deduped.rows;
    MDAStore.writeJson(config.storageKeys.imported, imported);
    notice = "讀入 " + added + " 列。" + (problems.length ? " " + problems.join(" ") : "") + " 合併時略過重複 " + deduped.skipped + " 列。";
    render();
  }

  document.addEventListener("click", function (event) {
    const button = event.target.closest("[data-act]");
    if (!button || !config) return;
    const act = button.getAttribute("data-act");
    const sessions = deviceSessions();
    const deviceRows = MDACsv.sessionsToRows(sessions, reasons.options);
    if (act === "export-device") download("detective-records.csv", MDACsv.serialize(deviceRows));
    else if (act === "export-class") {
      const merged = MDACsv.dedupe(deviceRows.concat(imported));
      download("detective-class.csv", MDACsv.serialize(merged.rows));
    } else if (act === "export-log") {
      download("detective-checker-log.csv", MDACsv.serializeLog(MDAStore.readJson(config.storageKeys.checkerLog, [])));
    } else if (act === "ask-clear") {
      askClear = true;
      render();
    } else if (act === "cancel-clear") {
      askClear = false;
      render();
    } else if (act === "do-clear") {
      Object.keys(config.storageKeys).forEach(function (name) {
        MDAStore.remove(config.storageKeys[name]);
      });
      imported = [];
      askClear = false;
      notice = "這台裝置的紀錄已清除。";
      render();
    }
  });

  document.addEventListener("change", function (event) {
    if (!event.target || event.target.id !== "csv-files") return;
    importFiles(event.target.files || []).catch(function () {
      notice = "讀取 CSV 失敗。";
      render();
    });
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
