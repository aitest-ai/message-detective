(function (root) {
  const CLUES = [
    { id: "source", label: "來源" },
    { id: "date", label: "日期" },
    { id: "other_media", label: "其他媒體怎麼說" },
    { id: "image_search", label: "圖片反搜（模擬）" }
  ];

  const JUDGMENTS = {
    c1: "刊登",
    c2: "退稿",
    c3: "先壓著"
  };

  const PLACEMENTS = {
    1: "讀者投書",
    2: "小角落",
    3: "內頁",
    4: "頭版"
  };

  function clueLabel(id) {
    const found = CLUES.find(function (clue) { return clue.id === id; });
    return found ? found.label : "";
  }

  function judgmentLabel(code) {
    return JUDGMENTS[code] || "";
  }

  function placementLabel(level) {
    return PLACEMENTS[Number(level)] || "";
  }

  root.MDALabels = {
    CLUES: CLUES,
    JUDGMENTS: JUDGMENTS,
    PLACEMENTS: PLACEMENTS,
    clueLabel: clueLabel,
    judgmentLabel: judgmentLabel,
    placementLabel: placementLabel
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
