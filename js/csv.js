(function (root) {
  const COLUMNS = [
    "anon_id", "day", "message_id", "order_in_day", "initial_judgment", "initial_confidence",
    "clue_1", "clue_2", "clue_3", "stamina_used", "final_judgment", "final_confidence",
    "changed", "change_reason_option", "truth", "correct", "unsure", "coin_delta",
    "key_clue_checked", "editor_turns", "editor_blocked_count", "pleading_count",
    "frustration_flag", "needs_care", "needs_care_category"
  ];

  const LOG_COLUMNS = ["anon_id", "message_id", "phase", "script_slot", "variant_index", "blocked_text", "rules_hit", "fallback_text", "time"];

  function guardFormula(value) {
    const text = String(value == null ? "" : value);
    if (/^[=+\-@\t\r]/.test(text)) return "'" + text;
    return text;
  }

  function escapeCell(value) {
    const text = guardFormula(value);
    if (/[",\n\r]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function reasonText(ids, options) {
    const map = new Map((options || []).map(function (option) { return [option.id, option.text]; }));
    return (ids || []).map(function (id) { return map.get(id) || id; }).join("；");
  }

  function clueText(ids) {
    return (ids || []).map(function (id) { return root.MDALabels.clueLabel(id); }).filter(Boolean).join(" > ");
  }

  function formatBrier(value) {
    if (value == null || value === "" || Number.isNaN(Number(value))) return "";
    return String(Math.round(Number(value) * 10000) / 10000);
  }

  function formatDelta(value) {
    if (value == null || value === "") return "";
    const num = Number(value);
    if (Number.isNaN(num)) return String(value);
    if (num > 0) return "+" + String(num);
    return String(num);
  }

  function correctText(record, closed) {
    if (!closed) return "";
    if (!record || record.finalJudgment === "c3") return "";
    if (record.correct === true) return "對";
    if (record.correct === false) return "錯";
    return "";
  }

  function inputLabel(code) {
    if (code === "safety") return "安全";
    if (code === "distress") return "挫折";
    if (code === "neutral") return "一般";
    return "無";
  }

  function pyBool(flag) {
    return flag ? "True" : "False";
  }

  function sessionsToRows(sessions, reasonOptions) {
    const rows = [];
    (sessions || []).forEach(function (session) {
      const closed = Boolean(session.graded && session.closedAt);
      (session.records || []).forEach(function (record) {
        const clues = record.clues || [];
        const changed = record.firstJudgment !== record.finalJudgment || record.firstConfidence !== record.finalConfidence;
        const row = {};
        row.anon_id = session.code || "";
        row.day = session.day == null ? "" : String(session.day);
        row.message_id = record.itemId || "";
        row.order_in_day = String((record.order || 0) + 1);
        row.initial_judgment = root.MDALabels.judgmentLabel(record.firstJudgment);
        row.initial_confidence = record.firstConfidence == null ? "" : String(record.firstConfidence);
        row.clue_1 = clues[0] || "";
        row.clue_2 = clues[1] || "";
        row.clue_3 = clues[2] || "";
        row.stamina_used = String(clues.length);
        row.final_judgment = root.MDALabels.judgmentLabel(record.finalJudgment);
        row.final_confidence = record.finalConfidence == null ? "" : String(record.finalConfidence);
        row.changed = pyBool(changed);
        row.change_reason_option = changed ? reasonText(record.reasons, reasonOptions) : "";
        row.truth = closed && record.truthLabel ? record.truthLabel : "";
        row.correct = !closed || record.finalJudgment === "c3" ? "" : pyBool(Boolean(record.correct));
        row.unsure = pyBool(record.finalJudgment === "c3");
        row.coin_delta = closed ? String(Number(record.delta || 0)) : "";
        row.key_clue_checked = closed ? pyBool(Boolean(record.keyClueChecked)) : "";
        row.editor_turns = String(record.editorTurns || 0);
        row.editor_blocked_count = String(record.blockedCount || 0);
        row.pleading_count = String(record.pleading || 0);
        row.frustration_flag = pyBool(Boolean(record.frustration));
        row.needs_care = pyBool(Boolean(record.needsCare));
        row.needs_care_category = record.needsCare ? (record.needsCareCategory || "") : "";
        rows.push(row);
      });
    });
    return rows;
  }

  function serializeWith(columns, rows) {
    const lines = [columns.map(escapeCell).join(",")];
    (rows || []).forEach(function (row) {
      lines.push(columns.map(function (column) { return escapeCell(row[column]); }).join(","));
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
          if (source[i + 1] === '"') {
            cell += '"';
            i += 1;
          } else {
            quoted = false;
          }
        } else {
          cell += ch;
        }
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === ",") {
        row.push(cell);
        cell = "";
      } else if (ch === "\n" || ch === "\r") {
        row.push(cell);
        table.push(row);
        row = [];
        cell = "";
        if (ch === "\r" && source[i + 1] === "\n") i += 1;
      } else {
        cell += ch;
      }
    }
    if (cell.length || row.length) {
      row.push(cell);
      table.push(row);
    }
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
    return [row.anon_id, row.day, row.message_id, row.order_in_day].join("\u001f");
  }

  function rank(row) {
    return row.truth ? 2 : 1;
  }

  function dedupe(rows) {
    const map = new Map();
    let skipped = 0;
    (rows || []).forEach(function (row) {
      const key = rowKey(row);
      const prev = map.get(key);
      if (!prev) {
        map.set(key, row);
        return;
      }
      skipped += 1;
      if (rank(row) > rank(prev)) map.set(key, row);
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
