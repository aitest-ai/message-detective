(function (root) {
  async function details(session, messages, openField, config) {
    const byId = {};
    (messages || []).forEach(function (item) { byId[item.id] = item; });
    const itemIds = session.itemIds || [];
    let falseCount = 0;
    for (let i = 0; i < itemIds.length; i += 1) {
      const item = byId[itemIds[i]];
      if (!item) throw new Error("missing-item");
      const answer = await openField(item.sealed.answer, item.id, "answer");
      if (!answer.truth) falseCount += 1;
    }
    const rows = [];
    const records = session.records || [];
    for (let r = 0; r < records.length; r += 1) {
      const record = records[r];
      const item = byId[record.itemId];
      if (!item) continue;
      const answer = await openField(item.sealed.answer, item.id, "answer");
      const teacher = await openField(item.sealed.teacher, item.id, "teacher");
      const correct = record.finalJudgment === "c3" ? null : ((record.finalJudgment === "c1") === Boolean(answer.truth));
      const keys = teacher.key_clues || [];
      rows.push({
        itemId: record.itemId,
        claim: record.claim || item.message,
        judgment: record.finalJudgment,
        confidence: Number(record.finalConfidence),
        correct: correct,
        delta: root.MDAScore.scoreDelta(correct, record.finalConfidence, record.finalJudgment, config),
        truth: Boolean(answer.truth),
        explanation: answer.credible_reason || "",
        keyClueChecked: (record.clues || []).some(function (clue) { return keys.indexOf(clue) !== -1; })
      });
    }
    return { rows: rows, actual: { falseCount: falseCount, total: itemIds.length } };
  }

  root.MDAGrade = { details: details };
})(typeof globalThis !== "undefined" ? globalThis : this);
