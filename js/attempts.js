(function (root) {
  function id(classCode, seat) {
    return String(classCode) + "|" + String(seat);
  }

  function canon(row) {
    return JSON.stringify({
      classCode: row.classCode || "",
      seat: String(row.seat || ""),
      periodId: row.periodId || "",
      startedAt: row.startedAt || ""
    });
  }

  function readMap(store, keys) {
    return store.readJson(keys.attempts, {}) || {};
  }

  async function read(store, keys, classCode, seat, verify) {
    const row = readMap(store, keys)[id(classCode, seat)];
    if (!row) return null;
    if (typeof verify !== "function" || !(await verify(canon(row), row.mac))) return { invalid: true };
    return row;
  }

  async function write(store, keys, row, sign) {
    const body = {
      classCode: row.classCode,
      seat: String(row.seat),
      periodId: row.periodId,
      startedAt: row.startedAt
    };
    body.mac = await sign(canon(body));
    const map = readMap(store, keys);
    map[id(body.classCode, body.seat)] = body;
    store.writeJson(keys.attempts, map);
    return body;
  }

  function clear(store, keys, classCode, seat) {
    const map = readMap(store, keys);
    delete map[id(classCode, seat)];
    store.writeJson(keys.attempts, map);
  }

  root.MDAAttempts = {
    canon: canon,
    read: read,
    write: write,
    clear: clear
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
