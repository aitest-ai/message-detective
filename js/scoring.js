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

  function bias(rows, config) {
    const decided = rows.filter(function (row) {
      return row.judgment === "c1" || row.judgment === "c2";
    });
    if (decided.length < config.biasMinSamples) {
      return {
        code: "few",
        label: "判斷還太少，先不說有沒有偏向。",
        note: "可信和不可信加起來少於 " + config.biasMinSamples + " 則時，不貼偏向標籤。需再查不算在這裡面。"
      };
    }
    const trust = decided.filter(function (row) { return row.judgment === "c1"; }).length;
    const doubt = decided.length - trust;
    if (doubt / decided.length >= config.biasThreshold) {
      return {
        code: "c2",
        label: "一律判假",
        note: "你這次幾乎都選不可信。有些訊息其實禁得起查，可以再看一次線索。"
      };
    }
    if (trust / decided.length >= config.biasThreshold) {
      return {
        code: "c1",
        label: "一律判真",
        note: "你這次幾乎都選可信。來源不清楚的時候，可以考慮需再查。"
      };
    }
    return {
      code: "mix",
      label: "這次沒有明顯的一律判真或一律判假。",
      note: "你有時選可信，有時選不可信。"
    };
  }

  root.MDAScore = {
    probability: probability,
    percentLabel: percentLabel,
    scoreDelta: scoreDelta,
    brierParts: brierParts,
    brierScore: brierScore,
    accuracyByConfidence: accuracyByConfidence,
    unsureRate: unsureRate,
    bias: bias
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
