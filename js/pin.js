(function (root) {
  function weakReason(pin) {
    const text = String(pin || "");
    if (!/^\d{4,8}$/.test(text)) return "PIN 要是 4 到 8 位數字。";
    if (/^(\d)\1+$/.test(text)) return "不能每一位都相同。";
    const digits = text.split("").map(function (ch) { return Number(ch); });
    let up = true;
    let down = true;
    for (let i = 1; i < digits.length; i += 1) {
      if (digits[i] !== digits[i - 1] + 1) up = false;
      if (digits[i] !== digits[i - 1] - 1) down = false;
    }
    if (up || down) return "不能是連號，例如 1234 或 4321。";
    return "";
  }

  function delayMs(fails) {
    const n = Number(fails) || 0;
    if (n <= 1) return 2000;
    if (n === 2) return 5000;
    if (n === 3) return 15000;
    if (n === 4) return 60000;
    return 300000;
  }

  function readBox(store, key) {
    if (!key) return null;
    const box = store.readJson(key, null);
    if (!box || typeof box.hash !== "string" || typeof box.salt !== "string") return null;
    return box;
  }

  function echoesFromSessions(store, keys) {
    const found = [];
    const current = store.readJson(keys.current, null);
    const history = store.readJson(keys.history, []);
    const list = [];
    if (current) list.push(current);
    (history || []).forEach(function (item) { list.push(item); });
    list.forEach(function (item) {
      const echo = item && item.pinEcho;
      if (echo && typeof echo.hash === "string" && typeof echo.salt === "string") found.push(echo);
    });
    return found;
  }

  function recordsRemain(store, keys) {
    const current = store.readJson(keys.current, null);
    const history = store.readJson(keys.history, []);
    return Boolean(current) || (history || []).length > 0;
  }

  function resolve(store, keys) {
    const boxes = [readBox(store, keys.pin), readBox(store, keys.pinShadow)].concat(echoesFromSessions(store, keys));
    const box = boxes.filter(Boolean).sort(function (a, b) { return (b.fails || 0) - (a.fails || 0); })[0] || null;
    if (!box) return null;
    const saved = {
      salt: box.salt,
      hash: box.hash,
      fails: box.fails || 0,
      lockedUntil: box.lockedUntil || 0
    };
    if (keys.pin) store.writeJson(keys.pin, saved);
    if (keys.pinShadow) store.writeJson(keys.pinShadow, saved);
    return saved;
  }

  function writeAll(store, keys, box) {
    const saved = {
      salt: box.salt,
      hash: box.hash,
      fails: box.fails || 0,
      lockedUntil: box.lockedUntil || 0
    };
    store.writeJson(keys.pin, saved);
    store.writeJson(keys.pinShadow, saved);
    return saved;
  }

  root.MDAPin = {
    weakReason: weakReason,
    delayMs: delayMs,
    recordsRemain: recordsRemain,
    resolve: resolve,
    writeAll: writeAll
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
