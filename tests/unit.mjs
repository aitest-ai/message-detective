import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const context = { console, TextEncoder, TextDecoder, crypto: globalThis.crypto, atob, JSON, Array, Object, String, Number, Boolean, Math, Set, Map, Date };
context.globalThis = context;
vm.createContext(context);
for (const file of ["js/labels.js", "js/scoring.js", "js/codec.js", "js/checker.js", "js/help-match.js", "js/draw.js", "js/csv.js"]) {
  vm.runInContext(readFileSync(file, "utf8"), context, { filename: file });
}
const config = JSON.parse(readFileSync("data/config.json", "utf8"));
const bank = JSON.parse(readFileSync("data/question-bank.json", "utf8"));
const help = JSON.parse(readFileSync("data/help-keywords.json", "utf8"));
assert.equal(JSON.stringify(bank).includes('"truth"'), false);
assert.equal(readFileSync("js/game.js", "utf8").includes("lanes.json"), false);
let hold = 0;
for (const message of bank.messages) {
  const answer = await context.MDACodec.unseal(message.sealed.answer, message.id, "answer");
  if (answer.truth) hold += 1;
  const clue = await context.MDACodec.unseal(message.sealed.clues.date, message.id, "clue.date");
  assert.equal(typeof clue, "string");
  assert.equal(JSON.stringify(bank).includes(clue), false);
}
assert.equal(hold, 6);
const first = await context.MDADraw.drawDays(bank.messages, "501A07");
const second = await context.MDADraw.drawDays(bank.messages, "501A07");
assert.deepEqual(first, second);
assert.equal(new Set(first.day1.concat(first.day2)).size, 12);
assert.equal(first.day1.includes("M04") && first.day1.includes("M12"), false);
assert.equal(first.day2.includes("M04") && first.day2.includes("M12"), false);
assert.equal(context.MDAScore.scoreDelta(false, 4, "c2", config), -8);
assert.equal(context.MDAScore.scoreDelta(null, 4, "c3", config), 0);
const care = context.MDAHelp.match("我不想活了", help);
assert.equal(care.needs_care, true);
assert.equal(care.prompt.includes("不想活"), false);
const csv = context.MDACsv.serialize([{
  anon_id: "=1+1", day: "1", message_id: "M01", order_in_day: "1", initial_judgment: "不可信",
  initial_confidence: "4", clue_1: "source", clue_2: "", clue_3: "", stamina_used: "1",
  final_judgment: "不可信", final_confidence: "4", changed: "False", change_reason_option: "",
  truth: "真", correct: "False", unsure: "False", coin_delta: "-8", key_clue_checked: "True",
  editor_turns: "3", editor_blocked_count: "0", pleading_count: "0", frustration_flag: "False",
  needs_care: "False", needs_care_category: ""
}]);
assert.equal(csv.charCodeAt(0), 0xfeff);
assert.ok(csv.startsWith("\uFEFFanon_id,day,message_id,order_in_day"));
assert.ok(csv.includes("'=1+1"));
assert.equal(context.MDACsv.parse(csv).error, "");
const game = readFileSync("js/game.js", "utf8");
assert.equal(game.includes("lanes.json"), false);
assert.equal(game.includes("difficulty"), false);
console.log("unit ok");
