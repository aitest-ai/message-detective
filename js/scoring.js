(function (root) {
  function probability(confidence, config) {
    const value = config.confidenceMap[String(confidence)];
    if (typeof value !== "number") throw new Error("bad-confidence");
    return value;
  }

  function percentLabel(confidence, config) {
    return String(Math.round(probability(confidence, config) * 100));
  }

  function scoreDelta(correct, confidence, judgment, config) {
    if (judgment === "c3" || correct == null) return 0;
    const bet = Number(confidence);
    if (correct) return bet;
    if (bet >= config.overconfidentAt) return -(bet * 2);
    return -bet;
  }

  function gradedRows(rows) {
    return rows.filter(function (row) {
      return row.judgment !== "c3" && row.correct != null;
    });
  }

  function brierParts(rows, config) {
    return gradedRows(rows).map(function (row) {
      const p = probability(row.confidence, config);
      const outcome = row.correct ? 1 : 0;
      return (p - outcome) * (p - outcome);
    });
  }

  function brierScore(rows, config) {
    const parts = brierParts(rows, config);
    if (!parts.length) return null;
    const sum = parts.reduce(function (total, part) { return total + part; }, 0);
    return sum / parts.length;
  }

  function roundBrier(value) {
    if (value == null || !Number.isFinite(value)) return null;
    return Math.round((value + Number.EPSILON) * 1000) / 1000;
  }

  function formatBrier(value) {
    if (value == null || !Number.isFinite(Number(value))) return "";
    const millis = Math.round((Number(value) + Number.EPSILON) * 1000);
    const sign = millis < 0 ? "-" : "";
    const abs = Math.abs(millis);
    return sign + Math.floor(abs / 1000) + "." + String(abs % 1000).padStart(3, "0");
  }

  function accuracyByConfidence(rows) {
    const out = {
      1: { correct: 0, total: 0 },
      2: { correct: 0, total: 0 },
      3: { correct: 0, total: 0 },
      4: { correct: 0, total: 0 }
    };
    gradedRows(rows).forEach(function (row) {
      const bucket = out[row.confidence];
      if (!bucket) return;
      bucket.total += 1;
      if (row.correct) bucket.correct += 1;
    });
    return out;
  }

  function unsureRate(rows) {
    if (!rows.length) return { count: 0, total: 0, rate: null };
    const count = rows.filter(function (row) { return row.judgment === "c3"; }).length;
    return { count: count, total: rows.length, rate: count / rows.length };
  }

  function floorOutcome(start, deltas) {
    let balance = Number(start) || 0;
    let hits = 0;
    (deltas || []).forEach(function (delta) {
      const next = balance + Number(delta || 0);
      if (balance > 0 && next <= 0) hits += 1;
      balance = next;
    });
    return { raw: balance, hits: hits, shown: Math.max(0, balance) };
  }

  function bias(rows, config, actual) {
    const decided = rows.filter(function (row) {
      return row.judgment === "c1" || row.judgment === "c2";
    });
    const minimum = Math.max(4, Number(config.biasMinSamples) || 4);
    if (decided.length < minimum || !actual || !actual.total) {
      return {
        code: "few",
        label: "有下判斷的題還不夠，先不說有沒有偏向。",
        note: "需再查不算進可信或不可信。至少要有 " + minimum + " 則明確判斷，才和今天的真假比例比較。"
      };
    }
    const doubt = decided.filter(function (row) { return row.judgment === "c2"; }).length;
    const trust = decided.length - doubt;
    const studentFalse = doubt / decided.length;
    const studentTrue = trust / decided.length;
    const actualFalse = actual.falseCount / actual.total;
    const actualTrue = 1 - actualFalse;
    let code = "mix";
    let label = "這次沒有明顯的一律判真或一律判假。";
    if (studentFalse >= 0.75 && studentFalse - actualFalse >= 0.25) {
      code = "c2";
      label = "一律判假：你選不可信的比例，高出今天實際的不可信比例一截。";
    } else if (studentTrue >= 0.75 && studentTrue - actualTrue >= 0.25) {
      code = "c1";
      label = "一律判真：你選可信的比例，高出今天實際的可信比例一截。";
    }
    return {
      code: code,
      label: label,
      note: code === "mix" ? "刊登和退稿都有，沒有明顯偏一邊。" : "和這一批稿的實際情況比起來，差了一截。這裡不寫精確百分比。"
    };
  }

  function starsFor(scored) {
    if (!scored.length || scored.length < 2) return null;
    const correct = scored.filter(function (row) { return row.correct; }).length;
    const ratio = correct / scored.length;
    if (ratio >= 0.8) return 3;
    if (ratio >= 0.5) return 2;
    if (ratio > 0) return 1;
    return 0;
  }

  function titleFor(stars) {
    if (stars == null) return "這章下判斷的稿太少，先不給稱號";
    if (stars >= 3) return "總編目光";
    if (stars === 2) return "副刊編輯";
    if (stars === 1) return "見習校對";
    return "還在學排版";
  }

  function coinsBand(shown, start, state) {
    if (state === "hidden") return "hidden";
    if (shown <= 0) return "見底";
    if (shown < start) return "變少";
    return "還在";
  }

  function studentSummary(rows, config, actual) {
    const accuracy = accuracyByConfidence(rows);
    const unsure = unsureRate(rows);
    const scored = gradedRows(rows);
    const buckets = {};
    [1, 2, 3, 4].forEach(function (level) {
      const bucket = accuracy[level];
      if (!bucket.total) buckets[level] = { state: "empty" };
      else if (bucket.total < 2) buckets[level] = { state: "hidden", total: bucket.total };
      else buckets[level] = { state: "show", correct: bucket.correct, total: bucket.total };
    });
    const coins = floorOutcome(config.startingCoins, rows.map(function (row) {
      return scoreDelta(row.correct, row.confidence, row.judgment, config);
    }));
    const brierRaw = brierScore(rows, config);
    const stars = starsFor(scored);
    const coinsState = scored.length < 2 ? "hidden" : "show";
    return {
      buckets: buckets,
      unsure: { count: unsure.count, total: unsure.total },
      brier: scored.length >= 2 ? roundBrier(brierRaw) : null,
      brierState: scored.length === 0 ? "none" : scored.length === 1 ? "hidden" : "show",
      coinsShown: scored.length < 2 ? null : coins.shown,
      coinsState: coinsState,
      coinsBand: coinsBand(coins.shown, config.startingCoins, coinsState),
      stars: stars,
      title: titleFor(stars),
      bias: bias(rows, config, actual)
    };
  }

  root.MDAScore = {
    probability: probability,
    percentLabel: percentLabel,
    scoreDelta: scoreDelta,
    brierParts: brierParts,
    brierScore: brierScore,
    roundBrier: roundBrier,
    formatBrier: formatBrier,
    accuracyByConfidence: accuracyByConfidence,
    unsureRate: unsureRate,
    floorOutcome: floorOutcome,
    bias: bias,
    starsFor: starsFor,
    titleFor: titleFor,
    studentSummary: studentSummary
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
