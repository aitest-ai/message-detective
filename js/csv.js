(function (root) {
  const COLUMNS = [
    "class_code", "anon_id", "session_id", "day", "closed_at", "message_id", "order_in_day",
    "initial_judgment", "initial_confidence", "clue_1", "clue_2", "clue_3", "clue_4", "stamina_used",
    "final_judgment", "final_confidence", "changed", "change_reason_option", "truth", "correct",
    "unsure", "coin_delta", "coins_raw", "floor_hits", "brier", "key_clue_checked",
    "editor_turns", "editor_blocked_count", "pleading_count", "frustration_flag", "needs_care",
    "needs_care_category", "imported"
  ];

  const NUMERIC = {
    day: true, order_in_day: true, initial_confidence: true, final_confidence: true,
    stamina_used: true, coin_delta: true, coins_raw: true, floor_hits: true, brier: true,
    editor_turns: true, editor_blocked_count: true, pleading_count: true
  };

  const LOG_COLUMNS = ["anon_id", "message_id", "phase", "script_slot", "variant_index", "blocked_text", "rules_hit", "fallback_text", "time"];

  function guardFormula(value, column) {
    const text = String(value == null ? "" : value);
    if (column && NUMERIC[column]) return text;
    if (/^-?\d+(\.\d+)?$/.test(text)) return text;
    if (/^[=+\-@\t\r]/.test(text)) return "'" + text;
    return text;
  }

  function escapeCell(value, column) {
    const text = guardFormula(value, column);
    if (/[",\n\r]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function reasonText(ids, options) {
    const map = new Map((options || []).map(function (option) { return [option.id, option.text]; }));
    return (ids || []).map(function (id) { return map.get(id) || id; }).join("；");
  }

  function pyBool(flag) {
    return flag ? "True" : "False";
  }

  function blank(row) {
    const copy = Object.assign({}, row);
    copy.truth = "";
    copy.correct = "";
    copy.coin_delta = "";
    copy.key_clue_checked = "";
    return copy;
  }

  function sessionsToRows(sessions, reasonOptions, extras) {
    const options = extras || {};
    const stats = options.stats || {};
    const rows = [];
    (sessions || []).forEach(function (session) {
      const closed = Boolean(session.graded && session.closedAt);
      const info = stats[session.sessionId] || {};
      const byItem = info.byItem || {};
      (session.records || []).forEach(function (record) {
        const clues = record.clues || [];
        const changed = record.firstJudgment !== record.finalJudgment || Number(record.firstConfidence) !== Number(record.finalConfidence);
        const item = byItem[record.itemId] || {};
        const row = {
          class_code: session.classCode || "",
          anon_id: session.code || "",
          session_id: session.sessionId || "",
          day: session.day == null ? "" : String(session.day),
          closed_at: session.closedAt || "",
          message_id: record.itemId || "",
          order_in_day: String((record.order || 0) + 1),
          initial_judgment: root.MDALabels.judgmentLabel(record.firstJudgment),
          initial_confidence: record.firstConfidence == null ? "" : String(record.firstConfidence),
          clue_1: clues[0] || "",
          clue_2: clues[1] || "",
          clue_3: clues[2] || "",
          clue_4: clues[3] || "",
          stamina_used: String(clues.length),
          final_judgment: root.MDALabels.judgmentLabel(record.finalJudgment),
          final_confidence: record.finalConfidence == null ? "" : String(record.finalConfidence),
          changed: pyBool(changed),
          change_reason_option: changed ? reasonText(record.reasons, reasonOptions) : "",
          truth: item.truthLabel ? item.truthLabel : "",
          correct: record.finalJudgment === "c3" || item.correct == null ? "" : pyBool(Boolean(item.correct)),
          unsure: pyBool(record.finalJudgment === "c3"),
          coin_delta: item.delta == null ? "" : String(item.delta),
          coins_raw: info.coinsRaw == null ? "" : String(info.coinsRaw),
          floor_hits: info.floorHits == null ? "" : String(info.floorHits),
          brier: info.brier == null ? "" : root.MDAScore.formatBrier(info.brier),
          key_clue_checked: item.keyClueChecked == null ? "" : pyBool(Boolean(item.keyClueChecked)),
          editor_turns: String(record.editorTurns || 0),
          editor_blocked_count: String(record.blockedCount || 0),
          pleading_count: String(record.pleading || 0),
          frustration_flag: pyBool(Boolean(record.frustration)),
          needs_care: pyBool(Boolean(record.needsCare)),
          needs_care_category: record.needsCare ? (record.needsCareCategory || "") : "",
          imported: "False"
        };
        rows.push(options.published ? row : blank(row));
      });
    });
    return rows;
  }

  function serializeWith(columns, rows) {
    const lines = [columns.map(function (column) { return escapeCell(column); }).join(",")];
    (rows || []).forEach(function (row) {
      lines.push(columns.map(function (column) { return escapeCell(row[column], column); }).join(","));
    });
    return "\uFEFF" + lines.join("\r\n");
  }

  function serialize(rows) {
    return serializeWith(COLUMNS, rows);
  }

  function serializeLog(entries) {
    const rows = (entries || []).map(function (entry) {
      const row = {};
      LOG_COLUMNS.forEach(function (column) { row[column] = entry[column] == null ? "" : entry[column]; });
      return row;
    });
    return serializeWith(LOG_COLUMNS, rows);
  }

  function parse(text) {
    const source = String(text == null ? "" : text).replace(/^\uFEFF/, "");
    if (!source.trim()) return { rows: [], error: "檔案是空的" };
    const table = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i];
      if (quoted) {
        if (ch === '"') {
          if (source[i + 1] === '"') { cell += '"'; i += 1; }
          else quoted = false;
        } else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        row.push(cell);
        table.push(row);
        row = [];
        cell = "";
        if (ch === "\r" && source[i + 1] === "\n") i += 1;
      } else cell += ch;
    }
    if (cell.length || row.length) { row.push(cell); table.push(row); }
    const cleaned = table.filter(function (line) {
      return line.length > 1 || (line.length === 1 && line[0] !== "");
    });
    if (!cleaned.length) return { rows: [], error: "檔案是空的" };
    const header = cleaned[0].map(function (name) { return name.trim(); });
    if (header.length !== COLUMNS.length || COLUMNS.some(function (name, index) { return header[index] !== name; })) {
      return { rows: [], error: "欄位和這個網站匯出的 CSV 不一樣" };
    }
    const rows = cleaned.slice(1).map(function (line) {
      const obj = {};
      COLUMNS.forEach(function (name, index) { obj[name] = line[index] == null ? "" : line[index]; });
      return obj;
    }).filter(function (obj) {
      return COLUMNS.some(function (name) { return String(obj[name]).trim() !== ""; });
    });
    return { rows: rows, error: "" };
  }

  function rowKey(row) {
    return [row.class_code, row.session_id, row.anon_id, row.message_id].join("\u001f");
  }

  function dedupe(rows) {
    const map = new Map();
    let skipped = 0;
    (rows || []).forEach(function (row) {
      const key = rowKey(row);
      const prev = map.get(key);
      if (!prev) { map.set(key, row); return; }
      skipped += 1;
      if ((row.truth ? 2 : 1) > (prev.truth ? 2 : 1)) map.set(key, row);
    });
    return { rows: Array.from(map.values()), skipped: skipped };
  }

  root.MDACsv = {
    COLUMNS: COLUMNS,
    LOG_COLUMNS: LOG_COLUMNS,
    guardFormula: guardFormula,
    escapeCell: escapeCell,
    sessionsToRows: sessionsToRows,
    serialize: serialize,
    serializeLog: serializeLog,
    parse: parse,
    dedupe: dedupe
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
