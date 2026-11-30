(function (root) {
  var MAX_MS = 2 * 60 * 60 * 1000;

  function readMap(store, keys) {
    return store.readJson(keys.periods, {}) || {};
  }

  function writeMap(store, keys, map) {
    store.writeJson(keys.periods, map);
  }

  function normalize(period, now) {
    if (!period || !period.id) return null;
    var copy = {
      id: period.id,
      classCode: period.classCode || "",
      startedAt: period.startedAt || "",
      endsAt: period.endsAt || "",
      status: period.status || "ended"
    };
    if (copy.status === "active" && now >= new Date(copy.endsAt).getTime()) copy.status = "ended";
    return copy;
  }

  function get(store, keys, classCode, now) {
    var map = readMap(store, keys);
    var period = normalize(map[classCode], now);
    if (!period) return null;
    if (!map[classCode] || map[classCode].status !== period.status) {
      map[classCode] = period;
      writeMap(store, keys, map);
    }
    return period;
  }

  function live(store, keys, classCode, now) {
    var period = get(store, keys, classCode, now);
    return period && period.status === "active" ? period : null;
  }

  function start(store, keys, classCode, now, id) {
    var map = readMap(store, keys);
    var period = {
      id: id,
      classCode: classCode,
      startedAt: new Date(now).toISOString(),
      endsAt: new Date(now + MAX_MS).toISOString(),
      status: "active"
    };
    map[classCode] = period;
    writeMap(store, keys, map);
    return period;
  }

  function setStatus(store, keys, classCode, status, now) {
    var period = get(store, keys, classCode, now);
    if (!period) return null;
    period.status = status;
    var map = readMap(store, keys);
    map[classCode] = period;
    writeMap(store, keys, map);
    return period;
  }

  root.MDAPeriod = {
    MAX_MS: MAX_MS,
    normalize: normalize,
    get: get,
    live: live,
    start: start,
    setStatus: setStatus
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
