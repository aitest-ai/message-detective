(function (root) {
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashSeed(text) {
    var h = 2166136261;
    var s = String(text);
    for (var i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function shuffle(list, rand) {
    var copy = list.slice();
    for (var i = copy.length - 1; i > 0; i -= 1) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  async function drawDays(messages, seedText) {
    var trues = [];
    var falses = [];
    for (var i = 0; i < messages.length; i += 1) {
      var item = messages[i];
      var answer = await root.MDACodec.unseal(item.sealed.answer, item.id, "answer");
      if (answer.truth) trues.push(item.id);
      else falses.push(item.id);
    }
    if (trues.length !== 6 || falses.length !== 6) throw new Error("bank-balance");
    var rand = mulberry32(hashSeed(seedText));
    var day1 = [];
    var day2 = [];
    for (var attempt = 0; attempt < 50; attempt += 1) {
      var k1 = 2 + Math.floor(rand() * 3);
      var t = shuffle(trues, rand);
      var f = shuffle(falses, rand);
      day1 = shuffle(t.slice(0, k1).concat(f.slice(0, 6 - k1)), rand);
      day2 = shuffle(t.slice(k1).concat(f.slice(6 - k1)), rand);
      var in1 = day1.indexOf("M04") !== -1 && day1.indexOf("M12") !== -1;
      var in2 = day2.indexOf("M04") !== -1 && day2.indexOf("M12") !== -1;
      if (!in1 && !in2) return { day1: day1, day2: day2 };
    }
    return { day1: day1, day2: day2 };
  }

  root.MDADraw = { drawDays: drawDays, hashSeed: hashSeed };
})(typeof globalThis !== "undefined" ? globalThis : this);
