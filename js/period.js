(function (root) {
  var MAX_MS = 2 * 60 * 60 * 1000;

  function readMap(store, keys) {
    return store.readJson(keys.periods, {}) || {};
  }

  function writeMap(store, keys, map) {
    store.writeJson(keys.periods, map);
  }

  function canon(period) {
    return JSON.stringify({
      id: period.id || "",
      classCode: period.classCode || "",
      startedAt: period.startedAt || "",
      endsAt: period.endsAt || "",
      status: period.status || ""
    });
  }

  function endFromStart(startedAt) {
    const start = Date.parse(startedAt);
    if (!Number.isFinite(start)) return "";
    return new Date(start + MAX_MS).toISOString();
  }

  function shapeOk(period) {
    if (!period || !period.id || !period.startedAt || !period.endsAt) return false;
    return Date.parse(period.endsAt) === Date.parse(period.startedAt) + MAX_MS;
  }

  function view(period, now) {
    const copy = {
      id: period.id,
      classCode: period.classCode || "",
      startedAt: period.startedAt,
      endsAt: endFromStart(period.startedAt),
      status: period.status || "ended",
      mac: period.mac || ""
    };
    if (copy.status !== "revoked" && copy.status !== "ended" && now >= Date.parse(copy.endsAt)) {
      copy.status = "ended";
    }
    return copy;
  }

  function normalize(period, now) {
    if (!shapeOk(period)) return null;
    return view(period, now);
  }

  async function accept(period, verify) {
    if (!shapeOk(period) || typeof verify !== "function") return null;
    if (!(await verify(canon(period), period.mac))) return null;
    return period;
  }

  async function get(store, keys, classCode, now, verify) {
    const raw = readMap(store, keys)[classCode];
    const ok = await accept(raw, verify);
    if (!ok) return null;
    return view(ok, now);
  }

  async function live(store, keys, classCode, now, verify) {
    const period = await get(store, keys, classCode, now, verify);
    return period && period.status === "active" ? period : null;
  }

  async function start(store, keys, classCode, now, id, sign) {
    const startedAt = new Date(now).toISOString();
    const period = {
      id: id,
      classCode: classCode,
      startedAt: startedAt,
      endsAt: endFromStart(startedAt),
      status: "active"
    };
    period.mac = await sign(canon(period));
    const map = readMap(store, keys);
    map[classCode] = period;
    writeMap(store, keys, map);
    return view(period, now);
  }

  async function setStatus(store, keys, classCode, status, now, sign, verify) {
    const current = await get(store, keys, classCode, now, verify);
    if (!current) return null;
    const raw = readMap(store, keys)[classCode];
    const next = {
      id: raw.id,
      classCode: raw.classCode,
      startedAt: raw.startedAt,
      endsAt: endFromStart(raw.startedAt),
      status: status
    };
    next.mac = await sign(canon(next));
    const map = readMap(store, keys);
    map[classCode] = next;
    writeMap(store, keys, map);
    return view(next, now);
  }

  function taipeiTime(iso) {
    const date = new Date(iso);
    if (!Number.isFinite(date.getTime())) return "";
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Taipei",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).format(date);
  }

  root.MDAPeriod = {
    MAX_MS: MAX_MS,
    canon: canon,
    endFromStart: endFromStart,
    normalize: normalize,
    get: get,
    live: live,
    start: start,
    setStatus: setStatus,
    taipeiTime: taipeiTime
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
