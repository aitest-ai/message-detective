(function (root) {
  var TONES = "ˊˇˋ˙";

  function normalize(text, book) {
    var value = String(text || "").normalize("NFKC").toLowerCase();
    value = value.split("").filter(function (ch) { return TONES.indexOf(ch) === -1; }).join("");
    value = value.replace(/[\p{Z}\p{P}\p{S}\p{C}]/gu, "");
    var map = (book.normalization && book.normalization.s2t) || {};
    value = value.split("").map(function (ch) { return map[ch] || ch; }).join("");
    value = value.replace(/(.)\1{2,}/g, "$1$1");
    return value;
  }

  function match(text, book) {
    var raw = normalize(text, book);
    var folded = raw;
    ((book.exempt_phrases && book.exempt_phrases.list) || []).forEach(function (phrase) {
      folded = folded.split(normalize(phrase, book)).join("□");
    });
    var hits = [];
    Object.keys(book.categories || {}).forEach(function (code) {
      var cat = book.categories[code];
      (cat.terms || []).forEach(function (term) {
        var needle = normalize(term, book);
        if (needle && folded.indexOf(needle) !== -1) hits.push([code, needle]);
      });
      (cat.regex || []).forEach(function (pattern) {
        var found = folded.match(new RegExp(pattern, "u"));
        if (found) hits.push([code, found[0]]);
      });
    });
    if (!hits.length) return { needs_care: false, normalized: raw };
    var cats = Array.from(new Set(hits.map(function (hit) { return hit[0]; }))).sort();
    var jokeWords = (book.joke_markers && book.joke_markers.list) || [];
    var joke = jokeWords.some(function (word) { return normalize(word, book) && raw.indexOf(normalize(word, book)) !== -1; })
      && cats.every(function (cat) { return (book.joke_markers.applies_to || []).indexOf(cat) !== -1; });
    var lowTerms = {};
    Object.keys(book.categories).forEach(function (code) {
      (book.categories[code].low_level_terms || []).forEach(function (term) { lowTerms[normalize(term, book)] = true; });
    });
    var onlyLow = hits.every(function (hit) { return lowTerms[hit[1]]; });
    var level = (joke || onlyLow) ? "低" : "高";
    var prompt = cats.length === 1 && cats[0] === "want_adult" ? book.kid_prompt.want_adult : book.kid_prompt.default;
    return {
      needs_care: true,
      needs_care_level: level,
      needs_care_category: cats.join(";"),
      needs_care_term: Array.from(new Set(hits.map(function (hit) { return hit[1]; }))).sort().join(";"),
      joke_marker: joke,
      prompt: prompt,
      normalized: raw
    };
  }

  root.MDAHelp = { normalize: normalize, match: match };
})(typeof globalThis !== "undefined" ? globalThis : this);
