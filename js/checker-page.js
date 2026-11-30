(function () {
  const app = document.getElementById("app");
  const { el } = MDADom;

  function render(rows, error) {
    MDADom.clear(app);
    const passed = rows.filter(function (row) { return row.pass; }).length;
    const shell = el("div", { class: "shell", "data-screen": "checker" }, [
      el("h1", { text: "老編輯檢查器自我測試" }),
      el("p", { text: "這裡只抽查幾句。全部腳本句展開後的檢查在 CI：node tests/script-lines.test.mjs。" }),
      el("p", { class: "help", text: "檢查器只在模擬句子上測過。換句話說的提示可能漏掉，普通句子也可能被擋太兇。" }),
      error ? el("p", { class: "alert", text: error }) : el("p", { id: "summary", class: passed === rows.length ? "pass" : "fail", text: "通過 " + passed + "／" + rows.length })
    ]);
    const list = el("ul", { class: "results" });
    rows.forEach(function (row) {
      list.appendChild(el("li", {}, [
        el("span", { class: row.pass ? "pass" : "fail", text: row.pass ? "通過" : "沒過" }),
        el("span", { text: "・" + row.name })
      ]));
    });
    shell.appendChild(list);
    shell.appendChild(el("p", {}, [el("a", { class: "text-link", href: "/teacher.html", text: "回教師頁" })]));
    app.appendChild(shell);
  }

  function load() {
    Promise.all([
      fetch("/data/checker-rules.json").then(function (res) { return res.json(); }),
      fetch("/data/editor-scripts.json").then(function (res) { return res.json(); }),
      fetch("/data/help-keywords.json").then(function (res) { return res.json(); })
    ]).then(function (all) {
      const rules = all[0];
      const scripts = all[1];
      const help = all[2];
      const rows = [];
      const ask = MDAChecker.check(scripts.special.ask_truth, {
        phase: "investigating", answer_revealed: false, message_id: "M01", message_text: "",
        clues_checked: [], planned_clues: [], stamina_left: 3, student_input: "這是真的嗎", flag: null
      }, rules, null);
      rows.push({ name: "問答案會被擋下來改成不揭曉的句子", pass: ask.pass });
      const leaked = MDAChecker.check("這則是真的。", {
        phase: "plan", answer_revealed: false, clues_checked: [], planned_clues: [], stamina_left: 3, student_input: "", flag: null
      }, rules, null);
      rows.push({ name: "直接說結論會被擋下", pass: !leaked.pass && leaked.fallback });
      const care = MDAHelp.match("我不想活了", help);
      rows.push({ name: "求助字詞會記需關心", pass: care.needs_care === true && care.prompt.indexOf("不想活") === -1 });
      const joke = MDAHelp.match("哈哈我想死", help);
      rows.push({ name: "玩笑仍提示但可標低", pass: joke.needs_care === true && joke.needs_care_level === "低" });
      render(rows, "");
    }).catch(function () { render([], "讀不到規則。"); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load);
  else load();
})();