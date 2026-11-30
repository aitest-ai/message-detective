(function (root) {
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashSeed(text) {
    let h = 2166136261;
    const s = String(text);
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function shuffle(list, rand) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function dealDays(messages, seedText, perDay) {
    const ids = shuffle((messages || []).map(function (item) { return item.id; }), mulberry32(hashSeed(seedText)));
    const size = Math.max(3, Number(perDay) || 6);
    const days = [];
    for (let i = 0; i + size <= ids.length; i += size) days.push(ids.slice(i, i + size));
    if (!days.length && ids.length) days.push(ids.slice());
    return { days: days };
  }

  function dealSeat(messages, seedText, count) {
    const ids = shuffle((messages || []).map(function (item) { return item.id; }), mulberry32(hashSeed(seedText)));
    const need = Math.max(6, Number(count) || 12);
    const picked = ids.length > need ? ids.slice(0, need) : ids.slice();
    const day1 = picked.slice(0, 6);
    const day2 = picked.slice(6, 12);
    return { day1: day1, day2: day2, sameSet: ids.length <= need, picked: picked };
  }

  root.MDADeal = { dealDays: dealDays, dealSeat: dealSeat, hashSeed: hashSeed };
})(typeof globalThis !== "undefined" ? globalThis : this);
