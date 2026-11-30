(function (root) {
  function emptyBook() { return {}; }

  function canon(book) {
    const out = {};
    Object.keys(book || {}).sort().forEach(function (classCode) {
      const seats = book[classCode] || {};
      out[classCode] = {};
      Object.keys(seats).sort().forEach(function (seat) {
        out[classCode][seat] = String(seats[seat]);
      });
    });
    return JSON.stringify(out);
  }

  function roll(bytes) {
    const value = bytes && bytes.length ? bytes[0] : 0;
    return String(value % 100).padStart(2, "0");
  }

  function assign(book, classCode, seat, code) {
    const next = JSON.parse(canon(book || {}));
    if (!next[classCode]) next[classCode] = {};
    next[classCode][String(seat)] = String(code);
    return next;
  }

  function codeFor(book, classCode, seat) {
    const row = book && book[classCode];
    if (!row || row[String(seat)] == null) return "";
    return String(row[String(seat)]);
  }

  async function load(store, keys, verify) {
    const box = store.readJson(keys.seatPass, null);
    if (!box || !box.book) return emptyBook();
    if (typeof verify !== "function" || !(await verify(canon(box.book), box.mac))) return null;
    return box.book;
  }

  async function save(store, keys, book, sign) {
    const body = JSON.parse(canon(book || {}));
    const mac = await sign(canon(body));
    store.writeJson(keys.seatPass, { book: body, mac: mac });
    return body;
  }

  root.MDASeatPass = {
    canon: canon,
    roll: roll,
    assign: assign,
    codeFor: codeFor,
    load: load,
    save: save
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
