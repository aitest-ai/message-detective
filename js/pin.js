(function (root) {
  const COMMON = {
    "123456": 1, "654321": 1, "111111": 1, "000000": 1, "123123": 1, "121212": 1,
    "112233": 1, "147258": 1, "258147": 1, "258369": 1, "147369": 1, "123654": 1,
    "321654": 1, "456789": 1, "789456": 1, "159357": 1, "357159": 1, "135790": 1,
    "024680": 1, "123789": 1, "123321": 1, "112211": 1, "101010": 1, "010101": 1,
    "121314": 1, "102030": 1, "010203": 1, "258025": 1, "085258": 1, "147147": 1,
    "258258": 1, "369369": 1, "1234567": 1, "12345678": 1, "87654321": 1,
    "11111111": 1, "00000000": 1, "12121212": 1, "12341234": 1, "11223344": 1
  };
  const COLUMNS = ["147", "258", "369", "741", "852", "963", "123", "456", "789", "321", "654", "987", "159", "357", "753", "951"];

  function columnWalk(text) {
    function walk(rest) {
      if (!rest) return true;
      for (let i = 0; i < COLUMNS.length; i += 1) {
        if (rest.indexOf(COLUMNS[i]) === 0 && walk(rest.slice(COLUMNS[i].length))) return true;
      }
      return false;
    }
    return walk(text);
  }

  function weakReason(pin) {
    const text = String(pin || "");
    if (!/^\d{6,8}$/.test(text)) return "PIN 至少要 6 位數字，最多 8 位。";
    if (/^(\d)\1+$/.test(text)) return "不能每一位都相同。";
    if (COMMON[text]) return "這組太常見，換一組。";
    const digits = text.split("").map(function (ch) { return Number(ch); });
    let up = true;
    let down = true;
    const step = digits[1] - digits[0];
    let sameStep = step !== 0;
    for (let i = 1; i < digits.length; i += 1) {
      if (digits[i] !== digits[i - 1] + 1) up = false;
      if (digits[i] !== digits[i - 1] - 1) down = false;
      if (digits[i] - digits[i - 1] !== step) sameStep = false;
    }
    if (up || down || sameStep) return "不能是連號或固定間隔。";
    for (let size = 1; size <= Math.floor(text.length / 2); size += 1) {
      if (text.length % size === 0 && text.slice(0, size).repeat(text.length / size) === text) {
        return "不能是重複的數字。";
      }
    }
    const pairs = text.match(/(\d)\1/g);
    if (pairs && pairs.join("") === text) return "不能是兩兩重複。";
    if (columnWalk(text)) return "不能用鍵盤上的直線。";
    return "";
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
