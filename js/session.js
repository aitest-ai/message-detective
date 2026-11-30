(function (root) {
  function safeRecord(record) {
    record = record || {};
    return {
      itemId: record.itemId || "",
      claim: record.claim || "",
      order: Number(record.order || 0),
      clues: (record.clues || []).slice(0, 4),
      firstJudgment: record.firstJudgment || "",
      firstConfidence: Number(record.firstConfidence || 0),
      finalJudgment: record.finalJudgment || "",
      finalConfidence: Number(record.finalConfidence || 0),
      reasons: (record.reasons || []).slice(),
      editorTurns: Number(record.editorTurns || 0),
      blockedCount: Number(record.blockedCount || 0),
      pleading: Number(record.pleading || 0),
      frustration: Boolean(record.frustration),
      needsCare: Boolean(record.needsCare),
      needsCareCategory: record.needsCare ? (record.needsCareCategory || "") : "",
      needsCareLevel: record.needsCare ? (record.needsCareLevel || "") : "",
      needsCareTerm: record.needsCare ? (record.needsCareTerm || "") : "",
      needsCareTime: record.needsCare ? (record.needsCareTime || "") : ""
    };
  }

  function canon(session) {
    var draft = session.draft || {};
    return JSON.stringify({
      v: 5,
      classCode: session.classCode || "",
      code: session.code || "",
      day: Number(session.day || 0),
      sessionId: session.sessionId || "",
      seed: session.seed || "",
      graded: Boolean(session.graded),
      phase: session.phase || "",
      index: Number(session.index || 0),
      itemIds: session.itemIds || [],
      records: (session.records || []).map(safeRecord),
      draft: {
        stage: draft.stage || "",
        plan: draft.plan || [],
        cursor: Number(draft.cursor || 0),
        firstJudgment: draft.firstJudgment || null,
        firstConfidence: draft.firstConfidence == null ? null : Number(draft.firstConfidence),
        pendingJudgment: draft.pendingJudgment || null,
        pendingConfidence: draft.pendingConfidence == null ? null : Number(draft.pendingConfidence),
        reasons: draft.reasons || [],
        opened: draft.opened || {}
      },
      summary: session.summary || null,
      passSalt: session.passSalt || "",
      passHash: session.passHash || "",
      chapter: Number(session.chapter || 0),
      staminaLeft: session.staminaLeft == null ? null : Number(session.staminaLeft),
      trust: session.trust == null ? null : Number(session.trust),
      parked: session.parked || {},
      reveals: session.reveals || {},
      pinEcho: session.pinEcho || null,
      periodId: session.periodId || "",
      passLock: session.passLock || []
    });
  }

  function validateClose(session, expectedCount) {
    var cluesOk = { source: true, date: true, other_media: true, image_search: true };
    if (!session) return "missing";
    if (session.graded) return "graded";
    if (!Array.isArray(session.itemIds) || session.itemIds.length !== expectedCount) return "count";
    if (new Set(session.itemIds).size !== expectedCount) return "dup";
    if (session.phase !== "locked") return "phase";
    if (Number(session.index) !== expectedCount - 1) return "index";
    if (!Array.isArray(session.records) || session.records.length !== expectedCount) return "records";
    for (var i = 0; i < expectedCount; i += 1) {
      var record = session.records[i];
      if (!record || record.itemId !== session.itemIds[i]) return "order";
      if (["c1", "c2", "c3"].indexOf(record.finalJudgment) === -1) return "judge";
      var coin = Number(record.finalConfidence);
      if (!(coin >= 1 && coin <= 4)) return "coin";
      var clues = record.clues || [];
      if (clues.length > 4) return "stamina";
      for (var c = 0; c < clues.length; c += 1) {
        if (!cluesOk[clues[c]]) return "clue";
      }
    }
    return "";
  }

  function chapterIds(itemIds, chapter, size) {
    const start = Number(chapter || 0) * Number(size || 3);
    return (itemIds || []).slice(start, start + Number(size || 3));
  }

  root.MDASession = {
    safeRecord: safeRecord,
    canon: canon,
    validateClose: validateClose,
    chapterIds: chapterIds
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
