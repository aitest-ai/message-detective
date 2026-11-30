(function (root) {
  function pickFace(table, state) {
    const rules = (table && table.rules) || [];
    const snapshot = state || {};
    for (let i = 0; i < rules.length; i += 1) {
      const rule = rules[i];
      if (rule.when === "cluesAtLeast" && Number(snapshot.clues || 0) >= Number(rule.n || 0)) return rule.face;
      if (rule.when === "placementAtLeast" && Number(snapshot.placement || 0) >= Number(rule.n || 0)) return rule.face;
      if (rule.when === "parked" && snapshot.parked) return rule.face;
      if (rule.when === "unsure" && snapshot.unsure) return rule.face;
      if (rule.when === "revised" && snapshot.revised) return rule.face;
      if (rule.when === "default") return rule.face;
    }
    return "calm";
  }

  root.MDAFace = { pickFace: pickFace };
})(typeof globalThis !== "undefined" ? globalThis : this);
