(function (root) {
  function weakReason(pin) {
    if (!root.MDAPinPolicy) return "PIN 檢查還沒載入。";
    return root.MDAPinPolicy.weakReason(pin);
  }

  function delayMs(fails) {
    const n = Number(fails) || 0;
    if (n <= 3) return 2000;
    let delay = 2000;
    for (let i = 3; i < n; i += 1) {
      if (delay > 1e15) return delay;
      delay *= 2;
    }
    return delay;
  }

  async function digest(text) {
    const buf = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
    const bytes = new Uint8Array(buf);
    let hex = "";
    for (let i = 0; i < bytes.length; i += 1) hex += bytes[i].toString(16).padStart(2, "0");
    return hex;
  }

  async function chainValid(chain, salt) {
    if (!Array.isArray(chain)) return false;
    let prev = "";
    for (let i = 0; i < chain.length; i += 1) {
      const link = chain[i];
      if (!link || typeof link.t !== "number" || typeof link.h !== "string") return false;
      if (i && link.t < chain[i - 1].t) return false;
      const expect = await digest(prev + "|" + link.t + "|" + salt + "|" + (i + 1));
      if (expect !== link.h) return false;
      prev = link.h;
    }
    return true;
  }

  async function extendChain(chain, salt, now) {
    const prev = chain.length ? chain[chain.length - 1].h : "";
    const t = Number(now);
    const h = await digest(prev + "|" + t + "|" + salt + "|" + (chain.length + 1));
    return chain.concat([{ t: t, h: h }]);
  }

  function lockUntil(chain) {
    if (!chain || !chain.length) return 0;
    return chain[chain.length - 1].t + delayMs(chain.length);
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

  function savedBox(box, chain) {
    return {
      salt: box.salt,
      hash: box.hash,
      fails: chain.length,
      lockedUntil: lockUntil(chain),
      chain: chain
    };
  }

  async function resolve(store, keys) {
    const boxes = [readBox(store, keys.pin), readBox(store, keys.pinShadow)].concat(echoesFromSessions(store, keys)).filter(Boolean);
    if (!boxes.length) return null;
    const salt = boxes[0].salt;
    const hash = boxes[0].hash;
    let best = [];
    for (let i = 0; i < boxes.length; i += 1) {
      if (boxes[i].salt !== salt || boxes[i].hash !== hash) continue;
      const chain = Array.isArray(boxes[i].chain) ? boxes[i].chain : [];
      if (await chainValid(chain, salt) && chain.length >= best.length) best = chain;
    }
    const saved = savedBox({ salt: salt, hash: hash }, best);
    if (keys.pin) store.writeJson(keys.pin, saved);
    if (keys.pinShadow) store.writeJson(keys.pinShadow, saved);
    return saved;
  }

  function writeAll(store, keys, box) {
    const saved = {
      salt: box.salt,
      hash: box.hash,
      fails: (box.chain || []).length,
      lockedUntil: lockUntil(box.chain || []),
      chain: box.chain || []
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
    writeAll: writeAll,
    extendChain: extendChain,
    chainValid: chainValid,
    lockUntil: lockUntil
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
