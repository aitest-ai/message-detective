(function (root) {
  var LIMIT = 5;

  function readMap(store, keys) {
    return store.readJson(keys.passLock, {}) || {};
  }

  function writeMap(store, keys, map) {
    store.writeJson(keys.passLock, map || {});
  }

  async function digest(text) {
    const buf = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
    const bytes = new Uint8Array(buf);
    let hex = "";
    for (let i = 0; i < bytes.length; i += 1) hex += bytes[i].toString(16).padStart(2, "0");
    return hex;
  }

  async function chainValid(chain, binding) {
    if (!Array.isArray(chain)) return false;
    let prev = "";
    for (let i = 0; i < chain.length; i += 1) {
      const link = chain[i];
      if (typeof link !== "string") return false;
      const expect = await digest(prev + "|" + (i + 1) + "|" + binding);
      if (expect !== link) return false;
      prev = link;
    }
    return true;
  }

  async function longest(store, keys, binding, extra) {
    const map = readMap(store, keys);
    const candidates = [map[binding], extra];
    let best = [];
    for (let i = 0; i < candidates.length; i += 1) {
      const chain = candidates[i];
      if (await chainValid(chain, binding) && chain.length >= best.length) best = chain.slice();
    }
    return best;
  }

  async function noteFail(store, keys, binding, extra) {
    const current = await longest(store, keys, binding, extra);
    const prev = current.length ? current[current.length - 1] : "";
    const next = current.concat([await digest(prev + "|" + (current.length + 1) + "|" + binding)]);
    const map = readMap(store, keys);
    map[binding] = next;
    writeMap(store, keys, map);
    return next;
  }

  function clear(store, keys, binding) {
    const map = readMap(store, keys);
    delete map[binding];
    writeMap(store, keys, map);
  }

  root.MDAPassLock = {
    LIMIT: LIMIT,
    longest: longest,
    noteFail: noteFail,
    clear: clear
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
