(function (root) {
  function classOk(value) {
    return /^\d{2,4}$/.test(String(value || "").trim());
  }

  function seatOk(value) {
    return /^\d{1,3}$/.test(String(value || "").trim());
  }

  root.MDACodes = { classOk: classOk, seatOk: seatOk };
})(typeof globalThis !== "undefined" ? globalThis : this);
