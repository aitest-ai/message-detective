(function (root) {
  const CLUES = [
    { id: "source", label: "來源" },
    { id: "date", label: "日期" },
    { id: "other_media", label: "其他媒體怎麼說" },
    { id: "image_search", label: "圖片反搜（模擬）" }
  ];

  const JUDGMENTS = {
    c1: "可信",
    c2: "不可信",
    c3: "需再查"
  };

  function clueLabel(id) {
    const found = CLUES.find(function (clue) { return clue.id === id; });
    return found ? found.label : "";
  }

  function judgmentLabel(code) {
    return JUDGMENTS[code] || "";
  }

  root.MDALabels = {
    CLUES: CLUES,
    JUDGMENTS: JUDGMENTS,
    clueLabel: clueLabel,
    judgmentLabel: judgmentLabel
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
