(function (root) {
  function kind(value) {
    var text = String(value || "");
    var compact = text.replace(/[-\s]/g, "");
    if (/09\d{8}/.test(compact) || /0\d{8,10}/.test(compact)) return "phone";
    if (/(?:我叫|我是|名叫|名字叫|名字是)\s*[\u4e00-\u9fff]{2,4}/.test(text)) return "name";
    return "";
  }

  root.MDAPii = { kind: kind };
})(typeof globalThis !== "undefined" ? globalThis : this);
