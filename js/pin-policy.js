(function (root) {
  const COMMON = {
    "123456": 1, "654321": 1, "111111": 1, "000000": 1, "123123": 1, "121212": 1,
    "112233": 1, "147258": 1, "258147": 1, "258369": 1, "147369": 1, "123654": 1,
    "321654": 1, "456789": 1, "789456": 1, "159357": 1, "357159": 1, "135790": 1,
    "024680": 1, "246810": 1, "123789": 1, "123321": 1, "112211": 1, "101010": 1,
    "010101": 1, "121314": 1, "102030": 1, "010203": 1, "258025": 1, "085258": 1,
    "147147": 1, "258258": 1, "369369": 1, "111222": 1, "000001": 1, "1234567": 1,
    "12345678": 1, "87654321": 1, "11111111": 1, "00000000": 1, "12121212": 1,
    "12341234": 1, "11223344": 1, "20150520": 1, "202611": 1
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

  function monthDay(text) {
    if (!/^\d{4}$/.test(text)) return false;
    const month = Number(text.slice(0, 2));
    const day = Number(text.slice(2));
    return month >= 1 && month <= 12 && day >= 1 && day <= 31;
  }

  function looksLikeDate(text) {
    if (/^(19|20)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(text)) return true;
    if (/^(19|20)\d{2}(0[1-9]|1[0-2])$/.test(text)) return true;
    if (/^\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(text)) return true;
    if (/^\d{3}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(text)) return true;
    if (text.length >= 4 && monthDay(text.slice(-4)) && /^(19|20|0\d|1\d\d)/.test(text)) return true;
    return false;
  }

  function repeatedChunk(text) {
    for (let size = 1; size <= Math.floor(text.length / 2); size += 1) {
      if (text.length % size === 0 && text.slice(0, size).repeat(text.length / size) === text) return true;
    }
    return false;
  }

  function twoRuns(text) {
    return /^(\d)\1+(\d)\2+$/.test(text);
  }

  function nearRepeat(text) {
    const counts = {};
    for (let i = 0; i < text.length; i += 1) counts[text[i]] = (counts[text[i]] || 0) + 1;
    const top = Math.max.apply(null, Object.keys(counts).map(function (key) { return counts[key]; }));
    return top >= text.length - 1;
  }

  function digitStep(text) {
    const digits = text.split("").map(function (ch) { return Number(ch); });
    let up = true;
    let down = true;
    const step = digits[1] - digits[0];
    let same = step !== 0;
    for (let i = 1; i < digits.length; i += 1) {
      if (digits[i] !== digits[i - 1] + 1) up = false;
      if (digits[i] !== digits[i - 1] - 1) down = false;
      if (digits[i] - digits[i - 1] !== step) same = false;
    }
    return up || down || same;
  }

  function joinedStep(text) {
    for (let width = 1; width <= 2; width += 1) {
      if (text.length < width * 3) continue;
      const head = text.slice(0, width);
      if (head !== String(Number(head))) continue;
      const first = Number(head);
      for (let step = 1; step <= 9; step += 1) {
        let built = "";
        let value = first;
        while (built.length < text.length) {
          built += String(value);
          value += step;
        }
        if (built === text) return true;
      }
    }
    return false;
  }

  function weakReason(pin) {
    const text = String(pin || "");
    if (!/^\d{6,8}$/.test(text)) return "PIN 至少要 6 位數字，最多 8 位。";
    if (/^(\d)\1+$/.test(text)) return "不能每一位都相同。";
    if (COMMON[text] || repeatedChunk(text) || twoRuns(text) || nearRepeat(text)) return "不能用重複或太接近的數字。";
    if (digitStep(text) || joinedStep(text) || columnWalk(text)) return "不能是連號或鍵盤上的直線。";
    if (looksLikeDate(text)) return "不能用日期或年月。";
    return "";
  }

  root.MDAPinPolicy = { weakReason: weakReason };
})(typeof globalThis !== "undefined" ? globalThis : this);
