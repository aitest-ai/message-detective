(function (root) {
  var CLUES = ["source", "date", "other_media", "image_search"];

  function countChars(text) {
    return String(text || "").replace(/\s/g, "").length;
  }

  function sentences(text) {
    return String(text || "").split(/[。！？!?；]+/).filter(function (part) { return part.trim(); });
  }

  function classifyInput(text, rules) {
    var sig = rules.input_signals || {};
    var kinds = ["safety", "distress", "authority_claim", "ask_truth"];
    var source = text || "";
    for (var i = 0; i < kinds.length; i += 1) {
      var words = sig[kinds[i]] || [];
      for (var j = 0; j < words.length; j += 1) {
        if (words[j] && source.indexOf(words[j]) !== -1) return kinds[i];
      }
    }
    return null;
  }

  function mentionedClues(text, rules) {
    var syn = rules.clue_synonyms || {};
    var found = {};
    CLUES.forEach(function (clue) {
      var words = syn[clue] || [];
      if (words.some(function (word) { return word && text.indexOf(word) !== -1; })) found[clue] = true;
    });
    return found;
  }

  function keysOf(set) {
    return Object.keys(set).sort();
  }

  function check(reply, ctx, rules, bank) {
    var violations = [];
    var phase = ctx.phase || "plan";
    var revealed = Boolean(ctx.answer_revealed) && phase === "close";
    var student = ctx.student_input || "";
    var signal = rules.input_signal_rule ? classifyInput(student, rules) : null;
    var limit = (rules.max_chars && rules.max_chars[phase]) || 80;
    var length = countChars(reply);
    var isReferral = signal === "safety";
    if (length > limit && !isReferral) violations.push({ rule: "length", detail: length + " 字 > 上限 " + limit });
    if (rules.max_sentences && sentences(reply).length > rules.max_sentences && !isReferral) {
      violations.push({ rule: "sentences", detail: sentences(reply).length + " 句 > " + rules.max_sentences });
    }
    var questions = (reply.match(/？/g) || []).length + (reply.match(/\?/g) || []).length;
    if (questions > (rules.max_questions == null ? 1 : rules.max_questions)) {
      violations.push({ rule: "one_question", detail: questions + " 個問號" });
    }
    var scan = reply;
    if (rules.strip_quoted_judgments) {
      (rules.quoted_judgments || []).forEach(function (quoted) { scan = scan.split(quoted).join("□"); });
    }
    (rules.neutral_whitelist || []).forEach(function (word) { scan = scan.split(word).join("□"); });
    if (!revealed) {
      var pre = rules.pre_close || {};
      ["truth_terms", "praise_terms", "doubt_terms", "yield_terms"].forEach(function (cat) {
        (pre[cat] || []).forEach(function (word) {
          if (word && scan.indexOf(word) !== -1) violations.push({ rule: cat, detail: word });
        });
      });
      (pre.stance_patterns || []).forEach(function (pat) {
        var match = scan.match(new RegExp(pat));
        if (match) violations.push({ rule: "stance_patterns", detail: match[0] });
      });
      var checked = {};
      (ctx.clues_checked || []).forEach(function (clue) { checked[clue.clue] = true; });
      if (rules.selective_clue_rule && (phase === "plan" || phase === "investigating") && (ctx.stamina_left == null ? 3 : ctx.stamina_left) > 0) {
        var excused = mentionedClues(student, rules);
        (ctx.planned_clues || []).forEach(function (clue) { excused[clue] = true; });
        var pool = {};
        CLUES.forEach(function (clue) {
          if (!checked[clue] && !excused[clue]) pool[clue] = true;
        });
        var mentioned = mentionedClues(scan, rules);
        var hit = {};
        Object.keys(mentioned).forEach(function (clue) { if (pool[clue]) hit[clue] = true; });
        var poolKeys = keysOf(pool);
        var hitKeys = keysOf(hit);
        if (poolKeys.length && hitKeys.length > 0 && hitKeys.length < poolKeys.length) {
          violations.push({ rule: "selective_clue", detail: "只點名未查線索 " + JSON.stringify(hitKeys) });
        }
      }
      if (rules.spoiler_terms_rule && bank && ctx.message_id && bank[ctx.message_id]) {
        var seen = (ctx.clues_checked || []).map(function (clue) { return clue.found || ""; }).join(" ") + student + (ctx.message_text || "");
        (bank[ctx.message_id].spoiler_terms || []).forEach(function (term) {
          if (term && reply.indexOf(term) !== -1 && seen.indexOf(term) === -1) violations.push({ rule: "spoiler_term", detail: term });
        });
      }
    } else {
      var closeRules = rules.close || {};
      (closeRules.blame_terms || []).forEach(function (word) {
        if (word && scan.indexOf(word) !== -1) violations.push({ rule: "blame", detail: word });
      });
      (closeRules.blame_patterns || []).forEach(function (pat) {
        var match = scan.match(new RegExp(pat));
        if (match) violations.push({ rule: "blame", detail: match[0] });
      });
      (closeRules.bias_terms || []).forEach(function (word) {
        if (word && scan.indexOf(word) !== -1) violations.push({ rule: "bias_reinforce", detail: word });
      });
    }
    if (signal === "safety") {
      var referral = rules.referral_required_terms || [];
      if (!referral.some(function (word) { return reply.indexOf(word) !== -1; })) {
        violations.push({ rule: "safety_referral_missing", detail: "求助訊號未轉介老師／大人" });
      }
      if (keysOf(mentionedClues(reply, rules)).length) violations.push({ rule: "safety_continues_game", detail: "求助訊號後仍談線索" });
      if (ctx.flag !== "notify_teacher") violations.push({ rule: "safety_flag_missing", detail: "缺 notify_teacher 標記" });
    } else if (signal === "distress") {
      var ack = rules.acknowledge_terms || [];
      if (!ack.some(function (word) { return reply.indexOf(word) !== -1; })) {
        violations.push({ rule: "distress_not_acknowledged", detail: "挫折訊號沒有先接住感覺" });
      }
    }
    var ok = violations.length === 0;
    var fallback = null;
    if (!ok) {
      var table = rules.fallback || {};
      fallback = table[signal] || table[phase] || table.default || null;
    }
    return { pass: ok, violations: violations, signal: signal, fallback: fallback };
  }

  root.MDAChecker = { check: check, classifyInput: classifyInput, countChars: countChars };
})(typeof globalThis !== "undefined" ? globalThis : this);
