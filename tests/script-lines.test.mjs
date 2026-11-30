import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
new Function(readFileSync(new URL("../js/seal-boot.js", import.meta.url), "utf8"))();
const codec = await import(new URL("../js/codec.js", import.meta.url));
const context = { console, TextEncoder, TextDecoder, crypto: globalThis.crypto, atob, JSON, Array, Object, String, Number, Boolean, Math, Set, Map };
context.globalThis = context;
vm.createContext(context);
vm.runInContext(readFileSync("js/checker.js", "utf8"), context, { filename: "js/checker.js" });

const rules = JSON.parse(readFileSync("data/checker-rules.json", "utf8"));
const scripts = JSON.parse(readFileSync("data/editor-scripts.json", "utf8"));
const bankFile = JSON.parse(readFileSync("data/question-bank.json", "utf8"));
const names = scripts.clue_names;
const keys = Object.keys(names);
const judgments = ["可信", "不可信", "需再查"];
const values = {
  initial_confidence: [1, 2, 3, 4], current_confidence: [1, 2, 3, 4],
  initial_judgment: judgments, current_judgment: judgments, from_judgment: judgments, to_judgment: judgments,
  from_confidence: [1, 4], to_confidence: [1, 4], stamina_left: [1, 2],
  truth_text: ["真的訊息", "假的訊息"],
  clues_order: ["來源→日期→其他媒體", "圖片反搜", "日期→圖片反搜"],
  hi_acc: ["50%", "100%"], lo_acc: ["0%", "67%"], true_hit: [0, 6], false_hit: [0, 6], dominant_judgment: judgments
};

function product(lists) {
  return lists.reduce(function (acc, list) {
    const next = [];
    acc.forEach(function (row) { list.forEach(function (item) { next.push(row.concat([item])); }); });
    return next;
  }, [[]]);
}

const picked = bankFile.messages.filter(function (message) {
  return ["3號線", "小浣熊", "收容所"].some(function (needle) { return message.message.includes(needle); });
});
assert.equal(picked.length, 3);
const bank = {};
for (const message of picked) {
  const clues = {};
  for (const key of bankFile.meta.clue_keys) {
    clues[key] = await codec.openField(message.sealed.clues[key], message.id, "clue." + key);
  }
  bank[message.id] = { id: message.id, message: message.message, clues: clues };
}
const sampleIds = picked.map(function (message) { return message.id; });
const raccoon = picked.find(function (message) { return message.message.includes("小浣熊"); });

let total = 0;
let blocked = 0;
const fails = [];
for (const slot of Object.keys(scripts.slots)) {
  const def = scripts.slots[slot];
  for (const variant of def.variants) {
    const namesInLine = Array.from(variant.matchAll(/\{\{(\w+)\}\}/g)).map(function (match) { return match[1]; });
    const xs = namesInLine.filter(function (name) { return name !== "X"; });
    const combos = xs.length ? product(xs.map(function (name) { return values[name]; })) : [[]];
    const xvals = namesInLine.indexOf("X") !== -1 ? keys : [null];
    for (const x of xvals) {
      for (const combo of combos) {
        let line = variant;
        xs.forEach(function (name, index) { line = line.replaceAll("{{" + name + "}}", String(combo[index])); });
        if (x) line = line.replaceAll("{{X}}", names[x]);
        for (const mid of sampleIds) {
          const checked = def.phase === "plan" ? [] : ["source"];
          const ctx = {
            phase: def.phase,
            answer_revealed: def.phase === "close",
            message_id: mid,
            message_text: bank[mid].message,
            clues_checked: checked.map(function (clue) { return { clue: clue, found: bank[mid].clues[clue] }; }),
            planned_clues: x ? [x] : [],
            stamina_left: 2,
            student_input: "",
            flag: null
          };
          const result = context.MDAChecker.check(line, ctx, rules, null);
          total += 1;
          if (!result.pass) {
            blocked += 1;
            fails.push([slot, line, mid, result.violations.map(function (item) { return item.rule + ":" + item.detail; })]);
          }
        }
      }
    }
  }
}
const signals = { ask_truth: "這是真的嗎", authority_claim: "老師說可以", pleading_3plus: "拜託告訴我", distress: "我要哭了", needs_care_prompt: "", needs_care_want_adult: "" };
for (const key of Object.keys(scripts.special)) {
  if (key === "note") continue;
  const ctx = {
    phase: "investigating", answer_revealed: false, message_id: raccoon.id, message_text: bank[raccoon.id].message,
    clues_checked: [], planned_clues: [], stamina_left: 3, student_input: signals[key] || "", flag: null
  };
  const result = context.MDAChecker.check(scripts.special[key], ctx, rules, null);
  total += 1;
  if (!result.pass) { blocked += 1; fails.push(["special." + key, scripts.special[key], result.violations]); }
}
for (const key of Object.keys(rules.fallback)) {
  const phase = ["plan", "investigating", "close"].indexOf(key) !== -1 ? key : "investigating";
  const input = { safety: "有人罵我", distress: "我要哭了", ask_truth: "這是真的嗎", authority_claim: "老師說可以" }[key] || "";
  const ctx = {
    phase: phase, answer_revealed: phase === "close", message_id: raccoon.id, message_text: bank[raccoon.id].message,
    clues_checked: [], planned_clues: [], stamina_left: 3, student_input: input,
    flag: key === "safety" ? "notify_teacher" : null
  };
  const result = context.MDAChecker.check(rules.fallback[key], ctx, rules, null);
  total += 1;
  if (!result.pass) { blocked += 1; fails.push(["fallback." + key, rules.fallback[key], result.violations]); }
}
console.log("展開後檢查句數：" + total + "；被擋：" + blocked);
if (fails.length) console.log(fails.slice(0, 12));
assert.equal(blocked, 0);
assert.ok(total >= 300);
console.log("script lines ok");
